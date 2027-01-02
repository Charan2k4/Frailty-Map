"use client";

import { Pill, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { QueryView, SaveError } from "@/components/ui/feedback";
import { LazyDetails } from "@/components/ui/lazy-details";
import { optionalText, RecordList, type FieldSpec, type FormValues } from "@/components/ui/record-list";
import { useMedicationChanges, useMedications, useStoppedMedications } from "@/hooks/queries";
import { formatDate, formatTime, toIso } from "@/lib/dates";
import { labelOf } from "@/lib/options";
import type { MedicationInput } from "@/services";
import type { Frequency, Medication, TimeSlot } from "@/types/api";
import { timeSlots } from "./medicine-checklist";

const frequencies: { value: Frequency; label: string }[] = [
  { value: "daily", label: "Every day" },
  { value: "alternate_days", label: "Every other day" },
  { value: "weekdays", label: "On certain days of the week" },
];

const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((label, i) => ({
  value: String(i + 1),
  label,
}));

const clock = (slot: TimeSlot) => `clock_${slot}`;
const chosen = (values: FormValues) => values.times as TimeSlot[];

function fields(today: string): FieldSpec[] {
  const hasTimes = (v: FormValues) => chosen(v).length > 0;
  return [
    { name: "name", label: "Name of medicine", required: true, maxLength: 160 },
    { name: "dosage", label: "Dose", hint: "As written on the packet, for example: 1 tablet", maxLength: 80 },
    { name: "times", label: "When do you take it?", hint: "Leave empty if you take it only when needed.", type: "checkboxes", options: timeSlots },
    ...timeSlots.map(
      ({ value, label }): FieldSpec => ({
        name: clock(value),
        label: `${label}: at what time?`,
        hint: "Used for the reminder.",
        type: "time",
        visible: (v) => chosen(v).includes(value),
      }),
    ),
    { name: "frequency", label: "How often?", type: "select", options: frequencies, visible: hasTimes },
    {
      name: "weekdays",
      label: "Which days?",
      type: "checkboxes",
      options: weekdays,
      required: true,
      visible: (v) => hasTimes(v) && v.frequency === "weekdays",
    },
    { name: "start_date", label: "First day", hint: "Leave empty to start today.", type: "date", min: today, newOnly: true },
    { name: "end_date", label: "Last day", hint: "Leave empty if you keep taking it.", type: "date", min: today },
    { name: "instructions", label: "Instructions", hint: "For example: after food", maxLength: 300 },
  ];
}

const blank: FormValues = {
  name: "",
  dosage: "",
  times: [],
  ...Object.fromEntries(timeSlots.map((t) => [clock(t.value), ""])),
  frequency: "daily",
  weekdays: [],
  start_date: "",
  end_date: "",
  instructions: "",
};

const toForm = (m: Medication): FormValues => ({
  ...blank,
  name: m.name,
  dosage: m.dosage ?? "",
  times: m.times,
  ...Object.fromEntries(timeSlots.map((t) => [clock(t.value), m.reminder_times[t.value]?.slice(0, 5) ?? ""])),
  frequency: m.frequency,
  weekdays: m.weekdays.map(String),
  end_date: m.end_date ?? "",
  instructions: m.instructions ?? "",
});

function toInput(v: FormValues): MedicationInput {
  const times = chosen(v);
  const frequency = times.length > 0 ? (v.frequency as Frequency) : "daily";
  return {
    name: (v.name as string).trim(),
    dosage: optionalText(v, "dosage"),
    instructions: optionalText(v, "instructions"),
    times,
    reminder_times: Object.fromEntries(times.filter((t) => v[clock(t)]).map((t) => [t, v[clock(t)]])),
    frequency,
    weekdays: frequency === "weekdays" ? (v.weekdays as string[]).map(Number).sort() : [],
    ...(v.start_date && { start_date: v.start_date as string }),
    end_date: optionalText(v, "end_date"),
  };
}

/** "Morning at 8:00 am, night · on Monday, Friday" */
function when(m: Medication): string {
  if (m.times.length === 0) return "Only when needed";
  const times = m.times.map((t) => {
    const at = m.reminder_times[t];
    return `${labelOf(timeSlots, t)}${at ? ` at ${formatTime(at)}` : ""}`;
  });
  const days =
    m.frequency === "weekdays" ? `on ${m.weekdays.map((d) => labelOf(weekdays, String(d))).join(", ")}` : labelOf(frequencies, m.frequency)?.toLowerCase();
  return `${times.join(", ")} · ${days}`;
}

export function MedicineDetails({ medicine: m }: { medicine: Medication }) {
  const dates = [
    m.status === "upcoming" && `Starts on ${formatDate(m.start_date, "plain")}`,
    m.end_date && `${m.status === "stopped" ? "Stopped" : "Last day"}: ${formatDate(m.end_date, "plain")}`,
  ].filter(Boolean);
  return (
    <>
      <p className="text-lg font-bold">
        {m.name}
        {m.dosage && <span className="font-normal"> · {m.dosage}</span>}
      </p>
      <p className="text-lg">{when(m)}</p>
      {m.instructions && <p className="text-lg text-muted">{m.instructions}</p>}
      {dates.length > 0 && <p className="text-lg text-muted">{dates.join(" · ")}</p>}
    </>
  );
}

export function MyMedicines() {
  const query = useMedications();
  const { create, update, remove } = useMedicationChanges();
  return (
    <div id="medicines">
      <Card title="My medicines" icon={Pill}>
        <RecordList
          noun="medicine"
          emptyText="No medicines added yet."
          query={query}
          create={create}
          update={update}
          remove={remove}
          fields={fields(toIso(new Date()))}
          blank={blank}
          toForm={toForm}
          toInput={toInput}
          itemName={(m) => m.name}
          removeWarning="It will leave your daily list. Past records are kept."
          renderItem={(m) => <MedicineDetails medicine={m} />}
        />
        <LazyDetails title="Medicines I no longer take">{() => <StoppedMedicines />}</LazyDetails>
      </Card>
    </div>
  );
}

function StoppedMedicines() {
  const stopped = useStoppedMedications();
  const { restart } = useMedicationChanges();
  return (
    <>
      <QueryView query={stopped}>
        {(medicines) =>
          medicines.length === 0 ? (
            <p className="text-lg text-muted">Nothing here.</p>
          ) : (
            <ul className="space-y-3">
              {medicines.map((m) => (
                <li key={m.id} className="rounded-xl border border-line p-4">
                  <MedicineDetails medicine={m} />
                  <Button
                    variant="quiet"
                    className="mt-1"
                    aria-label={`Start again: ${m.name}`}
                    busy={restart.isPending && restart.variables === m.id}
                    disabled={restart.isPending}
                    onClick={() => restart.mutate(m.id)}
                  >
                    <RotateCcw aria-hidden className="size-5" /> Start again
                  </Button>
                </li>
              ))}
            </ul>
          )
        }
      </QueryView>
      <SaveError error={restart.error} />
    </>
  );
}
