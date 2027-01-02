"""Decides which reminders apply right now. Pure functions: no database, so every rule can be tested.

A reminder is listed for as long as its reason is true. notifications.py saves the list, and
closes a reminder once its reason has gone (the medicine was marked, the check-in was finished).

There is no background job: reminders are worked out whenever the app is open. Sending them
by push or email while the app is closed is described in docs/DEPLOYMENT.md.
"""

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from uuid import UUID

from app.schemas.alerts import HealthAlertOut
from app.schemas.checkins import CheckinStatus
from app.schemas.common import TIME_SLOTS, TimeSlot
from app.schemas.medications import ChecklistOut, DoseOut
from app.schemas.schedules import MedicalTestOut, Occurrence
from app.services.schedules import APPOINTMENT_KINDS
from app.utils.dates import clock

# --- Settings -------------------------------------------------------------------
# Used when a medicine has no clock time of its own.
USUAL_TIMES: dict[TimeSlot, time] = {
    "morning": time(8),
    "afternoon": time(13),
    "evening": time(18),
    "night": time(21),
}
MEDICINE_NOTICE = timedelta(minutes=60)  # how long before the time a medicine reminder appears
CHECKIN_FROM = time(17)  # when today's check-in is first suggested
TEST_NOTICE_DAYS = 7  # how long before its date a medical test is mentioned


@dataclass(frozen=True)
class Reminder:
    key: str  # one per event, so the same reminder is never saved twice
    kind: str
    title: str
    body: str | None = None
    link: str | None = None
    status: str = "active"  # "info" when there is nothing to do
    due_on: date | None = None
    expires_on: date | None = None
    time_slot: TimeSlot | None = None
    schedule_id: UUID | None = None
    medical_test_id: UUID | None = None
    alert_id: UUID | None = None


@dataclass(frozen=True)
class Facts:
    """What is known about one person right now. Parts that are not shared stay empty."""

    person_id: UUID
    name: str
    now: datetime  # local time where the person lives
    joined: date
    checkins: dict[date, CheckinStatus] | None = None  # yesterday and today; None = not shared
    medicines_today: ChecklistOut | None = None
    medicines_yesterday: ChecklistOut | None = None
    today_items: list[Occurrence] = field(default_factory=list)
    tomorrow_items: list[Occurrence] = field(default_factory=list)
    tests: list[MedicalTestOut] = field(default_factory=list)
    alerts: list[HealthAlertOut] = field(default_factory=list)

    @property
    def today(self) -> date:
        return self.now.date()

    @property
    def yesterday(self) -> date:
        return self.today - timedelta(days=1)

    def missed_yesterday(self) -> bool:
        checkins = self.checkins
        return checkins is not None and self.joined <= self.yesterday and checkins.get(self.yesterday) != "completed"


def _day(value: date) -> str:
    return f"{value.day} {value:%B}"


def _dose_time(dose: DoseOut) -> time:
    return dose.reminder_time or USUAL_TIMES[dose.time_slot]


def _place_and_time(o: Occurrence) -> str | None:
    return " · ".join(part for part in (o.start_time and clock(o.start_time), o.location) if part) or None


def _tests_soon(facts: Facts) -> list[MedicalTestOut]:
    last = facts.today + timedelta(days=TEST_NOTICE_DAYS)
    return [t for t in facts.tests if t.status in ("overdue", "due_soon") and t.next_due_on <= last]


def _test_text(test: MedicalTestOut) -> str:
    return f"It {'was' if test.status == 'overdue' else 'is'} planned for {_day(test.next_due_on)}."


