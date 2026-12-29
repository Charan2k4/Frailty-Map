"use client";

import { Card, PageHeader } from "@/components/ui/card";
import { QueryView } from "@/components/ui/feedback";
import { optionalText, RecordList } from "@/components/ui/record-list";
import { useCheckin, useRecordList } from "@/hooks/queries";
import { formatTime, relativeDay, type IsoDate } from "@/lib/dates";
import { scheduleService } from "@/services";
import type { Repeats, ScheduleItem, ScheduleKind } from "@/types/api";

const kinds: { value: ScheduleKind; label: string }[] = [
  { value: "appointment", label: "Appointment" },
  { value: "activity", label: "Activity" },
  { value: "exercise", label: "Exercise" },
  { value: "other", label: "Other" },
];

const repeats: { value: Repeats; label: string }[] = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Every day" },
  { value: "weekly", label: "Every week" },
];

export function SchedulePage() {
  const today = useCheckin("today"); // the server decides which day is "today"
  return (
    <>
      <PageHeader title="My schedule">Appointments and activities coming up.</PageHeader>
      <QueryView query={today}>{({ date }) => <ScheduleList today={date} />}</QueryView>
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

function ScheduleList({ today }: { today: IsoDate }) {
  return (
    <Card>
      <RecordList
        noun="item"
        emptyText="Nothing planned yet."
        {...useRecordList(scheduleService)}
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
