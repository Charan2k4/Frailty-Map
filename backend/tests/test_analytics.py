from datetime import date, timedelta

import pytest

from app.services.analytics import (
    completion_trend,
    exercise_trends,
    group_by_question,
    make_window,
    medication_trend,
    notice_changes,
    question_trend,
)
from tests.factories import answer, choice, number

TODAY = date(2026, 3, 18)  # a Wednesday
WATER = number("water")
BALANCE = choice("balance", ["stick", "help", "steady"])


def ago(n: int) -> date:
    return TODAY - timedelta(days=n)


# --- Time windows -----------------------------------------------------------


@pytest.mark.parametrize(
    ("period", "count", "start", "previous_start"),
    [
        ("week", 7, date(2026, 3, 12), date(2026, 3, 5)),
        ("month", 30, date(2026, 2, 17), date(2026, 1, 18)),
        ("six_months", 26, date(2025, 9, 18), date(2025, 3, 20)),
        ("year", 12, date(2025, 4, 1), date(2024, 4, 1)),
    ],
)
def test_windows_end_today_without_gaps_or_overlaps(period, count, start, previous_start):
    w = make_window(period, TODAY)
    assert len(w.buckets) == count
    assert (w.start, w.end, w.previous_start) == (start, TODAY, previous_start)
    assert w.previous_end == w.start - timedelta(days=1)
    for a, b in zip(w.buckets, w.buckets[1:], strict=False):
        assert b.start == a.end + timedelta(days=1)


# --- Missing data -----------------------------------------------------------


def test_missing_days_are_none_and_do_not_lower_the_average():
    records = [answer(WATER, ago(5), 8), answer(WATER, ago(1), 6)]
    trend = question_trend(WATER, records, make_window("week", TODAY))
    assert [v and v.average for v in trend.values] == [None, 8, None, None, None, 6, None]
    assert trend.summary.average == 7
    assert trend.summary.recorded_days == 2


def test_a_recorded_zero_is_kept_as_zero():
    trend = question_trend(WATER, [answer(WATER, TODAY, 0), answer(WATER, ago(1), 4)], make_window("week", TODAY))
    assert trend.values[-1].average == 0
    assert (trend.summary.average, trend.summary.lowest) == (2, 0)


def test_no_records_gives_an_empty_summary():
    trend = question_trend(BALANCE, [], make_window("month", TODAY))
    assert trend.values == [None] * 30
    assert trend.summary.recorded_days == 0
    assert trend.summary.most_common == []
    assert trend.comparison is None


# --- Summaries and comparisons ----------------------------------------------


def test_most_common_answer_reports_ties():
    records = [answer(BALANCE, ago(i), v) for i, v in enumerate(["steady", "steady", "help", "help", "stick"])]
    summary = question_trend(BALANCE, records, make_window("week", TODAY)).summary
    assert {(a.label, a.days) for a in summary.most_common} == {("Steady", 2), ("Help", 2)}


def test_periods_are_not_compared_without_enough_records():
    window = make_window("week", TODAY)
    now = [answer(WATER, ago(i), 5) for i in range(7)]
    two_before = [answer(WATER, ago(i), 8) for i in (8, 9)]
    three_before = [*two_before, answer(WATER, ago(10), 8)]
    assert question_trend(WATER, now + two_before, window).comparison is None
    assert question_trend(WATER, now + three_before, window).comparison == (
        "Lower than the period before, when the average was 8 glasses."
    )


def test_choice_comparison_names_the_earlier_answer():
    records = [answer(BALANCE, ago(i), "help") for i in range(4)]
    records += [answer(BALANCE, ago(i), "steady") for i in range(7, 11)]
    trend = question_trend(BALANCE, records, make_window("week", TODAY))
    assert trend.comparison == "In the period before, the most common answer was “Steady”."


def test_long_periods_count_answers_instead_of_averaging_them():
    records = [answer(BALANCE, ago(0), "steady"), answer(BALANCE, ago(1), "help"), answer(BALANCE, ago(2), "steady")]
    last = question_trend(BALANCE, records, make_window("six_months", TODAY)).values[-1]
    assert last.counts == {"steady": 2, "help": 1}
    assert last.average is None


def test_retired_answer_options_still_appear():
    old = {**answer(BALANCE, ago(1), "steady"), "value": "wobbly", "label": "Wobbly", "rank": 2}
    trend = question_trend(BALANCE, [old], make_window("week", TODAY))
    assert trend.options[-1].label == "Wobbly"


# --- Check-in completion ----------------------------------------------------


def checkin(day, status="completed"):
    return {"date": day.isoformat(), "status": status}


def test_days_before_joining_are_not_missed():
    t = completion_trend([checkin(ago(1))], make_window("week", TODAY), joined=ago(2), today=TODAY)
    assert (t.completed, t.counted_days) == (1, 2)
    assert t.previous_counted_days == 0


