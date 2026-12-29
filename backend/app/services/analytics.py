"""Trends and summaries, calculated from recorded entries only.

Rules followed throughout:
  * A day without a record is None ("not recorded"). It is never counted as zero.
  * Averages and "most common" use recorded days only, and say how many there were.
  * Two periods are compared only when both have enough recorded days.
  * Results describe the person's own answers. They are not scores or diagnoses.

The functions here are pure (no database), so every calculation can be tested directly.
"""

from collections import Counter, defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from statistics import fmean, median_low
from typing import Any

from app.schemas.analytics import (
    AnswerCount,
    Bucket,
    BucketValue,
    ChangeCheck,
    CompletionBucket,
    CompletionTrend,
    DoseCounts,
    ExerciseBucket,
    ExerciseTrend,
    MedicationTrend,
    MedicineCompletion,
    NoticedChange,
    Period,
    QuestionSummary,
    QuestionTrend,
)
from app.schemas.checkins import Option, Question
from app.services.medications import active_on
from app.utils.dates import days_between, month_end, month_start

Record = dict[str, Any]

# How many recorded days BOTH periods need before they are compared.
MINIMUM_RECORDS: dict[Period, int] = {"week": 3, "month": 7, "six_months": 14, "year": 14}

# "Changes noticed": compares recent answers with the person's own usual answer.
# Plain counting rules, pending review by a doctor or physiotherapist.
RECENT_DAYS = 7
USUAL_DAYS = 28
MIN_RECENT_RECORDS = 5
MIN_USUAL_RECORDS = 10
SAME_SIDE_SHARE = 0.8


@dataclass(frozen=True)
class Window:
    period: Period
    bucket_size: str
    buckets: list[Bucket]
    previous_start: date
    previous_end: date

    @property
    def start(self) -> date:
        return self.buckets[0].start

    @property
    def end(self) -> date:
        return self.buckets[-1].end


def make_window(period: Period, today: date) -> Window:
    """The period ending today, split into buckets, plus the period just before it."""
    if period in ("week", "month"):
        length = 7 if period == "week" else 30
        days = days_between(today - timedelta(days=length - 1), today)
        buckets, size = [Bucket(start=d, end=d) for d in days], "day"
    elif period == "six_months":
        length, size = 26 * 7, "week"
        first = today - timedelta(days=length - 1)
        starts = [first + timedelta(days=7 * i) for i in range(26)]
        buckets = [Bucket(start=s, end=s + timedelta(days=6)) for s in starts]
    else:
        size = "month"
        starts = [month_start(today, months_back=i) for i in range(11, -1, -1)]
        buckets = [Bucket(start=s, end=min(month_end(s), today)) for s in starts]
        return Window(period, size, buckets, month_start(starts[0], 12), starts[0] - timedelta(days=1))
    previous_end = buckets[0].start - timedelta(days=1)
    return Window(period, size, buckets, previous_end - timedelta(days=length - 1), previous_end)


def _day(record: Record) -> date:
    return date.fromisoformat(record["date"])


def _between(records: Iterable[Record], start: date, end: date) -> list[Record]:
    low, high = start.isoformat(), end.isoformat()
    return [r for r in records if low <= r["date"] <= high]


def _split(records: Sequence[Record], buckets: Sequence[Bucket]) -> list[list[Record]]:
    return [_between(records, b.start, b.end) for b in buckets]


def _round(value: float) -> float:
    return round(value, 1)


# --- Questions --------------------------------------------------------------


def _options_seen(question: Question, records: Iterable[Record]) -> list[Option]:
    """Current answer options, plus any retired ones that appear in older records."""
    options = {o.value: o for o in question.options}
    for r in records:
        if r["value"] not in options:
            options[r["value"]] = Option(value=r["value"], label=r["label"], rank=r["rank"])
    return list(options.values())


def summarise(question: Question, records: Sequence[Record]) -> QuestionSummary:
    if question.input_type == "number":
        numbers = [r["number"] for r in records if r["number"] is not None]
        return QuestionSummary(
            recorded_days=len(numbers),
            most_common=[],
            average=_round(fmean(numbers)) if numbers else None,
            lowest=min(numbers, default=None),
            highest=max(numbers, default=None),
        )
    counts = Counter(r["label"] for r in records)
    top = max(counts.values(), default=0)
    return QuestionSummary(
        recorded_days=len(records),
        most_common=[AnswerCount(label=label, days=n) for label, n in counts.items() if n == top],
        average=None,
        lowest=None,
        highest=None,
    )


