"""Apply the versioned migration on a selected branch and configure restricted runtime credentials.

Read the privileged connection as JSON on stdin; never print credentials.
"""
import argparse
import hashlib
import json
from pathlib import Path
import secrets
import sys
from urllib.parse import quote, urlparse, urlunparse

from dotenv import dotenv_values
import psycopg
from psycopg import sql

from env_files import update


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--environment", choices=("development", "production"), default="development")
    args = parser.parse_args()
    payload = json.load(sys.stdin)
    root = Path(__file__).resolve().parents[1]
    admin_url = payload["connection"]
    auth_url = payload["auth_url"]
    env_path = root / (".env.production" if args.environment == "production" else ".env")
    values = dotenv_values(env_path)
    key = values.get("TRIP_BACKEND_KEY") or secrets.token_urlsafe(48)
    migration = (root / "db/migrations/001_initial.sql").read_text(encoding="utf-8")
    digest = hashlib.sha256(migration.encode()).hexdigest()
    with psycopg.connect(admin_url, connect_timeout=15) as connection:
        connection.execute("create schema if not exists trip_migrations")
        connection.execute("create table if not exists trip_migrations.applied(version text primary key, checksum text not null)")
        previous = connection.execute("select checksum from trip_migrations.applied where version='001_initial'").fetchone()
        if previous and previous[0] != digest:
            raise RuntimeError("Applied migration differs; create a forward migration before continuing")
        if not previous:
            connection.execute(migration)
            connection.execute("insert into trip_migrations.applied values('001_initial',%s)", (digest,))
        connection.execute("insert into trip_private.backend_keys(key_hash) values(%s) on conflict do nothing", (hashlib.sha256(key.encode()).hexdigest(),))
        role = connection.execute("select 1 from pg_roles where rolname='trip_runtime'").fetchone()
        existing_url = values.get("DATABASE_URL")
        if role and not existing_url:
            raise RuntimeError("Runtime role already exists but its local credentials are missing; recover them explicitly")
        password = secrets.token_urlsafe(48) if not role else None
        if not role:
            connection.execute(sql.SQL("create role trip_runtime login nobypassrls password {}").format(sql.Literal(password)))
        connection.execute("grant trip_app to trip_runtime")
        connection.execute("grant connect on database neondb to trip_runtime")
        connection.execute("grant usage on schema public to trip_app")
    parsed = urlparse(admin_url)
    host = parsed.hostname
    if "-pooler." not in host:
        host = host.replace(".c-", "-pooler.c-", 1) if ".c-" in host else host.replace(".ap-", "-pooler.ap-", 1)
    runtime_url = existing_url if role else urlunparse(parsed._replace(netloc=f"trip_runtime:{quote(password,safe='')}@{host}"))
    if urlparse(runtime_url).hostname != host or urlparse(runtime_url).username != "trip_runtime":
        raise RuntimeError("Existing runtime configuration belongs to another branch or role")
    # Persist newly created credentials before the network probe so a transient
    # connection failure never loses the only copy of a newly created password.
    update(env_path, {"DATABASE_URL": runtime_url, "NEON_AUTH_BASE_URL": auth_url, "TRIP_BACKEND_KEY": key})
    update(root / (".env.neon-production-admin" if args.environment == "production" else ".env.neon-admin"), {"DATABASE_URL_UNPOOLED": admin_url, "NEON_PROJECT_ID": payload["project_id"], "NEON_BRANCH_ID": payload["branch_id"]})
    # Confirm the runtime cannot bypass RLS or create schema objects before writing app config.
    with psycopg.connect(runtime_url, connect_timeout=15) as connection:
        row = connection.execute("select rolbypassrls,rolsuper from pg_roles where rolname=current_user").fetchone()
        if any(row):
            raise RuntimeError("Runtime role has excessive privileges")
        connection.execute("select trip_private.readiness(%s)", (key,)).fetchone()
    frontend_path = root / "frontend" / (".env.production.local" if args.environment == "production" else ".env.local")
    frontend_values = dotenv_values(frontend_path)
    update(frontend_path, {"NEON_AUTH_BASE_URL": auth_url,
        "NEON_AUTH_COOKIE_SECRET": frontend_values.get("NEON_AUTH_COOKIE_SECRET") or secrets.token_urlsafe(48)})
    print("Neon migration applied; restricted runtime and Auth configuration verified and saved. No credentials displayed.")


if __name__ == "__main__":
    main()
