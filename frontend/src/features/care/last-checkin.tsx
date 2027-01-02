import { CircleCheck, Clock } from "lucide-react";
import { relativeDay } from "@/lib/dates";
import type { CarePerson } from "@/types/api";

/** How up to date the records are, in words. */
export function LastCheckin({ person }: { person: CarePerson }) {
  if (!person.sharing.share_checkins) return <p className="text-lg text-muted">Check-ins are not shared with you.</p>;
  if (person.checkin_status === "completed") {
    return (
      <p className="flex items-center gap-2 text-lg font-semibold text-good">
        <CircleCheck aria-hidden className="size-6 shrink-0" /> Checked in today
      </p>
    );
  }
  const last = person.last_checkin;
  return (
    <p className="flex items-center gap-2 text-lg">
      <Clock aria-hidden className="size-6 shrink-0 text-muted" />
      {last ? `Last check-in: ${relativeDay(last, person.today)}` : "No finished check-in yet"}
    </p>
  );
}
