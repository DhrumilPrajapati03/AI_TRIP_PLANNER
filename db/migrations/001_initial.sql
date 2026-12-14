-- Neon Postgres application schema. Run as migration owner on a development branch first.
-- The runtime is a restricted LOGIN role inheriting trip_app, never neondb_owner.
-- Every application transaction sets app.user_id locally from a verified Neon JWT.
do $$ begin
  if not exists(select 1 from pg_roles where rolname='trip_app') then
    create role trip_app nologin nobypassrls;
  end if;
end $$;
create schema if not exists trip_private;
revoke all on schema trip_private from public, trip_app;
grant usage on schema trip_private to trip_app;

create table trip_private.backend_keys (
  key_hash text primary key check (length(key_hash) = 64),
  created_at timestamptz not null default now()
);
alter table trip_private.backend_keys enable row level security;
revoke all on trip_private.backend_keys from public, trip_app;

create table public.trip_conversations (
  id uuid primary key,
  owner_id uuid not null references neon_auth."user"(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create index trip_conversations_owner_updated on public.trip_conversations(owner_id, updated_at desc);

create table public.trip_requests (
  id uuid primary key,
  conversation_id uuid not null,
  owner_id uuid not null references neon_auth."user"(id) on delete cascade,
  question text not null check (char_length(btrim(question)) between 1 and 4000),
  answer text check (char_length(answer) between 1 and 40000),
  status text not null check (status in ('running', 'completed', 'failed')),
  attempt_id uuid not null default gen_random_uuid(),
  lease_expires_at timestamptz not null default (now() + interval '150 seconds'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.trip_conversations(id, owner_id) on delete cascade,
  unique (id, conversation_id, owner_id)
);
create index trip_requests_owner_status on public.trip_requests(owner_id, status, lease_expires_at);
create index trip_requests_conversation_created on public.trip_requests(conversation_id, created_at desc);

create table public.trip_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id uuid not null references neon_auth."user"(id) on delete cascade,
  request_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null check (char_length(content) between 1 and 40000),
  sequence bigint generated always as identity,
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id) references public.trip_conversations(id, owner_id) on delete cascade,
  foreign key (request_id, conversation_id, owner_id) references public.trip_requests(id, conversation_id, owner_id) on delete cascade,
  unique (request_id, role)
);
create index trip_messages_conversation_sequence on public.trip_messages(conversation_id, sequence desc);
create index trip_messages_owner on public.trip_messages(owner_id);

create table trip_private.attempts (
  id bigint generated always as identity primary key,
  owner_id uuid not null references neon_auth."user"(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index trip_attempts_owner_created on trip_private.attempts(owner_id, created_at desc);
create index trip_attempts_created on trip_private.attempts(created_at desc);
alter table trip_private.attempts enable row level security;
revoke all on trip_private.attempts from public, trip_app;

alter table public.trip_conversations enable row level security;
alter table public.trip_requests enable row level security;
alter table public.trip_messages enable row level security;
revoke all on public.trip_conversations, public.trip_requests, public.trip_messages from public, trip_app;
grant select on public.trip_conversations, public.trip_messages to trip_app;
-- Exclude the stored answer, attempt ID and backend-only state from direct request reads.
grant select (id, conversation_id, owner_id, question, status, lease_expires_at, created_at, updated_at) on public.trip_requests to trip_app;
create policy trip_conversations_read on public.trip_conversations for select to trip_app
  using ((select nullif(current_setting('app.user_id',true),'')::uuid) = owner_id);
create policy trip_requests_read on public.trip_requests for select to trip_app
  using ((select nullif(current_setting('app.user_id',true),'')::uuid) = owner_id);
create policy trip_messages_read on public.trip_messages for select to trip_app
  using ((select nullif(current_setting('app.user_id',true),'')::uuid) = owner_id);

create function trip_private.verify_backend(p_backend_key text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := nullif(current_setting('app.user_id',true),'')::uuid;
begin
  if uid is null or not exists (
    select 1 from neon_auth."user" where id = uid and "emailVerified" = true
      and (coalesce(banned,false) = false or "banExpires" < now())
  ) then raise exception 'TRIP_INVALID'; end if;
  if p_backend_key is null or not exists (
    select 1 from trip_private.backend_keys
    where key_hash = encode(sha256(convert_to(p_backend_key, 'UTF8')), 'hex')
  ) then raise exception 'TRIP_INVALID'; end if;
  return uid;
end;
$$;

create function trip_private.begin_request(p_backend_key text, p_request_id uuid, p_conversation_id uuid, p_question text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := trip_private.verify_backend(p_backend_key);
  req public.trip_requests;
  attempt uuid := gen_random_uuid();
  day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
begin
  if p_request_id is null or p_conversation_id is null or p_question is null
    or char_length(btrim(p_question)) not between 1 and 4000 then raise exception 'TRIP_INVALID'; end if;
  -- All reservations take this short transaction lock; external providers run after commit.
  perform pg_advisory_xact_lock(7142026);
  select * into req from public.trip_requests where id = p_request_id;
  if found then
    if req.owner_id <> uid then raise exception 'TRIP_NOT_FOUND'; end if;
    if req.question <> p_question or req.conversation_id <> p_conversation_id then raise exception 'TRIP_CONFLICT'; end if;
    if req.status = 'completed' then return jsonb_build_object('status', 'completed', 'answer', req.answer); end if;
    if req.status = 'running' and req.lease_expires_at > now() then raise exception 'TRIP_BUSY'; end if;
  end if;
  if exists(select 1 from public.trip_conversations where id = p_conversation_id and owner_id <> uid)
    then raise exception 'TRIP_NOT_FOUND'; end if;
  if exists(select 1 from public.trip_requests where owner_id = uid and status = 'running' and lease_expires_at > now())
    then raise exception 'TRIP_BUSY'; end if;
  if (select count(*) from public.trip_requests where status = 'running' and lease_expires_at > now()) >= 8
    then raise exception 'TRIP_CAPACITY'; end if;
  -- Failed attempts count too. These are conservative launch limits, adjustable through a reviewed migration.
  if (select count(*) from trip_private.attempts where owner_id = uid and created_at > now() - interval '1 minute') >= 3
    or (select count(*) from trip_private.attempts where owner_id = uid and created_at >= day_start) >= 30
    or (select count(*) from trip_private.attempts where created_at >= day_start) >= 500
    then raise exception 'TRIP_LIMIT'; end if;
  if (select count(*) from public.trip_requests where conversation_id = p_conversation_id and status = 'completed') >= 50
    then raise exception 'TRIP_LIMIT'; end if;
  if not exists(select 1 from public.trip_conversations where id = p_conversation_id and owner_id = uid) then
    if (select count(*) from public.trip_conversations where owner_id = uid) >= 100 then raise exception 'TRIP_LIMIT'; end if;
    insert into public.trip_conversations(id, owner_id, title) values(p_conversation_id, uid, left(btrim(p_question), 48));
  end if;
  update public.trip_requests set status = 'failed' where owner_id = uid and status = 'running' and lease_expires_at <= now();
  insert into public.trip_requests(id, conversation_id, owner_id, question, status, attempt_id)
    values(p_request_id, p_conversation_id, uid, p_question, 'running', attempt)
    on conflict(id) do update set status = 'running', attempt_id = attempt, updated_at = now(), lease_expires_at = now() + interval '150 seconds';
  insert into trip_private.attempts(owner_id) values(uid);
  return jsonb_build_object('status', 'running', 'attempt_id', attempt);
end;
$$;

create function trip_private.finish_request(p_backend_key text, p_request_id uuid, p_attempt_id uuid, p_answer text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := trip_private.verify_backend(p_backend_key); req public.trip_requests;
begin
  if p_answer is null or char_length(btrim(p_answer)) not between 1 and 40000 then raise exception 'TRIP_INVALID'; end if;
  perform pg_advisory_xact_lock(7142026);
  select * into req from public.trip_requests where id = p_request_id and owner_id = uid for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if req.status = 'completed' then return jsonb_build_object('status', 'completed', 'answer', req.answer); end if;
  if p_attempt_id is null or req.status <> 'running' or req.attempt_id <> p_attempt_id or req.lease_expires_at <= now() then raise exception 'TRIP_STALE'; end if;
  insert into public.trip_messages(conversation_id, owner_id, request_id, role, content)
    values(req.conversation_id, uid, req.id, 'user', req.question), (req.conversation_id, uid, req.id, 'assistant', p_answer);
  update public.trip_requests set status = 'completed', answer = p_answer, updated_at = now() where id = req.id;
  update public.trip_conversations set updated_at = now() where id = req.conversation_id;
  return jsonb_build_object('status', 'completed', 'answer', p_answer);
end;
$$;

create function trip_private.fail_request(p_backend_key text, p_request_id uuid, p_attempt_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := trip_private.verify_backend(p_backend_key);
begin
  update public.trip_requests set status = 'failed', updated_at = now()
    where id = p_request_id and owner_id = uid and attempt_id = p_attempt_id and status = 'running';
end;
$$;

create function trip_private.delete_conversation(p_backend_key text, p_conversation_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := trip_private.verify_backend(p_backend_key);
begin
  perform pg_advisory_xact_lock(7142026);
  if exists(select 1 from public.trip_requests where conversation_id = p_conversation_id and owner_id = uid
    and status = 'running' and lease_expires_at > now()) then raise exception 'TRIP_BUSY'; end if;
  delete from public.trip_conversations where id = p_conversation_id and owner_id = uid;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
end;
$$;

revoke all on all functions in schema trip_private from public, trip_app;
grant execute on function trip_private.verify_backend(text) to trip_app;
grant execute on function trip_private.begin_request(text,uuid,uuid,text), trip_private.finish_request(text,uuid,uuid,text),
  trip_private.fail_request(text,uuid,uuid), trip_private.delete_conversation(text,uuid) to trip_app;

-- Administrator-only retention. Run daily via pg_cron or an operations scheduler.
create function trip_private.purge_expired() returns void
language sql security invoker set search_path = '' as $$
  delete from public.trip_conversations where updated_at < now() - interval '90 days';
  delete from trip_private.attempts where created_at < now() - interval '2 days';
$$;
revoke all on function trip_private.purge_expired() from public, trip_app;

-- A readiness probe has no user context. Only the backend capability can run it;
-- it returns a boolean and never exposes application or auth data.
create function trip_private.readiness(p_backend_key text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_backend_key is null or not exists(select 1 from trip_private.backend_keys
    where key_hash = encode(sha256(convert_to(p_backend_key, 'UTF8')), 'hex'))
    then raise exception 'TRIP_INVALID'; end if;
  perform 1 from public.trip_conversations limit 0;
  perform 1 from public.trip_messages limit 0;
  perform 1 from public.trip_requests limit 0;
  return true;
end;
$$;
revoke all on function trip_private.readiness(text) from public, trip_app;
grant execute on function trip_private.readiness(text) to trip_app;
