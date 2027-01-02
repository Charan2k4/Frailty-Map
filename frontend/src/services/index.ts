/** One function per API endpoint. Components use these through the hooks in src/hooks. */
import { api } from "@/lib/api-client";
import type {
  Answers,
  AnswerValue,
  CareDay,
  Caregivers,
  CareOverview,
  CarePeople,
  Checkin,
  CheckinDay,
  Checklist,
  DayStatus,
  DoseStatus,
  EmergencyContact,
  ExerciseLibrary,
  ExerciseLog,
  Frequency,
  HealthAlert,
  Home,
  Invitation,
  MedicalCondition,
  MedicalDetails,
  MedicalHistoryItem,
  MedicalTest,
  Medication,
  Notifications,
  Period,
  Plan,
  Profile,
  Questionnaire,
  ReminderTimes,
  ScheduleItem,
  Session,
  Sharing,
  TextSize,
  TimeSlot,
  Trends,
  Uuid,
} from "@/types/api";
import type { IsoDate } from "@/lib/dates";

/** Where the records are: a person's own, or somebody they look after. */
export type Whose = Uuid | null;
const careOf = (person: Uuid) => `/care/people/${person}`;

export const analyticsService = {
  home: () => api<Home>("GET", "/analytics/home"),
  trends: (period: Period, whose: Whose) =>
    api<Trends>("GET", `${whose ? careOf(whose) : "/analytics"}/trends?period=${period}`),
};

export const checkinService = {
  questionnaire: () => api<Questionnaire>("GET", "/questionnaire"),
  get: (day: IsoDate | "today") => api<Checkin>("GET", `/checkins/${day}`),
  list: (from: IsoDate, to: IsoDate, whose: Whose) =>
    api<CheckinDay[]>("GET", `${whose ? careOf(whose) : ""}/checkins?from=${from}&to=${to}`),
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
  reminder_times: ReminderTimes;
  frequency: Frequency;
  weekdays: number[];
  /** Only when adding: a medicine keeps the day it started. */
  start_date?: IsoDate;
  end_date: IsoDate | null;
}

export const medicationService = {
  list: () => api<Medication[]>("GET", "/medications"),
  create: (item: MedicationInput) => api<Medication>("POST", "/medications", item),
  update: (id: Uuid, item: MedicationInput) => api<Medication>("PATCH", `/medications/${id}`, item),
  remove: (id: Uuid) => api<void>("DELETE", `/medications/${id}`),
  stopped: () => api<Medication[]>("GET", "/medications?stopped=true"),
  restart: (id: Uuid) => api<Medication>("POST", `/medications/${id}/restart`),
  checklist: (day: IsoDate) => api<Checklist>("GET", `/medications/checklist?date=${day}`),
  record: (id: Uuid, day: IsoDate, slot: TimeSlot, status: DoseStatus | null) =>
    status === null
      ? api<Checklist>("DELETE", `/medications/${id}/doses/${day}/${slot}`)
      : api<Checklist>("PUT", `/medications/${id}/doses/${day}/${slot}`, { status }),
};

export const sessionService = {
  get: () => api<Session>("GET", "/auth/me"),
  saveTextSize: (text_size: TextSize) => api<{ text_size: TextSize }>("PUT", "/preferences", { text_size }),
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
export const scheduleService = (whose: Whose) =>
  listService<ScheduleItem, "id" | "next_date">(`${whose ? careOf(whose) : ""}/schedules`);
export const testService = (whose: Whose) =>
  listService<MedicalTest, "id" | "status">(`${whose ? careOf(whose) : ""}/medical-tests`);

export const planService = {
  get: (whose: Whose) => api<Plan>("GET", whose ? `${careOf(whose)}/plan` : "/schedules/plan"),
  mark: (id: Uuid, day: IsoDate, status: DayStatus | null) =>
    status === null
      ? api<Plan>("DELETE", `/schedules/${id}/days/${day}`)
      : api<Plan>("PUT", `/schedules/${id}/days/${day}`, { status }),
  completeTest: (id: Uuid, done: { completed_on: IsoDate; next_due_on: IsoDate | null }, whose: Whose) =>
    api<MedicalTest>("POST", `${testService(whose).path}/${id}/complete`, done),
};

export const alertService = {
  history: (whose: Whose) => api<HealthAlert[]>("GET", `${whose ? careOf(whose) : ""}/alerts?include_resolved=true`),
  review: (id: Uuid, review: { status: "acknowledged" | "resolved"; note: string | null }, whose: Whose) =>
    api<HealthAlert>("POST", `${whose ? careOf(whose) : ""}/alerts/${id}/review`, review),
};

export const notificationService = {
  /** Works out which reminders apply now, then returns the list. */
  sync: () => api<Notifications>("POST", "/notifications/sync"),
  read: (ids?: Uuid[]) => api<Notifications>("POST", "/notifications/read", ids ? { ids } : {}),
  done: (id: Uuid) => api<Notifications>("POST", `/notifications/${id}/done`),
};

/** The people who may see my records. */
export const caregiverService = {
  list: () => api<Caregivers>("GET", "/caregivers"),
  invite: () => api<Invitation>("POST", "/caregivers/invitations"),
  cancelInvitation: () => api<void>("DELETE", "/caregivers/invitations"),
  approve: (id: Uuid, sharing: Sharing) => api<Caregivers>("POST", `/caregivers/requests/${id}/approve`, sharing),
  reject: (id: Uuid) => api<Caregivers>("POST", `/caregivers/requests/${id}/reject`),
  share: (id: Uuid, sharing: Sharing) => api<Caregivers>("PUT", `/caregivers/${id}/sharing`, sharing),
  end: (id: Uuid) => api<void>("DELETE", `/caregivers/${id}`),
};

/** The people whose records I may see. */
export const careService = {
  people: () => api<CarePeople>("GET", "/care/people"),
  ask: (request: { code: string; relationship: string | null }) => api<CarePeople>("POST", "/care/requests", request),
  withdraw: (id: Uuid) => api<void>("DELETE", `/care/requests/${id}`),
  leave: (person: Uuid) => api<void>("DELETE", careOf(person)),
  overview: (person: Uuid) => api<CareOverview>("GET", `${careOf(person)}/overview`),
  day: (person: Uuid, day: IsoDate) => api<CareDay>("GET", `${careOf(person)}/days/${day}`),
  medicines: (person: Uuid) => api<Medication[]>("GET", `${careOf(person)}/medications`),
  medical: (person: Uuid) => api<MedicalDetails>("GET", `${careOf(person)}/medical`),
};
