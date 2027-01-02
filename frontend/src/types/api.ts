/** Shapes returned by the FastAPI backend. Keep in step with backend/app/schemas. */
import type { IsoDate } from "@/lib/dates";

export type Uuid = string;
export type AnswerValue = string | number;
export type Answers = Record<string, AnswerValue>;
export type ReviewStatus = "agreed" | "needs_review" | "approved";

// Profile ---------------------------------------------------------------------
export type Gender = "female" | "male" | "other" | "prefer_not_to_say";

export interface Profile {
  id: Uuid;
  email: string | null;
  role: "elderly" | "caregiver";
  full_name: string;
  date_of_birth: IsoDate | null;
  age: number | null;
  gender: Gender | null;
  phone: string | null;
  timezone: string;
}

export type TextSize = "small" | "medium" | "large";

/** Who is signed in. */
export interface Session {
  profile: Profile;
  /** null until the person has chosen a size. */
  text_size: TextSize | null;
  /** How many people have given this account access to their records. */
  cares_for: number;
}

export interface EmergencyContact {
  id: Uuid;
  name: string;
  relationship: string | null;
  phone: string;
}

export interface MedicalCondition {
  id: Uuid;
  name: string;
  diagnosed_year: number | null;
  notes: string | null;
}

export type HistoryType = "surgery" | "hospital_stay" | "fall" | "injury" | "allergy" | "other";

export interface MedicalHistoryItem {
  id: Uuid;
  event_type: HistoryType;
  title: string;
  event_date: IsoDate | null;
  notes: string | null;
}

// Questionnaire and check-ins --------------------------------------------------
export interface AnswerOption {
  value: string;
  label: string;
  short_label: string | null;
  hint: string | null;
  rank: number | null;
}

export interface Question {
  key: string;
  section_key: string;
  question_text: string;
  short_title: string;
  help_text: string | null;
  input_type: "single_choice" | "number" | "text";
  options: AnswerOption[];
  min_value: number | null;
  /** For a text question, the most characters allowed. */
  max_value: number | null;
  unit: string | null;
  is_required: boolean;
  show_when: { question: string; in: string[] | null; min: number | null } | null;
  show_in_trends: boolean;
  review_status: ReviewStatus;
}

export interface Section {
  key: string;
  title: string;
  description: string | null;
  questions: Question[];
}

export interface Questionnaire {
  sections: Section[];
}

export type CheckinStatus = "not_started" | "in_progress" | "completed";

export interface RecordedAnswer {
  section_key: string;
  question_key: string;
  question_text: string;
  answer_value: string;
  answer_label: string;
  numeric_value: number | null;
  answered_at: string;
}

export interface CheckinProgress {
  answered: number;
  total: number;
  required_answered: number;
  required_total: number;
  missing_required: string[];
}

export interface Checkin {
  date: IsoDate;
  status: CheckinStatus;
  editable: boolean;
  submitted_at: string | null;
  updated_at: string | null;
  answers: Answers;
  responses: RecordedAnswer[];
  progress: CheckinProgress;
}

export interface CheckinDay {
  date: IsoDate;
  status: CheckinStatus;
}

// Medicines ---------------------------------------------------------------------
export type TimeSlot = "morning" | "afternoon" | "evening" | "night";

export type Frequency = "daily" | "alternate_days" | "weekdays";
export type ReminderTimes = Partial<Record<TimeSlot, string>>;

export interface Medication {
  id: Uuid;
  name: string;
  dosage: string | null;
  instructions: string | null;
  times: TimeSlot[];
  reminder_times: ReminderTimes;
  frequency: Frequency;
  /** 1 = Monday ... 7 = Sunday */
  weekdays: number[];
  start_date: IsoDate;
  end_date: IsoDate | null;
  status: "active" | "upcoming" | "stopped";
}

export type DoseStatus = "taken" | "skipped";

export interface Dose {
  medication_id: Uuid;
  name: string;
  dosage: string | null;
  instructions: string | null;
  time_slot: TimeSlot;
  reminder_time: string | null;
  status: DoseStatus | null;
}

export interface Checklist {
  date: IsoDate;
  editable: boolean;
  doses: Dose[];
  taken: number;
  total: number;
}

// Exercises -----------------------------------------------------------------------
export interface ExerciseLog {
  exercise_id: Uuid;
  log_date: IsoDate;
  completed: boolean;
  repetitions: number | null;
}

