"""Create or remove two made-up accounts with six weeks of records, for trying the app locally.

    python database/demo_data.py create
    python database/demo_data.py remove

"Kamala Demo" is an older adult and "Ravi Demo" a caregiver who may see everything. Both people
and everything they recorded are fictional. The sign-in details are written to
database/demo-accounts.txt, which Git ignores. No other account is read or changed.

Needs SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY in backend/.env. The secret
key is used only to add and delete the two accounts. Everything else is done as those accounts, so
the same security rules apply as in the app.
"""

import argparse
import random
import secrets
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx
from dotenv import dotenv_values

ROOT = Path(__file__).resolve().parent.parent
DETAILS = ROOT / "database" / "demo-accounts.txt"
TIMEZONE = "Asia/Kolkata"
ELDER, CAREGIVER = "kamala@frailtymap-demo.example.com", "ravi@frailtymap-demo.example.com"
SHARE_ALL = {
    "share_checkins": True,
    "share_medicines": True,
    "share_schedule": True,
    "share_medical": True,
    "can_manage_schedule": True,
}


class Supabase:
    def __init__(self, env: dict[str, str | None]) -> None:
        self.http = httpx.Client(base_url=env["SUPABASE_URL"].rstrip("/"), timeout=60)
        self.key, self.secret = env["SUPABASE_PUBLISHABLE_KEY"], env["SUPABASE_SECRET_KEY"]

    def _send(self, method: str, path: str, headers: dict[str, str], body=None):
        response = self.http.request(method, path, headers=headers, json=body)
        if response.is_error:
            raise SystemExit(f"{method} {path.split('?')[0]} failed: {response.status_code} {response.text}")
        return response.json() if response.content else None

    def admin(self, method: str, path: str, body=None):
        return self._send(method, f"/auth/v1/admin/{path}", {"apikey": self.secret}, body)

    def sign_in(self, email: str, password: str) -> dict:
        path = "/auth/v1/token?grant_type=password"
        return self._send("POST", path, {"apikey": self.key}, {"email": email, "password": password})

    def as_user(self, session: dict, method: str, path: str, body=None):
        headers = {
            "apikey": self.key,
            "Authorization": f"Bearer {session['access_token']}",
            "Prefer": "return=representation",
        }
        return self._send(method, f"/rest/v1/{path}", headers, body)


def find_demo_users(db: Supabase) -> list[str]:
    found, page = [], 1
    while users := db.admin("GET", f"users?per_page=200&page={page}")["users"]:
        found += [u["id"] for u in users if u["email"] in (ELDER, CAREGIVER)]
        page += 1
    return found


def remove(db: Supabase) -> None:
    ids = find_demo_users(db)
    for user_id in ids:
        db.admin("DELETE", f"users/{user_id}")
    DETAILS.unlink(missing_ok=True)
    print(f"Removed {len(ids)} demo accounts and everything they recorded.")


def answers_for(ago: int, rng: random.Random) -> dict[str, str | int]:
    """Steady days, then a week with shorter walks and less water."""
    recent = ago < 7
    return {
        "mobility_walking": rng.choice(["10_20", "10_20", "none"]) if recent else rng.choice(["20_40", "over_40"]),
        "mobility_balance": "independent",
        "mobility_movement": rng.choice(["some", "active"]),
        "mobility_independence": rng.choice(["few_tasks", "independent"]),
        "fatigue_level": rng.choice(["not_tired", "a_little"]),
        "appetite_level": "usual",
        "appetite_meals": rng.choice([2, 3, 3]),
        "sleep_wakings": rng.choice([0, 1, 1, 2]),
        "hydration_glasses": rng.choice([3, 4]) if recent else rng.choice([6, 7, 8]),
        "wellbeing_mood": rng.choice(["okay", "good", "good"]),
        "wellbeing_routine": rng.choice(["with_help", "alone"]),
        "wellbeing_social": rng.choice(["some", "a_lot"]),
    }


