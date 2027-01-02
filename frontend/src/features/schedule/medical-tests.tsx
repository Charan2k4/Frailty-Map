"use client";

import { CircleCheck, FlaskConical } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SaveError } from "@/components/ui/feedback";
import { Field } from "@/components/ui/field";
import { optionalText, RecordList } from "@/components/ui/record-list";
import { useCompleteTest, useRecordList } from "@/hooks/queries";
import { usePerson } from "@/hooks/use-person";
import { cx } from "@/lib/cx";
import { addDays, formatDate, relativeDay, type IsoDate } from "@/lib/dates";
import { testService } from "@/services";
import type { MedicalTest } from "@/types/api";

const statuses: Record<MedicalTest["status"], { label: string; className: string }> = {
  overdue: { label: "Past its date", className: "border-notice bg-notice-soft text-notice" },
  due_soon: { label: "Due soon", className: "border-primary bg-primary-soft text-primary" },
  upcoming: { label: "Coming up", className: "border-control text-muted" },
  completed: { label: "Done", className: "border-good bg-good-soft text-good" },
  no_date: { label: "No date yet", className: "border-control text-muted" },
};

export function TestDetails({ test, today }: { test: MedicalTest; today: IsoDate }) {
  const status = statuses[test.status];
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-lg font-bold">
        {test.name}
        <span className={cx("rounded-full border px-3 text-base font-semibold", status.className)}>{status.label}</span>
      </p>
      <p className="text-lg">
        <span className="text-muted">Next: </span>
        {test.next_due_on ? relativeDay(test.next_due_on, today) : "not set"}
      </p>
      <p className="text-lg">
        <span className="text-muted">Last done: </span>
        {test.last_completed_on ? formatDate(test.last_completed_on, "plain") : "not recorded"}
      </p>
      {test.instructions && (
        <p className="text-lg">
          <span className="text-muted">What the doctor said: </span>
          {test.instructions}
        </p>
      )}
    </>
  );
}

/** Tests with the dates the doctor gave. The app never suggests how often a test is needed. */
export function MedicalTests({ today, readOnly }: { today: IsoDate; readOnly: boolean }) {
  const person = usePerson();
  const service = testService(person?.id ?? null);
  return (
    <Card title="Medical tests" icon={FlaskConical}>
      <RecordList
        noun="test"
        emptyText="No medical tests added yet."
        readOnly={readOnly}
        {...useRecordList(service)}
        fields={[
          { name: "name", label: "Name of the test", hint: "For example: blood test", required: true, maxLength: 160 },
          { name: "last_completed_on", label: "When was it last done?", type: "date", min: "1900-01-01", max: today },
          { name: "next_due_on", label: "When is the next one?", hint: "Use the date the doctor gave.", type: "date" },
          { name: "instructions", label: "What did the doctor say?", hint: "For example: no breakfast before the test", maxLength: 1000 },
        ]}
        blank={{ name: "", last_completed_on: "", next_due_on: "", instructions: "" }}
        toForm={(t) => ({
          name: t.name,
          last_completed_on: t.last_completed_on ?? "",
          next_due_on: t.next_due_on ?? "",
          instructions: t.instructions ?? "",
        })}
        toInput={(v) => ({
          name: (v.name as string).trim(),
          last_completed_on: optionalText(v, "last_completed_on"),
          next_due_on: optionalText(v, "next_due_on"),
          instructions: optionalText(v, "instructions"),
        })}
        itemName={(t) => t.name}
        removeWarning="This cannot be undone."
        renderItem={(t) => (
          <>
            <TestDetails test={t} today={today} />
            {!readOnly && <CompleteTest test={t} today={today} listKey={service.path} />}
          </>
        )}
      />
    </Card>
  );
}

function CompleteTest({ test, today, listKey }: { test: MedicalTest; today: IsoDate; listKey: string }) {
  const complete = useCompleteTest(test.id, listKey);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(today);
  const [next, setNext] = useState("");

  if (!open) {
    return (
      <Button variant="secondary" className="mt-3" aria-label={`Mark as done: ${test.name}`} onClick={() => setOpen(true)}>
        <CircleCheck aria-hidden className="size-6" /> Mark as done
      </Button>
    );
  }
  return (
    <form
      className="mt-3 space-y-4 rounded-xl bg-page p-4"
      onSubmit={(e) => {
        e.preventDefault();
        complete.mutate({ completed_on: done, next_due_on: next || null }, { onSuccess: () => setOpen(false) });
      }}
    >
      <Field label="When was it done?" type="date" required min="1900-01-01" max={today} value={done} onChange={(e) => setDone(e.target.value)} />
      <Field
        label="When is the next one?"
        hint="Only if the doctor gave a date."
        type="date"
        optional
        min={done && addDays(done, 1)}
        value={next}
        onChange={(e) => setNext(e.target.value)}
      />
      <SaveError error={complete.error} />
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={complete.isPending}>
          Save
        </Button>
        <Button variant="secondary" disabled={complete.isPending} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
