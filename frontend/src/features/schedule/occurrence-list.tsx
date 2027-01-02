"use client";

import { createElement } from "react";
import { SaveError } from "@/components/ui/feedback";
import { MarkRow } from "@/components/ui/toggle-button";
import { useMarkItem } from "@/hooks/queries";
import { usePerson } from "@/hooks/use-person";
import { formatTime, relativeDay, type IsoDate } from "@/lib/dates";
import type { Occurrence } from "@/types/api";
import { kindIcon } from "./kinds";

/** Planned items. Those up to today have buttons to mark them; caregivers can only look. */
export function OccurrenceList({ items, today, showDay }: { items: Occurrence[]; today: IsoDate; showDay?: boolean }) {
  const person = usePerson();
  const mark = useMarkItem();
  const saving = mark.isPending ? mark.variables : null;

  return (
    <>
      <ul className="space-y-2">
        {items.map((o) => {
          const day = relativeDay(o.date, today);
          const about = (
            <div className="flex gap-3">
              {createElement(kindIcon(o.kind), { "aria-hidden": true, className: "mt-0.5 size-6 shrink-0 text-primary" })}
              <div className="min-w-0">
                <p className="text-lg font-bold">{o.title}</p>
                <p className="text-lg text-muted">
                  {[showDay && day, o.start_time ? formatTime(o.start_time) : !showDay && "Any time", o.location].filter(Boolean).join(" · ")}
                </p>
                {o.notes && <p className="text-muted">{o.notes}</p>}
              </div>
            </div>
          );
          const key = `${o.schedule_id} ${o.date}`;
          if (o.date > today) {
            return (
              <li key={key} className="rounded-xl border-2 border-line p-3">
                {about}
              </li>
            );
          }
          return (
            <MarkRow
              key={key}
              name={`${o.title}, ${day}`}
              mark={o.status === "done" ? "yes" : o.status}
              words={{ todo: "Done?", done: "Done" }}
              editable={!person}
              busy={mark.isPending}
              saving={saving?.id === o.schedule_id && saving.day === o.date}
              onMark={(m) => mark.mutate({ id: o.schedule_id, day: o.date, status: m === "yes" ? "done" : m })}
            >
              {about}
            </MarkRow>
          );
        })}
      </ul>
      <SaveError error={mark.error} />
    </>
  );
}
