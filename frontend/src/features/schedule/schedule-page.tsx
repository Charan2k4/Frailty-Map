"use client";

import { CalendarClock, CalendarDays, CircleHelp, ListChecks, Pill } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/card";
import { Alert, QueryView } from "@/components/ui/feedback";
import { optionalText, RecordList } from "@/components/ui/record-list";
import { MedicineChecklist } from "@/features/medicines/medicine-checklist";
import { usePlan, useRecordList } from "@/hooks/queries";
import { firstName, usePerson } from "@/hooks/use-person";
import { formatTime, relativeDay, type IsoDate } from "@/lib/dates";
import { scheduleService } from "@/services";
import type { Plan, Repeats, ScheduleItem, ScheduleKind } from "@/types/api";
import { kinds } from "./kinds";
import { MedicalTests } from "./medical-tests";
import { OccurrenceList } from "./occurrence-list";

const repeats: { value: Repeats; label: string }[] = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
];

/** Everything planned, for the signed-in person or the person a caregiver is looking at. */
export function SchedulePage() {
  const person = usePerson();
  const plan = usePlan();
  const readOnly = person !== null && !person.sharing.can_manage_schedule;
  return (
    <>
      <PageHeader title={person ? "Schedule" : "My schedule"}>Medicines, exercises, appointments and medical tests.</PageHeader>
      {person && (
        <Alert className="mb-5">
          <p className="text-lg">
            {readOnly
              ? `You can look at this schedule. To let you add to it, ${firstName(person.full_name)} can change what is shared with you.`
              : `${firstName(person.full_name)} is told about every change you make here.`}
          </p>
        </Alert>
      )}
      <QueryView query={plan} loadingLabel="Loading the schedule…">
        {(data) => (
          <div className="space-y-5">
            <Today plan={data} />
            {data.missed.length > 0 && (
              <Card title="Not marked in the last 7 days" icon={CircleHelp}>
                <OccurrenceList items={data.missed} today={data.date} showDay />
              </Card>
            )}
            <Card title="Coming up" icon={CalendarClock}>
              {data.upcoming.length > 0 ? (
                <OccurrenceList items={data.upcoming} today={data.date} showDay />
              ) : (
                <p className="text-lg text-muted">Nothing planned after today.</p>
              )}
            </Card>
            <MedicalTests today={data.date} readOnly={readOnly} />
            <ScheduleList today={data.date} readOnly={readOnly} />
          </div>
        )}
      </QueryView>
    </>
  );
}

function Today({ plan }: { plan: Plan }) {
  const { today, medicines, date } = plan;
  return (
    <>
      {medicines && medicines.total > 0 && (
        <Card
          title="Medicines today"
          icon={Pill}
          aside={
            <span className="text-lg font-semibold">
              {medicines.taken} of {medicines.total} taken
            </span>
          }
        >
          <MedicineChecklist checklist={medicines} />
        </Card>
      )}
      <Card title="Today" icon={CalendarDays}>
        {today.length > 0 ? (
          <OccurrenceList items={today} today={date} />
        ) : (
          <p className="text-lg text-muted">Nothing else planned for today.</p>
        )}
      </Card>
    </>
  );
}

function when(item: ScheduleItem, today: IsoDate): string {
  return [
    item.next_date && relativeDay(item.next_date, today),
    item.start_time && formatTime(item.start_time),
    item.location,
    item.repeats === "daily" && "every day",
    item.repeats === "weekly" && "every week",
  ]
    .filter(Boolean)
    .join(" · ");
}

function ScheduleList({ today, readOnly }: { today: IsoDate; readOnly: boolean }) {
  const person = usePerson();
  return (
    <Card title="Everything on the schedule" icon={ListChecks}>
      <RecordList
        noun="item"
        emptyText="Nothing planned yet."
        readOnly={readOnly}
        {...useRecordList(scheduleService(person?.id ?? null))}
        fields={[
          { name: "kind", label: "What kind?", type: "select", options: kinds },
          { name: "title", label: "What is it?", hint: "For example: visit to the doctor", required: true, maxLength: 160 },
          { name: "schedule_date", label: "Date", type: "date", required: true },
          { name: "start_time", label: "Time", type: "time" },
          { name: "location", label: "Where?", maxLength: 160 },
          { name: "repeats", label: "Does it repeat?", type: "select", options: repeats },
          { name: "repeat_until", label: "Last date", type: "date", visible: (v) => v.repeats !== "none" },
          { name: "notes", label: "Notes", maxLength: 500 },
        ]}
        blank={{ kind: "appointment", title: "", schedule_date: today, start_time: "", location: "", repeats: "none", repeat_until: "", notes: "" }}
        toForm={(s) => ({
          kind: s.kind,
          title: s.title,
          schedule_date: s.schedule_date,
          start_time: s.start_time?.slice(0, 5) ?? "",
          location: s.location ?? "",
          repeats: s.repeats,
          repeat_until: s.repeat_until ?? "",
          notes: s.notes ?? "",
        })}
        toInput={(v) => ({
          kind: v.kind as ScheduleKind,
          title: (v.title as string).trim(),
          schedule_date: v.schedule_date as string,
          start_time: optionalText(v, "start_time"),
          location: optionalText(v, "location"),
          repeats: v.repeats as Repeats,
          repeat_until: v.repeats === "none" ? null : optionalText(v, "repeat_until"),
          notes: optionalText(v, "notes"),
        })}
        itemName={(s) => s.title}
        removeWarning="This cannot be undone."
        renderItem={(s) => (
          <>
            <p className="text-lg font-bold">{s.title}</p>
            <p className="text-lg">{when(s, today)}</p>
            {s.notes && <p className="text-lg text-muted">{s.notes}</p>}
          </>
        )}
      />
    </Card>
  );
}
