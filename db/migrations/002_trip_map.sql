-- Structured map data (places, stops, weather, costs) stored with each completed answer.
-- Forward-only and additive: the 001 four-argument finish_request keeps working as a wrapper.
-- The backend validates and bounds trip_map before storing; the checks here are a backstop.

alter table public.trip_requests add column trip_map jsonb
  check (trip_map is null or (jsonb_typeof(trip_map) = 'object' and pg_column_size(trip_map) <= 65536));
alter table public.trip_messages add column trip_map jsonb
  check (trip_map is null or (role = 'assistant' and jsonb_typeof(trip_map) = 'object' and pg_column_size(trip_map) <= 65536));
-- trip_app reads trip_messages through a table-level grant, which covers the new column.
-- trip_requests uses column grants, so its trip_map stays readable only through the functions below.

create function trip_private.finish_request(p_backend_key text, p_request_id uuid, p_attempt_id uuid, p_answer text, p_trip_map jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := trip_private.verify_backend(p_backend_key); req public.trip_requests;
begin
  if p_answer is null or char_length(btrim(p_answer)) not between 1 and 40000 then raise exception 'TRIP_INVALID'; end if;
  if p_trip_map is not null and (jsonb_typeof(p_trip_map) <> 'object' or pg_column_size(p_trip_map) > 65536)
    then raise exception 'TRIP_INVALID'; end if;
  perform pg_advisory_xact_lock(7142026);
  select * into req from public.trip_requests where id = p_request_id and owner_id = uid for update;
  if not found then raise exception 'TRIP_NOT_FOUND'; end if;
  if req.status = 'completed' then
    return jsonb_build_object('status', 'completed', 'answer', req.answer, 'trip_map', req.trip_map);
  end if;
  if p_attempt_id is null or req.status <> 'running' or req.attempt_id <> p_attempt_id or req.lease_expires_at <= now() then raise exception 'TRIP_STALE'; end if;
  insert into public.trip_messages(conversation_id, owner_id, request_id, role, content, trip_map)
    values(req.conversation_id, uid, req.id, 'user', req.question, null),
          (req.conversation_id, uid, req.id, 'assistant', p_answer, p_trip_map);
  update public.trip_requests set status = 'completed', answer = p_answer, trip_map = p_trip_map, updated_at = now() where id = req.id;
  update public.trip_conversations set updated_at = now() where id = req.conversation_id;
  return jsonb_build_object('status', 'completed', 'answer', p_answer, 'trip_map', p_trip_map);
end;
$$;

create or replace function trip_private.finish_request(p_backend_key text, p_request_id uuid, p_attempt_id uuid, p_answer text)
returns jsonb language sql security definer set search_path = '' as $$
  select trip_private.finish_request(p_backend_key, p_request_id, p_attempt_id, p_answer, null::jsonb);
$$;

-- Same as 001 except that replaying a completed request also returns its trip_map.
create or replace function trip_private.begin_request(p_backend_key text, p_request_id uuid, p_conversation_id uuid, p_question text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := trip_private.verify_backend(p_backend_key);
  req public.trip_requests;
  attempt uuid := gen_random_uuid();
  day_start timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
begin
  if p_request_id is null or p_conversation_id is null or p_question is null
    or char_length(btrim(p_question)) not between 1 and 4000 then raise exception 'TRIP_INVALID'; end if;
  perform pg_advisory_xact_lock(7142026);
  select * into req from public.trip_requests where id = p_request_id;
  if found then
    if req.owner_id <> uid then raise exception 'TRIP_NOT_FOUND'; end if;
    if req.question <> p_question or req.conversation_id <> p_conversation_id then raise exception 'TRIP_CONFLICT'; end if;
    if req.status = 'completed' then
      return jsonb_build_object('status', 'completed', 'answer', req.answer, 'trip_map', req.trip_map);
    end if;
    if req.status = 'running' and req.lease_expires_at > now() then raise exception 'TRIP_BUSY'; end if;
  end if;
  if exists(select 1 from public.trip_conversations where id = p_conversation_id and owner_id <> uid)
    then raise exception 'TRIP_NOT_FOUND'; end if;
  if exists(select 1 from public.trip_requests where owner_id = uid and status = 'running' and lease_expires_at > now())
    then raise exception 'TRIP_BUSY'; end if;
  if (select count(*) from public.trip_requests where status = 'running' and lease_expires_at > now()) >= 8
    then raise exception 'TRIP_CAPACITY'; end if;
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

revoke all on function trip_private.finish_request(text,uuid,uuid,text,jsonb) from public, trip_app;
grant execute on function trip_private.finish_request(text,uuid,uuid,text,jsonb) to trip_app;