def _amount(value: float, unit: str | None) -> str:
    return f"{value:g} {unit}" if unit else f"{value:g}"


def compare(question: Question, now: QuestionSummary, before: QuestionSummary, minimum: int) -> str | None:
    """A neutral sentence, or None when there are too few records to be fair."""
    if min(now.recorded_days, before.recorded_days) < minimum:
        return None
    if question.input_type == "number":
        if now.average == before.average:
            return f"The average is the same as the period before ({_amount(before.average, question.unit)})."
        direction = "Higher" if now.average > before.average else "Lower"
        return f"{direction} than the period before, when the average was {_amount(before.average, question.unit)}."
    current, earlier = ({a.label for a in s.most_common} for s in (now, before))
    if current == earlier:
        return "The most common answer is the same as the period before."
    labels = " and ".join(f"“{a.label.rstrip('.')}”" for a in before.most_common)
    return f"In the period before, the most common answer was {labels}."


def _bucket_value(question: Question, records: list[Record], daily: bool) -> BucketValue | None:
    if not records:
        return None
    if question.input_type == "number":
        numbers = [r["number"] for r in records if r["number"] is not None]
        return BucketValue(recorded_days=len(numbers), average=_round(fmean(numbers))) if numbers else None
    if daily:
        return BucketValue(recorded_days=1, label=records[0]["label"], rank=records[0]["rank"])
    return BucketValue(recorded_days=len(records), counts=dict(Counter(r["value"] for r in records)))


def question_trend(question: Question, records: Sequence[Record], window: Window) -> QuestionTrend:
    """records: this question's answers only, one per day at most."""
    current = _between(records, window.start, window.end)
    now = summarise(question, current)
    before = summarise(question, _between(records, window.previous_start, window.previous_end))
    daily = window.bucket_size == "day"
    return QuestionTrend(
        **question.model_dump(
            include={
                "key",
                "section_key",
                "short_title",
                "question_text",
                "input_type",
                "unit",
                "min_value",
                "max_value",
            }
        ),
        options=_options_seen(question, current),
        values=[_bucket_value(question, rs, daily) for rs in _split(current, window.buckets)],
        summary=now,
        previous=before,
        comparison=compare(question, now, before, MINIMUM_RECORDS[window.period]),
    )


def group_by_question(responses: Iterable[Record]) -> dict[str, list[Record]]:
    grouped: dict[str, list[Record]] = defaultdict(list)
    for r in responses:
        grouped[r["key"]].append(r)
    return grouped


# --- Check-in completion ----------------------------------------------------


def _is_counted(day: date, joined: date, today: date, status: str | None) -> bool:
    """Days before joining are not "missed", and today is not missed until it is over."""
    if status is not None:
        return day < today or status == "completed"
    return joined <= day < today


def completion_trend(checkins: Sequence[Record], window: Window, joined: date, today: date) -> CompletionTrend:
    status = {_day(c): c["status"] for c in checkins}

    def count(start: date, end: date) -> CompletionBucket:
        days = days_between(start, end)
        return CompletionBucket(
            completed=sum(status.get(d) == "completed" for d in days),
            partial=sum(status.get(d) == "in_progress" for d in days),
            counted_days=sum(_is_counted(d, joined, today, status.get(d)) for d in days),
        )

    now, before = count(window.start, window.end), count(window.previous_start, window.previous_end)
    return CompletionTrend(
        completed=now.completed,
        partial=now.partial,
        counted_days=now.counted_days,
        previous_completed=before.completed,
        previous_counted_days=before.counted_days,
        values=[count(b.start, b.end) for b in window.buckets],
    )


# --- Exercises --------------------------------------------------------------


def _repetitions(logs: Iterable[Record]) -> int | None:
    entered = [log["repetitions"] for log in logs if log["repetitions"] is not None]
    return sum(entered) if entered else None


def exercise_trends(exercises: Iterable[Record], logs: Sequence[Record], window: Window) -> list[ExerciseTrend]:
    result = []
    for exercise in exercises:
        own = [log for log in logs if log["exercise_id"] == exercise["id"]]
        now = _between(own, window.start, window.end)
        before = _between(own, window.previous_start, window.previous_end)
        result.append(
            ExerciseTrend(
                exercise_id=exercise["id"],
                name=exercise["name"],
                days_done=sum(log["completed"] for log in now),
                total_repetitions=_repetitions(now),
                previous_days_done=sum(log["completed"] for log in before),
                previous_total_repetitions=_repetitions(before),
                values=[
                    ExerciseBucket(days_done=sum(x["completed"] for x in rs), repetitions=_repetitions(rs))
                    if rs
                    else None
                    for rs in _split(now, window.buckets)
                ],
            )
        )
    return result


