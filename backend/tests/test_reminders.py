"""Which reminders apply, when they close, and what a caregiver is told (no database)."""

from datetime import date, datetime, timedelta
from uuid import UUID

import pytest

from app.schemas.alerts import HealthAlertOut
from app.schemas.care import PersonOut
from app.schemas.checkins import CheckinOut, CheckinProgress
from app.services.care import build_prompts
from app.services.medical_tests import status_of, to_out
from app.services.medications import build_checklist, is_due
from app.services.notifications import plan_changes
from app.services.reminders import Facts, caregiver_reminders, own_reminders
from app.services.schedules import on_day

TODAY = date(2026, 3, 18)  # a Wednesday
YESTERDAY = TODAY - timedelta(days=1)
PERSON = UUID("00000000-0000-0000-0000-00000000000a")
ID = "00000000-0000-0000-0000-000000000001"


def medicine(**extra):
    base = {"id": ID, "name": "Calcium", "dosage": "500 mg", "instructions": None, "times": ["morning", "night"]}
    base |= {"reminder_times": {}, "frequency": "daily", "weekdays": [], "cycle_start": None}
    return {**base, "start_date": "2026-03-01", "end_date": None, **extra}


def checklist(day=TODAY, taken=(), **extra):
    logs = [{"medication_id": ID, "time_slot": slot, "status": "taken"} for slot in taken]
    return build_checklist([medicine(**extra)], logs, day, TODAY)


def visit(day, **extra):
    base = {"id": ID, "kind": "appointment", "title": "Eye doctor", "start_time": "10:30:00", "location": "City Clinic"}
    return {**base, "notes": None, "schedule_date": day.isoformat(), "repeats": "none", "repeat_until": None, **extra}


def lab(last=None, due=None):
    iso = [d and d.isoformat() for d in (last, due)]
    return {"id": ID, "name": "Blood test", "last_completed_on": iso[0], "next_due_on": iso[1], "instructions": None}


def alert(**extra):
    base = {"id": ID, "rule_key": "walking", "question_key": "mobility_walking", "section_key": "mobility"}
    base |= {"title": "Walking", "message": "Walking has been shorter.", "suggestion": "Ask how it feels."}
    base["own_suggestion"] = "Think about how it feels."
    base |= {"reason": "change", "usual_text": "Long", "recent_text": "Short", "matching_days": 6, "recorded_days": 7}
    base |= {"observed_from": TODAY, "observed_to": TODAY, "status": "open", "created_at": "2026-03-18T00:00:00Z"}
    empty = ("acknowledged_at", "resolved_at", "resolution", "reviewed_by_name", "note")
    return HealthAlertOut(**{**base, **dict.fromkeys(empty), **extra})


def facts(hour=9, **extra) -> Facts:
    base = {"checkins": {YESTERDAY: "completed", TODAY: "completed"}}
    now = datetime(2026, 3, 18, hour)
    return Facts(person_id=PERSON, name="Asha Rao", now=now, joined=date(2026, 1, 1), **{**base, **extra})


def titles(reminders):
    return [r.title for r in reminders]


# --- Medicines ----------------------------------------------------------------


def test_medicine_days():
    every_other = medicine(frequency="alternate_days", start_date="2026-03-10", cycle_start="2026-03-17")
    assert [is_due(every_other, TODAY + timedelta(days=n)) for n in (-2, -1, 0, 1)] == [False, True, False, True]
    chosen = medicine(frequency="weekdays", weekdays=[1, 3])
    assert [is_due(chosen, TODAY + timedelta(days=n)) for n in (-2, -1, 0)] == [True, False, True]
    assert not is_due(medicine(end_date="2026-03-17"), TODAY)
    assert not is_due(medicine(start_date="2026-03-19"), TODAY)


@pytest.mark.parametrize(
    ("hour", "times", "taken", "expected"),
    [
        (6, {}, (), []),  # the usual morning time is 8:00
        (7, {}, (), ["Morning medicines"]),
        (7, {"morning": "09:00:00"}, (), []),
        (8, {"morning": "09:00:00"}, (), ["Morning medicines"]),
        (22, {}, ("morning",), ["Night medicines"]),
        (22, {}, ("morning", "night"), []),
        (0, {"morning": "00:30:00"}, (), ["Morning medicines"]),
    ],
)
def test_medicine_reminders_appear_an_hour_before_and_stop_once_marked(hour, times, taken, expected):
    today = checklist(taken=taken, reminder_times=times)
    assert titles(own_reminders(facts(hour, medicines_today=today))) == expected