export interface Exercise {
  id: Uuid;
  slug: string;
  name: string;
  description: string;
  instructions: string[];
  safety_note: string | null;
  media_type: "illustration" | "image" | "video";
  media_url: string | null;
  recommended_frequency: string | null;
  review_status: "needs_review" | "approved";
  today: ExerciseLog | null;
  days_done_this_week: number;
}

export interface ExerciseLibrary {
  today: IsoDate;
  week_start: IsoDate;
  exercises: Exercise[];
}

// Schedule --------------------------------------------------------------------------
export type ScheduleKind = "appointment" | "physiotherapy" | "exercise" | "activity" | "other";
export type Repeats = "none" | "daily" | "weekly";

export interface ScheduleItem {
  id: Uuid;
  kind: ScheduleKind;
  title: string;
  schedule_date: IsoDate;
  start_time: string | null;
  location: string | null;
  notes: string | null;
  repeats: Repeats;
  repeat_until: IsoDate | null;
  next_date: IsoDate | null;
}

export interface Occurrence {
  schedule_id: Uuid;
  date: IsoDate;
  start_time: string | null;
  kind: ScheduleKind;
  title: string;
  location: string | null;
  notes: string | null;
  /** null = nothing recorded */
  status: DayStatus | null;
}

export type DayStatus = "done" | "skipped";

export interface MedicalTest {
  id: Uuid;
  name: string;
  last_completed_on: IsoDate | null;
  next_due_on: IsoDate | null;
  instructions: string | null;
  status: "overdue" | "due_soon" | "upcoming" | "completed" | "no_date";
}

export interface Plan {
  date: IsoDate;
  today: Occurrence[];
  upcoming: Occurrence[];
  missed: Occurrence[];
  medicines: Checklist | null;
  tests: MedicalTest[];
}

// Needs attention -----------------------------------------------------------------------
export interface HealthAlert {
  id: Uuid;
  rule_key: string;
  question_key: string;
  section_key: string;
  title: string;
  message: string;
  /** Worded for a caregiver. */
  suggestion: string;
  /** The same, worded for the person themselves. */
  own_suggestion: string;
  reason: "change" | "level";
  usual_text: string | null;
  recent_text: string;
  matching_days: number;
  recorded_days: number;
  observed_from: IsoDate;
  observed_to: IsoDate;
  status: "open" | "acknowledged" | "resolved";
  created_at: string;
  acknowledged_at: string | null;
  resolved_at: string | null;
  resolution: "reviewed" | "back_to_usual" | null;
  reviewed_by_name: string | null;
  note: string | null;
}

export interface IndicatorCheck {
  key: string;
  question_key: string;
  section_key: string;
  title: string;
  status: "insufficient" | "steady" | "attention" | "reviewed";
  recorded_days: number;
  needed_days: number;
  recent_days: number;
  usual_recorded_days: number | null;
  usual_needed_days: number | null;
  usual_days: number | null;
}

export interface Attention {
  alerts: HealthAlert[];
  checks: IndicatorCheck[];
  pending_validation: boolean;
}

// Notifications ---------------------------------------------------------------------------
export interface Notification {
  id: Uuid;
  kind: "medicine" | "schedule" | "medical_test" | "checkin" | "health_alert" | "access";
  title: string;
  body: string | null;
  link: string | null;
  status: "active" | "done" | "expired" | "info";
  subject_user_id: Uuid | null;
  due_on: IsoDate | null;
  created_at: string;
  read_at: string | null;
  completed_at: string | null;
  can_complete: boolean;
}

export interface Notifications {
  unread: number;
  items: Notification[];
}

// Analytics ----------------------------------------------------------------------------
export type Period = "week" | "month" | "six_months" | "year";
export type BucketSize = "day" | "week" | "month";

export interface Bucket {
  start: IsoDate;
  end: IsoDate;
}

export interface BucketValue {
  recorded_days: number;
  label: string | null;
  rank: number | null;
  counts: Record<string, number> | null;
  average: number | null;
}

export interface QuestionSummary {
  recorded_days: number;
  most_common: { label: string; days: number }[];
  average: number | null;
  lowest: number | null;
  highest: number | null;
}

export interface QuestionTrend {
  key: string;
  section_key: string;
  short_title: string;
  question_text: string;
  input_type: "single_choice" | "number";
  unit: string | null;
  min_value: number | null;
  max_value: number | null;
  options: AnswerOption[];
  /** One entry per bucket. null = nothing recorded, which is not the same as zero. */
  values: (BucketValue | null)[];
  summary: QuestionSummary;
  previous: QuestionSummary;
  comparison: string | null;
}