def create(db: Supabase) -> None:
    if find_demo_users(db):
        raise SystemExit("The demo accounts already exist. Run the script with `remove` first.")

    passwords = {email: secrets.token_urlsafe(12) for email in (ELDER, CAREGIVER)}
    people = [(ELDER, "Kamala Demo", "elderly"), (CAREGIVER, "Ravi Demo", "caregiver")]
    for email, name, role in people:
        metadata = {"full_name": name, "timezone": TIMEZONE, "role": role}
        body = {"email": email, "password": passwords[email], "email_confirm": True, "user_metadata": metadata}
        db.admin("POST", "users", body)
    DETAILS.write_text(
        "Made-up accounts for local testing. Remove them with: python database/demo_data.py remove\n\n"
        + "\n".join(f"{name}\n  Email:    {email}\n  Password: {passwords[email]}\n" for email, name, _ in people),
        encoding="utf-8",
    )
    elder, caregiver = (db.sign_in(email, passwords[email]) for email in (ELDER, CAREGIVER))
    me = elder["user"]["id"]
    today = datetime.now(ZoneInfo(TIMEZONE)).date()

    def day(ago: int) -> str:
        return (today - timedelta(days=ago)).isoformat()

    def add(table: str, *rows: dict) -> list[dict]:
        return db.as_user(elder, "POST", table, [{"user_id": me, **row} for row in rows])

    profile = {
        "date_of_birth": date(today.year - 74, 4, 12).isoformat(),
        "gender": "female",
        "phone": "+91 00000 00000",
    }
    db.as_user(elder, "PATCH", f"profiles?id=eq.{me}", profile)

    rng = random.Random(65)  # the same records every time
    question_keys = {q["key"]: q for q in db.as_user(elder, "GET", "checkin_questions?is_active=is.true")}
    for ago in range(42, 0, -1):
        if ago in (12, 20, 21, 33):
            continue  # days without a check-in, shown as gaps
        answers = answers_for(ago, rng)
        if answers["mobility_walking"] == "none":
            del answers["mobility_balance"]  # only asked after a walk
        if ago == 1:
            answers["wellbeing_message"] = "I would love to play carrom again."
        items = [{"key": k, "value": str(v)} for k, v in answers.items() if k in question_keys]
        body = {"p_checkin_date": day(ago), "p_answers": items, "p_submit": True}
        db.as_user(elder, "POST", "rpc/save_checkin", body)

    vitamin, calcium = add(
        "medications",
        {"name": "Vitamin D (example)", "dosage": "1 tablet", "times": ["morning"], "instructions": "After food",
         "reminder_times": {"morning": "08:00"}, "start_date": day(42)},
        {"name": "Calcium (example)", "dosage": "1 tablet", "times": ["night"], "instructions": None,
         "reminder_times": {}, "start_date": day(42)},
    )  # fmt: skip
    add(
        "medication_logs",
        *(
            {"medication_id": m["id"], "log_date": day(ago), "time_slot": m["times"][0], "status": status}
            for m in (vitamin, calcium)
            for ago in range(42, 0, -1)
            if (status := rng.choice(["taken"] * 8 + ["skipped", None]))
        ),
    )
    exercises = db.as_user(elder, "GET", "exercises?select=id&order=sort_order")
    add(
        "exercise_logs",
        *(
            {"exercise_id": e["id"], "log_date": day(ago), "repetitions": rng.randint(5, 15), "completed": True}
            for ago in range(42, 0, -1)
            for e in exercises
            if rng.random() < 0.45
        ),
    )
    add(
        "schedules",
        {"kind": "appointment", "title": "Eye doctor", "schedule_date": day(-2), "start_time": "10:30",
         "location": "City clinic", "repeats": "none"},
        {"kind": "physiotherapy", "title": "Physiotherapy", "schedule_date": day(-1), "start_time": "16:00",
         "location": "Room 4", "repeats": "weekly"},
        {"kind": "activity", "title": "Water the plants", "schedule_date": day(6), "start_time": None,
         "location": None, "repeats": "daily"},
    )  # fmt: skip
    add("medical_tests", {"name": "Blood test", "last_completed_on": day(180), "next_due_on": day(-4),
                          "instructions": "No breakfast before the test"})  # fmt: skip
    add("emergency_contacts", {"name": "Ravi Demo", "relationship": "son", "phone": "+91 00000 00001"})
    add("medical_history", {"event_type": "fall", "title": "Slipped on a wet step", "event_date": day(200)})

    code = db.as_user(elder, "POST", "rpc/create_caregiver_invitation")["code"]
    db.as_user(caregiver, "POST", "rpc/request_caregiver_access", {"p_code": code, "p_relationship": "son"})
    request = db.as_user(elder, "GET", "caregiver_access_requests?select=id&status=eq.pending")[0]
    decision = {"p_request_id": request["id"], "p_approve": True, "p_sharing": SHARE_ALL}
    db.as_user(elder, "POST", "rpc/decide_caregiver_request", decision)
    print(f"Created the demo accounts. The sign-in details are in {DETAILS.relative_to(ROOT)}.")


def main() -> int:
    parser = argparse.ArgumentParser(description="Made-up FrailtyMap accounts for local testing")
    parser.add_argument("action", choices=["create", "remove"])
    action = parser.parse_args().action
    env = dotenv_values(ROOT / "backend" / ".env")
    missing = [n for n in ("SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY") if not env.get(n)]
    if missing:
        print(f"Missing from backend/.env: {', '.join(missing)}", file=sys.stderr)
        return 1
    {"create": create, "remove": remove}[action](Supabase(env))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