def test_medicine_reminder_says_what_and_when():
    [r] = own_reminders(facts(8, medicines_today=checklist(reminder_times={"morning": "08:30:00"})))
    assert (r.body, r.key, r.time_slot) == ("Calcium 500 mg at 8:30 am", "medicine:2026-03-18:morning", "morning")


# --- Check-ins ----------------------------------------------------------------


def test_checkin_reminders():
    assert titles(own_reminders(facts(16, checkins={YESTERDAY: "completed"}))) == []
    assert titles(own_reminders(facts(17, checkins={YESTERDAY: "completed"}))) == ["Time for today’s check-in"]
    [missed] = own_reminders(facts(9, checkins={YESTERDAY: "in_progress"}))
    assert (missed.title, missed.link) == ("Yesterday’s check-in is not finished", "/check-in?date=2026-03-17")


def test_nobody_is_told_off_for_days_before_they_joined():
    new = Facts(PERSON, "Asha", datetime(2026, 3, 18, 9), joined=TODAY, checkins={})
    assert own_reminders(new) == caregiver_reminders(new) == []


# --- Schedule and tests -------------------------------------------------------


def test_schedule_reminders():
    today, tomorrow = on_day([visit(TODAY)], TODAY), on_day([visit(TODAY + timedelta(days=1))], TODAY + timedelta(1))
    first, second = own_reminders(facts(today_items=today, tomorrow_items=tomorrow))
    assert (first.title, first.body, first.status) == ("Today: Eye doctor", "10:30 am · City Clinic", "active")
    assert (second.title, second.status) == ("Tomorrow: Eye doctor", "info")
    done = on_day([visit(TODAY)], TODAY, {(ID, "2026-03-18"): "done"})
    assert own_reminders(facts(today_items=done)) == []
    walk = on_day([visit(TODAY + timedelta(1), kind="exercise")], TODAY + timedelta(1))
    assert own_reminders(facts(tomorrow_items=walk)) == []  # only appointments are announced a day early


@pytest.mark.parametrize(
    ("last", "due", "expected"),
    [
        (None, None, "no_date"),
        (-30, None, "completed"),
        (None, -1, "overdue"),
        (-30, 0, "due_soon"),
        (-30, 14, "due_soon"),
        (-30, 15, "upcoming"),
        (0, -5, "completed"),  # done after the planned date
    ],
)
def test_medical_test_status(last, due, expected):
    day = [n if n is None else TODAY + timedelta(days=n) for n in (last, due)]
    assert status_of(lab(*day), TODAY) == expected


def test_medical_test_reminders_start_a_week_before():
    def reminders(days):
        return own_reminders(facts(tests=[to_out(lab(due=TODAY + timedelta(days=days)), TODAY)]))

    assert titles(reminders(8)) == []
    assert titles(reminders(7)) == ["Blood test is coming up"]
    assert titles(reminders(-40)) == ["Blood test is past its date"]


# --- Caregivers ---------------------------------------------------------------


def test_caregivers_are_told_about_yesterday_not_about_every_dose():
    f = facts(9, checkins={}, medicines_today=checklist(), medicines_yesterday=checklist(YESTERDAY, taken=("night",)))
    assert titles(caregiver_reminders(f)) == [
        "Asha Rao did not finish a check-in yesterday",
        "Asha Rao: 1 medicine not marked yesterday",
    ]


def test_alerts_are_mentioned_until_somebody_looks_at_them():
    [own] = own_reminders(facts(alerts=[alert()]))
    assert (own.title, own.body) == ("Walking has changed", "Walking has been shorter. Think about how it feels.")
    [r] = caregiver_reminders(facts(alerts=[alert()]))
    assert (r.title, r.link) == ("Asha Rao: Walking has changed", f"/caregiver/{PERSON}/trends#needs-attention")
    assert caregiver_reminders(facts(alerts=[alert(status="acknowledged")])) == []


