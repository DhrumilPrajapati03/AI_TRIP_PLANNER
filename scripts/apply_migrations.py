"""Apply pending forward migrations from db/migrations to one Neon branch, in order.

Uses the privileged URL from an ignored admin env file (DATABASE_URL_UNPOOLED), never the
runtime role. Each migration runs in its own transaction and is recorded with its checksum in
trip_migrations.applied, the same ledger scripts/provision_neon.py writes. No credentials are printed.

    python scripts/apply_migrations.py --env-file .env.neon-admin --dry-run
    python scripts/apply_migrations.py --env-file .env.neon-admin
"""

import argparse
import hashlib
import sys
from pathlib import Path

import psycopg
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--env-file", required=True, help="ignored admin env file, e.g. .env.neon-admin")
    parser.add_argument("--dry-run", action="store_true", help="list pending migrations without applying them")
    args = parser.parse_args()
    admin_url = dotenv_values(ROOT / args.env_file).get("DATABASE_URL_UNPOOLED")
    if not admin_url:
        sys.exit(f"DATABASE_URL_UNPOOLED is missing from {args.env_file}")
    migrations = sorted((ROOT / "db/migrations").glob("*.sql"))
    with psycopg.connect(admin_url, connect_timeout=15, autocommit=True) as connection:
        connection.execute("create schema if not exists trip_migrations")
        connection.execute("create table if not exists trip_migrations.applied(version text primary key, checksum text not null)")
        applied = dict(connection.execute("select version, checksum from trip_migrations.applied").fetchall())
        pending = []
        for path in migrations:
            sql = path.read_text(encoding="utf-8")
            digest = hashlib.sha256(sql.encode()).hexdigest()
            if path.stem in applied:
                if applied[path.stem] != digest:
                    sys.exit(f"{path.stem} differs from the applied version; write a new forward migration instead")
                continue
            pending.append((path.stem, sql, digest))
        print("Applied:", ", ".join(sorted(applied)) or "none")
        print("Pending:", ", ".join(version for version, _, _ in pending) or "none")
        if args.dry_run or not pending:
            return
        for version, sql, digest in pending:
            with connection.transaction():
                connection.execute("select pg_advisory_xact_lock(7142027)")
                if connection.execute("select 1 from trip_migrations.applied where version=%s", (version,)).fetchone():
                    continue
                connection.execute(sql)
                connection.execute("insert into trip_migrations.applied values(%s,%s)", (version, digest))
            print(f"Applied {version}")


if __name__ == "__main__":
    main()
