import { CalendarDays, Check, Dumbbell, Minus, Pill } from "lucide-react";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress-bar";
import { MedicineChecklist } from "@/features/medicines/medicine-checklist";
import { cx } from "@/lib/cx";
import { formatDate } from "@/lib/dates";
import type { Checklist, HomeExercise, Week, WeekDay } from "@/types/api";

/** Cards about one day or week, shown on Home and on the caregiver's overview. */

function dayState(day: WeekDay): { text: string; mark: React.ReactNode; className: string } {
  if (day.status === "completed") {
    return { text: "done", mark: <Check className="size-5 sm:size-6" strokeWidth={3} />, className: "border-good bg-good text-white" };
  }
  if (day.status === "in_progress") {
    return { text: "started, not finished", mark: <Minus className="size-5 sm:size-6" strokeWidth={3} />, className: "border-notice bg-notice-soft text-notice" };
  }
  if (day.is_future || day.before_joining) return { text: "", mark: null, className: "border-line bg-page" };
  if (day.is_today) return { text: "not done yet", mark: null, className: "border-primary bg-surface" };
  return { text: "missed", mark: null, className: "border-control border-dashed bg-surface" };
}

export function WeekCard({ week, children }: { week: Week; children?: React.ReactNode }) {
  return (
    <Card title="This week" icon={CalendarDays} aside={<span className="text-lg text-muted">Check-ins</span>}>
      <p className="mb-3 text-lg">
        <strong>
          {week.completed} of {week.days_so_far}
        </strong>{" "}
        {week.days_so_far === 1 ? "day" : "days"} done so far
      </p>
      <ol className="grid grid-cols-7 gap-1 sm:gap-2">
        {week.days.map((day) => {
          const state = dayState(day);
          return (
            <li key={day.date} className="flex flex-col items-center gap-1">
              <span aria-hidden className={cx("text-sm sm:text-base", day.is_today ? "font-bold" : "text-muted")}>
                {formatDate(day.date, "weekday")}
              </span>
              <span aria-hidden className={cx("flex size-8 items-center justify-center rounded-full border-2 sm:size-12", state.className)}>
                {state.mark}
              </span>
              <span className="sr-only">
                {formatDate(day.date)}
                {state.text && `: ${state.text}`}
              </span>
            </li>
          );
        })}
      </ol>
      {children}
    </Card>
  );
}

/** `children` is shown when no medicine is due. */
export function MedicineCard({ medication, children }: { medication: Checklist; children: React.ReactNode }) {
  return (
    <Card
      title="Medicines today"
      icon={Pill}
      aside={
        medication.total > 0 && (
          <span className="text-lg font-semibold">
            {medication.taken} of {medication.total} taken
          </span>
        )
      }
    >
      {medication.total > 0 ? <MedicineChecklist checklist={medication} /> : children}
    </Card>
  );
}

export function ExerciseCard({ exercises, children }: { exercises: HomeExercise[]; children?: React.ReactNode }) {
  const done = exercises.filter((e) => e.completed).length;
  return (
    <Card
      title="Exercises today"
      icon={Dumbbell}
      aside={
        <span className="text-lg font-semibold">
          {done} of {exercises.length} done
        </span>
      }
    >
      <ProgressBar value={done} max={exercises.length} label="Exercises done today" />
      <ul className="mt-4 space-y-2 text-lg">
        {exercises.map((e) => (
          <li key={e.exercise_id} className="flex items-center gap-3">
            <span
              aria-hidden
              className={cx(
                "flex size-7 shrink-0 items-center justify-center rounded-full border-2",
                e.completed ? "border-good bg-good text-white" : "border-control",
              )}
            >
              {e.completed && <Check className="size-4" strokeWidth={4} />}
            </span>
            <span>
              {e.name}
              {e.repetitions !== null && <span className="text-muted"> ({e.repetitions} times)</span>}
              <span className="sr-only">{e.completed ? ": done" : ": not done yet"}</span>
            </span>
          </li>
        ))}
      </ul>
      {children}
    </Card>
  );
}
