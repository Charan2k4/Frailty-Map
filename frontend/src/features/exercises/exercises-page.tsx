"use client";

import { CalendarDays, ChevronDown, CircleCheck } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/card";
import { Alert, QueryView, SaveError } from "@/components/ui/feedback";
import { Stepper } from "@/components/ui/stepper";
import { useExercises, useSaveExercise } from "@/hooks/queries";
import type { IsoDate } from "@/lib/dates";
import type { Exercise } from "@/types/api";
import { ExercisePicture } from "./exercise-picture";

const MAX_REPETITIONS = 1000;

export function ExercisesPage() {
  const library = useExercises();
  return (
    <>
      <PageHeader title="My exercises" />
      <Alert tone="notice" className="mb-6">
        <p className="text-lg font-semibold">Before you start</p>
        <p className="text-lg">
          Ask your doctor or physiotherapist which of these are right for you. Stop if you feel pain, dizzy, breathless or
          unsteady, and get help.
        </p>
      </Alert>
      <QueryView query={library} loadingLabel="Loading your exercises…">
        {({ today, exercises }) => (
          <ul className="space-y-6">
            {exercises.map((exercise) => (
              <ExerciseCard key={exercise.id} exercise={exercise} today={today} />
            ))}
          </ul>
        )}
      </QueryView>
    </>
  );
}

function ExerciseCard({ exercise, today }: { exercise: Exercise; today: IsoDate }) {
  const save = useSaveExercise(exercise.id, today);
  const [editing, setEditing] = useState(false);
  const [repetitions, setRepetitions] = useState(exercise.today?.repetitions ?? null);
  const done = exercise.today?.completed ?? false;
  const days = exercise.days_done_this_week;

  const record = () => save.mutate({ completed: true, repetitions }, { onSuccess: () => setEditing(false) });

  return (
    <li className="rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <article aria-labelledby={exercise.slug} className="grid grid-cols-1 gap-5 sm:grid-cols-[2fr_3fr]">
        <div>
          <ExercisePicture exercise={exercise} />
        </div>
        <div className="space-y-3">
          <h2 id={exercise.slug} className="text-2xl font-bold">
            {exercise.name}
          </h2>
          <p className="text-lg">{exercise.description}</p>
          <p className="flex items-start gap-2 text-lg text-muted">
            <CalendarDays aria-hidden className="mt-1 size-6 shrink-0" />
            <span>
              {exercise.recommended_frequency ?? "How often: ask your physiotherapist."}
              <br />
              <strong className="text-ink">
                Done on {days} {days === 1 ? "day" : "days"} this week
              </strong>
            </span>
          </p>
        </div>

        <details className="group rounded-xl border border-line sm:col-span-2">
          <summary className="flex min-h-14 list-none items-center justify-between rounded-xl px-4 text-lg font-semibold text-primary hover:bg-primary-soft [&::-webkit-details-marker]:hidden">
            How to do it
            <ChevronDown aria-hidden className="size-6 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-3 px-4 pb-4 text-lg">
            <ol className="list-decimal space-y-2 pl-6 marker:font-bold">
              {exercise.instructions.map((instruction) => (
                <li key={instruction}>{instruction}</li>
              ))}
            </ol>
            {exercise.safety_note && <p className="font-semibold">{exercise.safety_note}</p>}
            {exercise.review_status === "needs_review" && (
              <p className="text-muted">These steps are waiting to be checked by a physiotherapist.</p>
            )}
          </div>
        </details>

        <div className="space-y-4 border-t border-line pt-4 sm:col-span-2">
          {done && !editing ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className="flex items-center gap-2 text-xl font-bold text-good">
                <CircleCheck aria-hidden className="size-8" />
                Done today
                {exercise.today?.repetitions != null && `: ${exercise.today.repetitions} times`}
              </p>
              <div className="flex gap-2">
                <Button variant="quiet" aria-label={`Change ${exercise.name}`} onClick={() => setEditing(true)}>
                  Change
                </Button>
                <Button
                  variant="quiet"
                  aria-label={`Undo ${exercise.name}`}
                  busy={save.isPending}
                  onClick={() => save.mutate(null, { onSuccess: () => setRepetitions(null) })}
                >
                  Undo
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-5">
              <div>
                <p className="mb-2 text-lg font-semibold">
                  How many did you do? <span className="font-normal text-muted">(optional)</span>
                </p>
                <Stepper
                  label={`${exercise.name}: how many`}
                  value={repetitions}
                  min={1}
                  max={MAX_REPETITIONS}
                  unit="times"
                  bigStep={5}
                  onChange={setRepetitions}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                {editing && (
                  <Button variant="secondary" disabled={save.isPending} onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                )}
                <Button busy={save.isPending} aria-label={editing ? undefined : `Mark as done: ${exercise.name}`} onClick={record}>
                  {editing ? "Save" : "Mark as done"}
                </Button>
              </div>
            </div>
          )}
          <SaveError error={save.error} />
        </div>
      </article>
    </li>
  );
}
