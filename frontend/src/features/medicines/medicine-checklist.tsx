"use client";

import { Check, Moon, Sun, Sunrise, Sunset, X, type LucideIcon } from "lucide-react";
import { SaveError } from "@/components/ui/feedback";
import { useRecordDose } from "@/hooks/queries";
import { cx } from "@/lib/cx";
import type { Checklist, Dose, TimeSlot } from "@/types/api";

export const timeSlots: { value: TimeSlot; label: string; icon: LucideIcon }[] = [
  { value: "morning", label: "Morning", icon: Sunrise },
  { value: "afternoon", label: "Afternoon", icon: Sun },
  { value: "evening", label: "Evening", icon: Sunset },
  { value: "night", label: "Night", icon: Moon },
];

/** Medicines due on one day, grouped by time, with a large tick button for each. */
export function MedicineChecklist({ checklist }: { checklist: Checklist }) {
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
                <DoseRow
                  key={dose.medication_id}
                  dose={dose}
                  editable={checklist.editable}
                  busy={record.isPending}
                  saving={saving?.id === dose.medication_id && saving.slot === slot}
                  onRecord={(status) => record.mutate({ id: dose.medication_id, slot, status })}
                />
              ))}
            </ul>
          </section>
        );
      })}
      <SaveError error={record.error} />
    </div>
  );
}

function DoseRow({
  dose,
  editable,
  busy,
  saving,
  onRecord,
}: {
  dose: Dose;
  editable: boolean;
  busy: boolean;
  saving: boolean;
  onRecord: (status: Dose["status"]) => void;
}) {
  const taken = dose.status === "taken";
  const skipped = dose.status === "skipped";
  const details = [dose.dosage, dose.instructions].filter(Boolean).join(", ");
  const when = `${dose.name}, ${dose.time_slot}`;

  return (
    <li
      className={cx(
        "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border-2 p-3",
        taken ? "border-good bg-good-soft" : "border-line",
        saving && "opacity-60",
      )}
    >
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-lg font-bold">{dose.name}</p>
        {details && <p className="text-muted">{details}</p>}
      </div>
      {editable ? (
        <div className="grid w-full gap-2 sm:flex sm:w-auto">
          <ToggleButton pressed={taken} disabled={busy} label={`${when}: taken`} onClick={() => onRecord(taken ? null : "taken")}>
            <Check aria-hidden className="size-6" /> {taken ? "Taken" : "I took it"}
          </ToggleButton>
          <ToggleButton
            pressed={skipped}
            disabled={busy}
            label={`${when}: not taken`}
            onClick={() => onRecord(skipped ? null : "skipped")}
            muted
          >
            <X aria-hidden className="size-6" /> {skipped ? "Skipped" : "Skip"}
          </ToggleButton>
        </div>
      ) : (
        <p className="text-lg font-semibold">{taken ? "Taken" : skipped ? "Skipped" : "Not recorded"}</p>
      )}
    </li>
  );
}

function ToggleButton({
  pressed,
  muted,
  label,
  ...props
}: React.ComponentProps<"button"> & { pressed: boolean; muted?: boolean; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      className={cx(
        "flex min-h-14 items-center justify-center gap-2 whitespace-nowrap rounded-xl border-2 px-4 text-lg font-semibold disabled:cursor-wait",
        pressed && muted && "border-notice bg-notice text-white",
        pressed && !muted && "border-good bg-good text-white",
        !pressed && muted && "border-control text-muted hover:bg-page",
        !pressed && !muted && "border-good text-good hover:bg-good-soft",
      )}
      {...props}
    />
  );
}
