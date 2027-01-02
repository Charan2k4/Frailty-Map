import { Activity, CalendarDays, Dumbbell, HeartPulse, Stethoscope, type LucideIcon } from "lucide-react";
import type { ScheduleKind } from "@/types/api";

export const kinds: { value: ScheduleKind; label: string; icon: LucideIcon }[] = [
  { value: "appointment", label: "Doctor or other appointment", icon: Stethoscope },
  { value: "physiotherapy", label: "Physiotherapy", icon: HeartPulse },
  { value: "exercise", label: "Mobility exercise", icon: Dumbbell },
  { value: "activity", label: "Daily activity", icon: Activity },
  { value: "other", label: "Other", icon: CalendarDays },
];

export const kindIcon = (kind: ScheduleKind) => kinds.find((k) => k.value === kind)?.icon ?? CalendarDays;