export interface CompletionTrend {
  completed: number;
  partial: number;
  counted_days: number;
  previous_completed: number;
  previous_counted_days: number;
  values: { completed: number; partial: number; counted_days: number }[];
}

export interface ExerciseTrend {
  exercise_id: Uuid;
  name: string;
  days_done: number;
  total_repetitions: number | null;
  previous_days_done: number;
  previous_total_repetitions: number | null;
  values: ({ days_done: number; repetitions: number | null } | null)[];
}

export interface DoseCounts {
  taken: number;
  skipped: number;
  not_recorded: number;
  total: number;
}

export interface MedicationTrend {
  totals: DoseCounts;
  previous: DoseCounts;
  by_medicine: { name: string; taken: number; total: number }[];
  values: (DoseCounts | null)[];
}

export interface Trends {
  period: Period;
  bucket_size: BucketSize;
  today: IsoDate;
  start: IsoDate;
  end: IsoDate;
  previous_start: IsoDate;
  previous_end: IsoDate;
  minimum_records: number;
  buckets: Bucket[];
  completion: CompletionTrend;
  questions: QuestionTrend[];
  exercises: ExerciseTrend[];
  medication: MedicationTrend;
  attention: Attention;
}

export interface WeekDay {
  date: IsoDate;
  status: CheckinStatus;
  is_today: boolean;
  is_future: boolean;
  before_joining: boolean;
  editable: boolean;
}

export interface Week {
  days: WeekDay[];
  completed: number;
  days_so_far: number;
}

export interface HomeExercise {
  exercise_id: Uuid;
  name: string;
  completed: boolean;
  repetitions: number | null;
}

export interface Home {
  today: IsoDate;
  full_name: string;
  timezone: string;
  checkin_status: CheckinStatus;
  checkin_progress: CheckinProgress;
  week: Week;
  medication: Checklist;
  exercises: HomeExercise[];
  schedule_today: Occurrence[];
  upcoming_appointments: Occurrence[];
  /** Medical tests that are due soon or overdue. */
  tests: MedicalTest[];
  glance: QuestionTrend[];
  glance_days: Bucket[];
}

// Caregivers ------------------------------------------------------------------------------
export interface Sharing {
  share_checkins: boolean;
  share_medicines: boolean;
  share_schedule: boolean;
  share_medical: boolean;
  can_manage_schedule: boolean;
}

export interface AccessRequest {
  id: Uuid;
  caregiver_name: string;
  caregiver_email: string | null;
  relationship: string | null;
  created_at: string;
}

export interface Caregiver {
  id: Uuid;
  caregiver_name: string;
  caregiver_email: string | null;
  relationship: string | null;
  approved_at: string;
  sharing: Sharing;
}

export interface Caregivers {
  invitation: { expires_at: string } | null;
  requests: AccessRequest[];
  caregivers: Caregiver[];
}

export interface Invitation {
  code: string;
  expires_at: string;
}

/** Somebody this account may look after. */
export interface CarePerson {
  id: Uuid;
  full_name: string;
  relationship: string | null;
  phone: string | null;
  age: number | null;
  approved_at: string;
  sharing: Sharing;
  today: IsoDate;
  checkin_status: CheckinStatus | null;
  last_checkin: IsoDate | null;
  days_since_checkin: number | null;
  is_recent: boolean;
  attention_count: number;
}

export interface MyRequest {
  id: Uuid;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  created_at: string;
  decided_at: string | null;
}

export interface CarePeople {
  people: CarePerson[];
  requests: MyRequest[];
}

export interface Prompt {
  kind: "checkin" | "medicine" | "help" | "health" | "company" | "appointment" | "test";
  title: string;
  detail: string;
}

/** null means "not shared", which is different from an empty list. */
export interface CareOverview {
  person: CarePerson;
  prompts: Prompt[];
  message: RecordedAnswer | null;
  message_date: IsoDate | null;
  checkin_progress: CheckinProgress | null;
  week: Week | null;
  exercises: HomeExercise[] | null;
  medication: Checklist | null;
  schedule_today: Occurrence[] | null;
  upcoming_appointments: Occurrence[] | null;
  tests: MedicalTest[] | null;
  alerts: HealthAlert[] | null;
}

export interface CareDay {
  checkin: Checkin;
  exercises: (ExerciseLog & { name: string })[];
  medication: Checklist | null;
}

export interface MedicalDetails {
  conditions: MedicalCondition[];
  history: MedicalHistoryItem[];
  emergency_contacts: EmergencyContact[];
}