# --- Medicines --------------------------------------------------------------


def medication_trend(
    medicines: Sequence[Record], logs: Sequence[Record], window: Window, today: date
) -> MedicationTrend:
    """Counts doses that were due. Doses still open today are not counted as unrecorded."""
    recorded = {(log["medication_id"], log["date"], log["time_slot"]): log["status"] for log in logs}

    def doses(medicine: Record, start: date, end: date) -> Counter[str]:
        found: Counter[str] = Counter()
        for day in days_between(start, min(end, today)):
            if not active_on(medicine, day):
                continue
            for slot in medicine["times"]:
                status = recorded.get((medicine["id"], day.isoformat(), slot))
                if status or day < today:
                    found[status or "not_recorded"] += 1
        return found

    def counts(found: Counter[str]) -> DoseCounts:
        return DoseCounts(
            taken=found["taken"],
            skipped=found["skipped"],
            not_recorded=found["not_recorded"],
            total=found.total(),
        )

    def all_doses(start: date, end: date) -> DoseCounts:
        return counts(sum((doses(m, start, end) for m in medicines), Counter()))

    # A change of times starts a new row for the same medicine, so group by name.
    by_name: dict[str, Counter[str]] = defaultdict(Counter)
    for m in medicines:
        by_name[m["name"]].update(doses(m, window.start, window.end))

    per_bucket = [all_doses(b.start, b.end) for b in window.buckets]
    return MedicationTrend(
        totals=all_doses(window.start, window.end),
        previous=all_doses(window.previous_start, window.previous_end),
        by_medicine=[
            MedicineCompletion(name=name, taken=found["taken"], total=found.total())
            for name, found in by_name.items()
            if found.total()
        ],
        values=[c if c.total else None for c in per_bucket],
    )


# --- Changes noticed --------------------------------------------------------


def changes_needed_from(today: date) -> date:
    return today - timedelta(days=RECENT_DAYS + USUAL_DAYS - 1)


def notice_changes(questions: Iterable[Question], by_question: dict[str, list[Record]], today: date) -> ChangeCheck:
    """Find answers that have stayed on one side of the person's own usual answer.

    One unusual day never counts. The usual answer is the middle answer (median) of the
    28 days before the last 7. A change is reported when at least 5 recent days were
    recorded and at least 80% of them are all higher, or all lower, than usual.
    """
    recent_start = today - timedelta(days=RECENT_DAYS - 1)
    usual_start, usual_end = changes_needed_from(today), recent_start - timedelta(days=1)
    changes, checked = [], 0

    for q in questions:
        field = "number" if q.input_type == "number" else "rank"
        records = [r for r in by_question.get(q.key, []) if r[field] is not None]
        recent = _between(records, recent_start, today)
        usual = _between(records, usual_start, usual_end)
        if len(recent) < MIN_RECENT_RECORDS or len(usual) < MIN_USUAL_RECORDS:
            continue
        checked += 1
        middle = median_low(r[field] for r in usual)
        above = [r for r in recent if r[field] > middle]
        below = [r for r in recent if r[field] < middle]
        different = max(above, below, key=len)
        if len(different) < SAME_SIDE_SHARE * len(recent):
            continue
        if q.input_type == "number":
            usual_text = f"About {_amount(middle, q.unit)}"
            recent_text = f"About {_amount(median_low(r[field] for r in different), q.unit)}"
        else:
            usual_text = next(r["label"] for r in reversed(usual) if r[field] == middle)
            recent_text = Counter(r["label"] for r in different).most_common(1)[0][0]
        changes.append(
            NoticedChange(
                key=q.key,
                section_key=q.section_key,
                short_title=q.short_title,
                usual=usual_text,
                recent=recent_text,
                different_days=len(different),
                recorded_days=len(recent),
            )
        )

    return ChangeCheck(
        changes=changes,
        checked=checked,
        rule=(
            f"We compare your last {RECENT_DAYS} days with your usual answer over the {USUAL_DAYS} days before. "
            f"A change is shown only if at least {MIN_RECENT_RECORDS} recent days are recorded and at least "
            f"{SAME_SIDE_SHARE:.0%} of them differ from your usual answer in the same direction."
        ),
    )
