import type { Sharing } from "@/types/api";

export const sharingOptions: { value: keyof Sharing; label: string }[] = [
  { value: "share_checkins", label: "My check-ins, exercises and health trends" },
  { value: "share_medicines", label: "My medicines, and if I took them" },
  { value: "share_schedule", label: "My schedule, appointments and medical tests" },
  { value: "can_manage_schedule", label: "Let them add to and change my schedule" },
  { value: "share_medical", label: "My medical conditions, history and emergency contacts" },
];

export const suggestedSharing: (keyof Sharing)[] = ["share_checkins", "share_medicines", "share_schedule"];

export const toList = (sharing: Sharing) => sharingOptions.map((o) => o.value).filter((key) => sharing[key]);

/** Changing the schedule only makes sense for somebody who can see it. */
export function toSharing(chosen: string[]): Sharing {
  const has = (key: keyof Sharing) => chosen.includes(key);
  return {
    share_checkins: has("share_checkins"),
    share_medicines: has("share_medicines"),
    share_schedule: has("share_schedule"),
    share_medical: has("share_medical"),
    can_manage_schedule: has("can_manage_schedule") && has("share_schedule"),
  };
}