def test_today_only_counts_once_it_is_complete():
    window = make_window("week", TODAY)
    assert completion_trend([], window, ago(100), TODAY).counted_days == 6
    assert completion_trend([checkin(TODAY, "in_progress")], window, ago(100), TODAY).counted_days == 6
    assert completion_trend([checkin(TODAY)], window, ago(100), TODAY).counted_days == 7


def test_partial_checkins_are_reported_separately():
    t = completion_trend([checkin(ago(1), "in_progress"), checkin(ago(2))], make_window("week", TODAY), ago(100), TODAY)
    assert (t.completed, t.partial, t.counted_days) == (1, 1, 6)


# --- Exercises --------------------------------------------------------------


def test_exercise_totals():
    def log(day, reps, completed=True):
        return {"date": day.isoformat(), "exercise_id": EX, "repetitions": reps, "completed": completed}

    EX = "00000000-0000-0000-0000-000000000001"
    logs = [log(TODAY, 10), log(ago(1), None), log(ago(2), 5, completed=False), log(ago(8), 7)]
    [t] = exercise_trends([{"id": EX, "name": "Sit to stand"}], logs, make_window("week", TODAY))
    assert (t.days_done, t.total_repetitions) == (2, 15)
    assert (t.previous_days_done, t.previous_total_repetitions) == (1, 7)
    assert t.values[-1].repetitions == 10
    assert t.values[-2].repetitions is None  # done, but no count entered
    assert t.values[0] is None  # nothing recorded


# --- Medicines --------------------------------------------------------------


def medicine(id_, times, start, end=None, name="Vitamin D"):
    return {
        "id": id_,
        "name": name,
        "times": times,
        "start_date": start.isoformat(),
        "end_date": end and end.isoformat(),
    }


def dose(id_, day, slot, status="taken"):
    return {"medication_id": id_, "date": day.isoformat(), "time_slot": slot, "status": status}


def test_unrecorded_doses_are_not_called_skipped_and_today_is_still_open():
    logs = [dose("a", ago(1), "morning"), dose("a", ago(2), "morning", "skipped")]
    t = medication_trend([medicine("a", ["morning", "night"], ago(2))], logs, make_window("week", TODAY), TODAY).totals
    assert (t.taken, t.skipped, t.not_recorded, t.total) == (1, 1, 2, 4)


def test_changing_the_times_does_not_change_past_completion():
    before = medicine("a", ["morning"], ago(4), ago(2))
    after = medicine("b", ["morning", "night"], ago(1))
    logs = [dose("a", ago(i), "morning") for i in (4, 3, 2)] + [dose("b", ago(1), "morning")]
    t = medication_trend([before, after], logs, make_window("week", TODAY), TODAY)
    assert (t.totals.taken, t.totals.total) == (4, 5)
    assert [(m.name, m.taken, m.total) for m in t.by_medicine] == [("Vitamin D", 4, 5)]


def test_no_medicines_means_no_values():
    t = medication_trend([], [], make_window("week", TODAY), TODAY)
    assert t.totals.total == 0
    assert t.values == [None] * 7


# --- Changes noticed --------------------------------------------------------


def changes(question, recent, usual):
    records = [answer(question, ago(i), v) for i, v in enumerate(recent) if v is not None]
    records += [answer(question, ago(7 + i), v) for i, v in enumerate(usual) if v is not None]
    return notice_changes([question], group_by_question(records), TODAY)


def test_a_lasting_change_is_noticed():
    result = changes(BALANCE, ["help"] * 6, ["steady"] * 12)
    [c] = result.changes
    assert (c.usual, c.recent, c.different_days, c.recorded_days) == ("Steady", "Help", 6, 6)


def test_one_unusual_day_is_not_a_change():
    result = changes(BALANCE, ["stick"] + ["steady"] * 6, ["steady"] * 20)
    assert (result.changes, result.checked) == ([], 1)


@pytest.mark.parametrize(("recent", "usual"), [(4, 28), (7, 9)])
def test_too_few_records_are_not_checked(recent, usual):
    result = changes(BALANCE, ["stick"] * recent, ["steady"] * usual)
    assert (result.changes, result.checked) == ([], 0)


def test_answers_on_both_sides_of_usual_are_not_a_change():
    assert changes(WATER, [2, 9, 2, 9, 2, 9], [5] * 14).changes == []


def test_number_changes_describe_the_usual_amount():
    [c] = changes(WATER, [3, 3, 2, 3, 4], [6, 7, 6, 6, 7, 6, 6, 6, 7, 6]).changes
    assert (c.usual, c.recent) == ("About 6 glasses", "About 3 glasses")