def own_reminders(facts: Facts) -> list[Reminder]:
    """For the person the records belong to."""
    today, found = facts.today, []

    if facts.missed_yesterday():
        found.append(
            Reminder(
                key=f"checkin-missed:{facts.yesterday}",
                kind="checkin",
                title="Yesterday’s check-in is not finished",
                body="You can still fill it in.",
                link=f"/check-in?date={facts.yesterday}",
                due_on=facts.yesterday,
                expires_on=today,
            )
        )
    if facts.checkins is not None and facts.checkins.get(today) != "completed" and facts.now.time() >= CHECKIN_FROM:
        found.append(
            Reminder(
                key=f"checkin:{today}",
                kind="checkin",
                title="Time for today’s check-in",
                body="It takes a few minutes.",
                link="/check-in",
                due_on=today,
                expires_on=today,
            )
        )

    doses = facts.medicines_today.doses if facts.medicines_today else []
    for slot in TIME_SLOTS:
        due = [d for d in doses if d.time_slot == slot and d.status is None]
        if not due:
            continue
        first = min(map(_dose_time, due))
        if facts.now.replace(tzinfo=None) < datetime.combine(today, first) - MEDICINE_NOTICE:
            continue
        names = [f"{d.name}{f' {d.dosage}' if d.dosage else ''} at {clock(_dose_time(d))}" for d in due]
        found.append(
            Reminder(
                key=f"medicine:{today}:{slot}",
                kind="medicine",
                title=f"{slot.capitalize()} medicines",
                body=_shorten(", ".join(names)),
                link="/",
                due_on=today,
                expires_on=today,
                time_slot=slot,
            )
        )

    for o in facts.today_items:
        if o.status is None:
            found.append(
                Reminder(
                    key=f"schedule:{o.schedule_id}:{today}",
                    kind="schedule",
                    title=f"Today: {o.title}"[:200],
                    body=_place_and_time(o),
                    link="/schedule",
                    due_on=today,
                    expires_on=today,
                    schedule_id=o.schedule_id,
                )
            )
    found += _appointments_tomorrow(facts, "/schedule")
    found += _tests(facts, "/schedule")
    found += _alerts(facts, "/trends#needs-attention", None)
    return found


def caregiver_reminders(facts: Facts) -> list[Reminder]:
    """For somebody this person has given access to."""
    base, name = f"/caregiver/{facts.person_id}", facts.name.strip() or "The person you care for"
    found = []
    if facts.missed_yesterday():
        found.append(
            Reminder(
                key=f"care-checkin-missed:{facts.person_id}:{facts.yesterday}",
                kind="checkin",
                title=f"{name} did not finish a check-in yesterday",
                body="It may simply have been a busy day. A friendly call could be nice.",
                link=f"{base}/check-ins",
                due_on=facts.yesterday,
                expires_on=facts.today,
            )
        )
    if facts.medicines_yesterday:
        unmarked = sum(d.status is None for d in facts.medicines_yesterday.doses)
        if unmarked:
            found.append(
                Reminder(
                    key=f"care-medicine:{facts.person_id}:{facts.yesterday}",
                    kind="medicine",
                    title=f"{name}: {unmarked} medicine{'s' if unmarked > 1 else ''} not marked yesterday",
                    body="They may have been taken but not marked. You could ask.",
                    link=base,
                    due_on=facts.yesterday,
                    expires_on=facts.today,
                )
            )
    found += _appointments_tomorrow(facts, f"{base}/schedule", name)
    found += _tests(facts, f"{base}/schedule", name)
    found += _alerts(facts, f"{base}/trends#needs-attention", name)
    return found


def _shorten(value: str, limit: int = 600) -> str:
    return value if len(value) <= limit else value[: limit - 1] + "…"


def _titled(name: str | None, title: str) -> str:
    return _shorten(f"{name}: {title}" if name else title, 200)


def _appointments_tomorrow(facts: Facts, link: str, name: str | None = None) -> list[Reminder]:
    return [
        Reminder(
            key=f"tomorrow:{o.schedule_id}:{o.date}",
            kind="schedule",
            title=_titled(name, f"Tomorrow: {o.title}"),
            body=_place_and_time(o),
            link=link,
            status="info",
            due_on=o.date,
            expires_on=o.date,
            schedule_id=o.schedule_id,
        )
        for o in facts.tomorrow_items
        if o.kind in APPOINTMENT_KINDS
    ]


def _tests(facts: Facts, link: str, name: str | None = None) -> list[Reminder]:
    return [
        Reminder(
            key=f"test:{t.id}:{t.next_due_on}",
            kind="medical_test",
            title=_titled(name, f"{t.name} {'is past its date' if t.status == 'overdue' else 'is coming up'}"),
            body=_test_text(t),
            link=link,
            due_on=t.next_due_on,
            medical_test_id=t.id,
        )
        for t in _tests_soon(facts)
    ]


def _alerts(facts: Facts, link: str, name: str | None) -> list[Reminder]:
    return [
        Reminder(
            key=f"alert:{a.id}",
            kind="health_alert",
            title=_titled(name, f"{a.title} has changed" if a.reason == "change" else f"{a.title}: worth a look"),
            body=_shorten(f"{a.message} {a.suggestion if name else a.own_suggestion}"),
            link=link,
            alert_id=a.id,
        )
        for a in facts.alerts
        if a.status == "open"
    ]