def test_parts_that_are_not_shared_say_nothing():
    assert caregiver_reminders(facts(checkins=None)) == []


# --- Saving -------------------------------------------------------------------


def saved(key, status="active", expires=None):
    return {"id": f"id-{key}", "dedupe_key": key, "status": status, "expires_on": expires}


def test_reminders_are_saved_once_and_closed_when_their_reason_has_gone():
    wanted = {k: {"dedupe_key": k, "status": "active"} for k in ("new", "kept", "undone")}
    rows = [
        saved("kept"),
        saved("undone", "done"),
        saved("marked", expires="2026-03-18"),
        saved("forgotten", expires="2026-03-17"),
        saved("old news", "info", "2026-03-17"),
        saved("access-request:1"),
        saved("care-change:update:1", "info"),
        saved("finished", "done"),
    ]
    new, moves = plan_changes(rows, wanted, TODAY)
    assert [r["dedupe_key"] for r in new] == ["new"]
    assert moves == {"active": ["id-undone"], "done": ["id-marked"], "expired": ["id-forgotten", "id-old news"]}


# --- Prompts on the caregiver's page --------------------------------------------


def person(status="completed", days=0, **sharing):
    shared = {"share_checkins": True, "share_medicines": True, "share_schedule": True, **sharing}
    last = None if days is None else TODAY - timedelta(days=days)
    return PersonOut(
        id=PERSON, full_name="Asha Rao", relationship=None, phone=None, age=80, approved_at="2026-03-01T00:00:00Z",
        sharing=shared, today=TODAY, checkin_status=status, last_checkin=last, days_since_checkin=days,
        is_recent=days is not None and days <= 2, attention_count=0,
    )  # fmt: skip


class Home:
    """Only the parts the prompts read."""

    def __init__(self, medication=None, appointments=(), tests=()):
        self.medication = medication or build_checklist([], [], TODAY, TODAY)
        self.upcoming_appointments, self.tests = appointments, tests


def checkin(**answers):
    rows = [
        {"section_key": "x", "question_key": k, "question_text": f"{k}?", "answer_value": v, "answer_label": v.title()}
        | {"numeric_value": None, "answered_at": "2026-03-18T00:00:00Z"}
        for k, v in answers.items()
    ]
    none = CheckinProgress(answered=0, total=0, required_answered=0, required_total=0, missing_required=[])
    return CheckinOut(date=TODAY, status="completed", editable=False, answers=answers, responses=rows, progress=none)


def test_prompts_for_a_good_day_stay_quiet():
    said = checkin(wellbeing_mood="good", wellbeing_routine="alone")
    prompts = build_prompts(person(), Home(checklist(taken=("morning", "night"))), said, [])
    assert [p.title for p in prompts] == ["All medicines are marked as taken today"]


def test_prompts_repeat_what_was_said_and_never_diagnose():
    said = checkin(wellbeing_mood="very_low", wellbeing_routine="with_help")
    prompts = build_prompts(person(), Home(checklist(taken=("morning",))), said, [alert()])
    assert [(p.kind, p.title) for p in prompts] == [
        ("health", "Walking has been shorter"),
        ("help", "Asha may like some help"),
        ("company", "Asha may enjoy some company"),
        ("medicine", "1 of 2 medicines marked today"),
    ]
    assert prompts[1].detail == "Today: wellbeing_routine? “With_Help”"


def test_old_answers_are_not_used_as_if_they_were_current():
    said = checkin(wellbeing_mood="very_low")
    [p] = build_prompts(person("not_started", days=5), Home(), said, [])
    assert p.title == "No check-in for 5 days"
    assert "on Friday 13 March" in p.detail


def test_prompts_for_coming_appointments_and_tests():
    [soon] = on_day([visit(TODAY + timedelta(days=2))], TODAY + timedelta(days=2))
    late = to_out(lab(due=YESTERDAY), TODAY)
    a, b = build_prompts(
        person(share_checkins=False, share_medicines=False), Home(appointments=[soon], tests=[late]), None, []
    )
    assert (a.title, b.title) == ("Coming up: Eye doctor", "Blood test is past its date")
    assert a.detail.startswith("On Friday 20 March at 10:30 am (City Clinic).")
