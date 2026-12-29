"""Apply the SQL files in database/migrations to Supabase, in order.

Usage (from the project root, with the backend virtual environment active):

    python database/apply_migrations.py            # apply anything new
    python database/apply_migrations.py --status   # only show what is pending

Reads DATABASE_URL from backend/.env. Each file runs in its own transaction and is
recorded in app_internal.schema_migrations, so running this twice is harmless.
"""

import argparse
import sys
from pathlib import Path

import psycopg
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
MIGRATIONS = ROOT / "database" / "migrations"


def main() -> int:
    parser = argparse.ArgumentParser(description="Apply FrailtyMap database migrations")
    parser.add_argument("--status", action="store_true", help="list migrations without applying them")
    args = parser.parse_args()

    url = dotenv_values(ROOT / "backend" / ".env").get("DATABASE_URL")
    if not url:
        print("DATABASE_URL is missing from backend/.env", file=sys.stderr)
        return 1

    with psycopg.connect(url, connect_timeout=20, autocommit=True) as db:
        exists = db.execute("select to_regclass('app_internal.schema_migrations')").fetchone()[0]
        done = {r[0] for r in db.execute("select name from app_internal.schema_migrations")} if exists else set()
        pending = [f for f in sorted(MIGRATIONS.glob("*.sql")) if f.name not in done]

        if args.status:
            for f in sorted(MIGRATIONS.glob("*.sql")):
                print(f"{'pending' if f in pending else 'applied'}  {f.name}")
            return 0

        if not pending:
            print("Database is up to date.")
            return 0

        if not exists:
            db.execute("create schema if not exists app_internal")
            db.execute(
                "create table if not exists app_internal.schema_migrations "
                "(name text primary key, applied_at timestamptz not null default now())"
            )
        for f in pending:
            with db.transaction():
                db.execute(f.read_text(encoding="utf-8"))
                db.execute("insert into app_internal.schema_migrations (name) values (%s)", (f.name,))
            print(f"applied  {f.name}")
        # Make the REST API pick up the new tables and functions immediately.
        db.execute("notify pgrst, 'reload schema'")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
