/** One function per API endpoint. Components use these through the hooks in src/hooks. */
import { api } from "@/lib/api-client";
import type { IsoDate } from "@/lib/dates";
import type {
  Answers,
  AnswerValue,
  Checkin,
  CheckinDay,
  Checklist,
  DoseStatus,
  EmergencyContact,
  ExerciseLibrary,
  ExerciseLog,
  Home,
  MedicalCondition,
  MedicalHistoryItem,
  Medication,
  Period,
  Profile,
  Questionnaire,
  ScheduleItem,
  TimeSlot,
  Trends,
  Uuid,
} from "@/types/api";

export const analyticsService = {
  home: () => api<Home>("GET", "/analytics/home"),
  trends: (period: Period) => api<Trends>("GET", `/analytics/trends?period=${period}`),
};

export const checkinService = {
  questionnaire: () => api<Questionnaire>("GET", "/questionnaire"),
  get: (day: IsoDate | "today") => api<Checkin>("GET", `/checkins/${day}`),
  list: (from: IsoDate, to: IsoDate) => api<CheckinDay[]>("GET", `/checkins?from=${from}&to=${to}`),
  save: (day: IsoDate, answers: Record<string, AnswerValue | null>) =>
    api<Checkin>("PATCH", `/checkins/${day}`, { answers }),
  submit: (day: IsoDate, answers: Answers) => api<Checkin>("POST", `/checkins/${day}/submit`, { answers }),
};

export const exerciseService = {
  library: () => api<ExerciseLibrary>("GET", "/exercises"),
  logs: (from: IsoDate, to: IsoDate) => api<ExerciseLog[]>("GET", `/exercises/logs?from=${from}&to=${to}`),
  save: (id: Uuid, day: IsoDate, log: { completed: boolean; repetitions: number | null }) =>
    api<ExerciseLog>("PUT", `/exercises/${id}/logs/${day}`, log),
  remove: (id: Uuid, day: IsoDate) => api<void>("DELETE", `/exercises/${id}/logs/${day}`),
};

export interface MedicationInput {
  name: string;
  dosage: string | null;
  instructions: string | null;
  times: TimeSlot[];
}

export const medicationService = {
  list: () => api<Medication[]>("GET", "/medications"),
  create: (item: MedicationInput) => api<Medication>("POST", "/medications", item),
  update: (id: Uuid, item: MedicationInput) => api<Medication>("PATCH", `/medications/${id}`, item),
  remove: (id: Uuid) => api<void>("DELETE", `/medications/${id}`),
  checklist: (day: IsoDate) => api<Checklist>("GET", `/medications/checklist?date=${day}`),
  record: (id: Uuid, day: IsoDate, slot: TimeSlot, status: DoseStatus | null) =>
    status === null
      ? api<Checklist>("DELETE", `/medications/${id}/doses/${day}/${slot}`)
      : api<Checklist>("PUT", `/medications/${id}/doses/${day}/${slot}`, { status }),
};

export const profileService = {
  get: () => api<Profile>("GET", "/profile"),
  update: (changes: Partial<Omit<Profile, "id" | "email" | "role" | "age">>) =>
    api<Profile>("PATCH", "/profile", changes),
};

/** The four calls shared by every simple list (contacts, conditions, history, schedule). */
export interface ListService<Item, Input> {
  path: string;
  list: () => Promise<Item[]>;
  create: (item: Input) => Promise<Item>;
  update: (id: Uuid, item: Input) => Promise<Item>;
  remove: (id: Uuid) => Promise<void>;
}

function listService<Item, Omitted extends keyof Item>(path: string): ListService<Item, Omit<Item, Omitted>> {
  return {
    path,
    list: () => api<Item[]>("GET", path),
    create: (item) => api<Item>("POST", path, item),
    update: (id, item) => api<Item>("PUT", `${path}/${id}`, item),
    remove: (id) => api<void>("DELETE", `${path}/${id}`),
  };
}

export const contactService = listService<EmergencyContact, "id">("/profile/emergency-contacts");
export const conditionService = listService<MedicalCondition, "id">("/medical/conditions");
export const historyService = listService<MedicalHistoryItem, "id">("/medical/history");
export const scheduleService = listService<ScheduleItem, "id" | "next_date">("/schedules");
