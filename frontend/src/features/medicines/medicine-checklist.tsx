"use client";

import { Moon, Sun, Sunrise, Sunset, type LucideIcon } from "lucide-react";
import { SaveError } from "@/components/ui/feedback";
import { MarkRow } from "@/components/ui/toggle-button";
import { useRecordDose } from "@/hooks/queries";
import { usePerson } from "@/hooks/use-person";
import { formatTime } from "@/lib/dates";
import type { Checklist, TimeSlot } from "@/types/api";

export const timeSlots: { value: TimeSlot; label: string; icon: LucideIcon }[] = [
  { value: "morning", label: "Morning", icon: Sunrise },
  { value: "afternoon", label: "Afternoon", icon: Sun },
  { value: "evening", label: "Evening", icon: Sunset },
  { value: "night", label: "Night", icon: Moon },
];

/** Medicines due on one day, grouped by time, with a large tick button for each. Caregivers can only look. */
export function MedicineChecklist({ checklist }: { checklist: Checklist }) {
  const person = usePerson();
  const record = useRecordDose(checklist.date);
  const saving = record.isPending ? record.variables : null;

  return (
    <div className="space-y-4">
      {timeSlots.map(({ value: slot, label, icon: Icon }) => {
        const doses = checklist.doses.filter((d) => d.time_slot === slot);
        if (doses.length === 0) return null;
        return (
          <section key={slot} aria-label={label}>
            <h3 className="mb-2 flex items-center gap-2 text-lg font-semibold text-muted">
              <Icon aria-hidden className="size-6" /> {label}
            </h3>
            <ul className="space-y-2">
              {doses.map((dose) => (
                <MarkRow
                  key={dose.medication_id}
                  name={`${dose.name}, ${slot}`}
                  mark={dose.status === "taken" ? "yes" : dose.status}
                  words={{ todo: "I took it", done: "Taken" }}
                  editable={checklist.editable && !person}
                  busy={record.isPending}
                  saving={saving?.id === dose.medication_id && saving.slot === slot}
                  onMark={(mark) => record.mutate({ id: dose.medication_id, slot, status: mark === "yes" ? "taken" : mark })}
                >
                  <p className="text-lg font-bold">{dose.name}</p>
                  <p className="text-muted">
                    {[dose.reminder_time && formatTime(dose.reminder_time), dose.dosage, dose.instructions].filter(Boolean).join(" · ")}
                  </p>
                </MarkRow>
              ))}
            </ul>
          </section>
        );
      })}
      <SaveError error={record.error} />
    </div>
  );
}
