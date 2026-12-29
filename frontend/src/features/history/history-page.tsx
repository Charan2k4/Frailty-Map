"use client";

import { Check, ChevronLeft, ChevronRight, Dumbbell, Minus, Pill } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button, LinkButton } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert, LoadError, QueryView } from "@/components/ui/feedback";
import { AnswersReview } from "@/features/checkin/answers-review";
import { MedicineChecklist } from "@/features/medicines/medicine-checklist";
import { useCheckin, useCheckinDays, useChecklist, useExerciseLogs, useExercises, useQuestionnaire } from "@/hooks/queries";
import { cx } from "@/lib/cx";
import { formatDate, formatTimestamp, monthGrid, relativeDay, toDate, toIso, type IsoDate } from "@/lib/dates";
import type { Checkin, CheckinStatus } from "@/types/api";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function HistoryPage({ date }: { date?: IsoDate }) {
  const today = useCheckin("today"); // the server decides which day is "today"
  return (
    <>
      <PageHeader title="Past check-ins">Choose a day to see what you recorded.</PageHeader>
      <QueryView query={today}>{(checkin) => <DayPicker today={checkin.date} initial={date} />}</QueryView>
    </>
  );
}

function DayPicker({ today, initial }: { today: IsoDate; initial?: IsoDate }) {
  const [selected, setSelected] = useState<IsoDate>(initial && initial <= today ? initial : today);
  const [month, setMonth] = useState(() => {
    const d = toDate(selected);
    return { year: d.getFullYear(), index: d.getMonth() };
  });
  const details = useRef<HTMLDivElement>(null);
  const chosen = useRef(false);

  const first = toIso(new Date(month.year, month.index, 1));
  const last = toIso(new Date(month.year, month.index + 1, 0));
  const days = useCheckinDays(first, last);
  const status = new Map<IsoDate, CheckinStatus>(days.data?.map((d) => [d.date, d.status]));

  const move = (by: number) =>
    setMonth(({ year, index }) => {
      const d = new Date(year, index + by, 1);
      return { year: d.getFullYear(), index: d.getMonth() };
    });

  // On a small screen the answers are below the calendar, so bring them into view.
  useEffect(() => {
    if (chosen.current) details.current?.scrollIntoView({ block: "start" });
  }, [selected]);

  const choose = (day: IsoDate) => {
    chosen.current = true;
    setSelected(day);
  };

  return (
    <div className="space-y-6">
      <section aria-label="Calendar" className="rounded-2xl border border-line bg-surface p-3 sm:p-6">
        <div className="mb-3 flex items-center justify-between">
          <Button variant="quiet" aria-label="Month before" onClick={() => move(-1)}>
            <ChevronLeft aria-hidden className="size-8" />
          </Button>
          <h2 aria-live="polite" className="text-xl font-bold">
            {formatDate(first, "monthYear")}
          </h2>
          <Button variant="quiet" aria-label="Next month" disabled={last >= today} onClick={() => move(1)}>
            <ChevronRight aria-hidden className="size-8" />
          </Button>
        </div>
        {days.error && <LoadError error={days.error} onRetry={() => void days.refetch()} />}
        <table className={cx("w-full table-fixed text-center", days.isPlaceholderData && "opacity-50")}>
          <thead>
            <tr>
              {weekdays.map((d) => (
                <th key={d} scope="col" className="pb-1 text-base font-semibold text-muted">
                  {d}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(month.year, month.index).map((week, i) => (
              <tr key={i}>
                {week.map((day, j) => (
                  <td key={j} className="p-0.5 sm:p-1">
                    {day && <DayButton day={day} today={today} status={status.get(day)} selected={day === selected} onChoose={choose} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-muted">
          <li className="flex items-center gap-2">
            <Check aria-hidden className="size-5 rounded bg-good text-white" strokeWidth={3} /> Completed
          </li>
          <li className="flex items-center gap-2">
            <Minus aria-hidden className="size-5 rounded border border-notice bg-notice-soft text-notice" strokeWidth={3} /> Not finished
          </li>
        </ul>
      </section>

      <div ref={details}>
        <DayDetails key={selected} day={selected} today={today} />
      </div>
    </div>
  );
}

function DayButton({
  day,
  today,
  status,
  selected,
  onChoose,
}: {
  day: IsoDate;
  today: IsoDate;
  status: CheckinStatus | undefined;
  selected: boolean;
  onChoose: (day: IsoDate) => void;
}) {
  const completed = status === "completed";
  const partial = status === "in_progress";
  return (
    <button
      type="button"
      disabled={day > today}
      aria-pressed={selected}
      aria-label={`${formatDate(day, "full")}, ${completed ? "completed" : partial ? "not finished" : "no check-in"}`}
      onClick={() => onChoose(day)}
      className={cx(
        "flex h-14 w-full flex-col items-center justify-center rounded-lg border-2 text-lg font-semibold leading-none disabled:border-transparent disabled:font-normal disabled:text-control",
        completed && "border-good bg-good text-white",
        partial && "border-notice bg-notice-soft",
        !status && "border-line hover:border-control",
        selected && "outline-4 outline-offset-1 outline-primary",
      )}
    >
      {toDate(day).getDate()}
      {completed && <Check aria-hidden className="size-4" strokeWidth={4} />}
      {partial && <Minus aria-hidden className="size-4 text-notice" strokeWidth={4} />}
    </button>
  );
}

function DayDetails({ day, today }: { day: IsoDate; today: IsoDate }) {
  const checkin = useCheckin(day);
  const checklist = useChecklist(day);
  const logs = useExerciseLogs(day);
  const library = useExercises();
  const name = (id: string) => library.data?.exercises.find((e) => e.id === id)?.name;
  const done = logs.data?.filter((l) => name(l.exercise_id)) ?? [];
  const relative = relativeDay(day, today);

  return (
    <section aria-label={formatDate(day, "full")} className="space-y-4">
      <h2 className="text-2xl font-bold">
        {relative !== formatDate(day) && `${relative}, `}
        {formatDate(day, "full")}
      </h2>

      <QueryView query={checkin}>{(record) => <CheckinRecord record={record} />}</QueryView>

      {checklist.error ? (
        <LoadError error={checklist.error} onRetry={() => void checklist.refetch()} />
      ) : (
        checklist.data &&
        checklist.data.total > 0 && (
          <Card title="Medicines" icon={Pill} aside={<span className="text-lg font-semibold">{checklist.data.taken} of {checklist.data.total} taken</span>}>
            <MedicineChecklist checklist={checklist.data} />
          </Card>
        )
      )}
      {logs.error ? (
        <LoadError error={logs.error} onRetry={() => void logs.refetch()} />
      ) : (
        done.length > 0 && (
          <Card title="Exercises" icon={Dumbbell}>
            <ul className="space-y-1 text-lg">
              {done.map((log) => (
                <li key={log.exercise_id}>
                  <strong>{name(log.exercise_id)}</strong>
                  {log.repetitions !== null ? `: ${log.repetitions} times` : ": done"}
                </li>
              ))}
            </ul>
          </Card>
        )
      )}
    </section>
  );
}

function CheckinRecord({ record }: { record: Checkin }) {
  const questionnaire = useQuestionnaire();
  if (record.responses.length === 0) {
    return (
      <Alert>
        <p className="text-lg">No check-in was recorded on this day.</p>
        {record.editable && (
          <LinkButton className="mt-3" href={`/check-in?date=${record.date}`}>
            Fill it in now
          </LinkButton>
        )}
      </Alert>
    );
  }
  const title = (key: string) => questionnaire.data?.sections.find((s) => s.key === key)?.title ?? "Answers";
  const areas = [...new Set(record.responses.map((r) => r.section_key))];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg text-muted">
          {record.status === "completed" && record.submitted_at
            ? `Completed ${formatTimestamp(record.submitted_at)}`
            : "This check-in was started but not finished."}
        </p>
        {record.editable && (
          <LinkButton variant="secondary" href={`/check-in?date=${record.date}`}>
            {record.status === "completed" ? "Change answers" : "Finish it now"}
          </LinkButton>
        )}
      </div>
      {areas.map((area) => (
        <AnswersReview
          key={area}
          sectionKey={area}
          title={title(area)}
          rows={record.responses
            .filter((r) => r.section_key === area)
            .map((r) => ({ key: r.question_key, question: r.question_text, answer: r.answer_label }))}
        />
      ))}
    </>
  );
}
