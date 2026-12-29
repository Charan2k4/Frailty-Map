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
  rank: number | null;
}

export interface Question {
  key: string;
  section_key: string;
  question_text: string;
  short_title: string;
  help_text: string | null;
  input_type: "single_choice" | "number";
  options: AnswerOption[];
  min_value: number | null;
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

export interface Medication {
  id: Uuid;
  name: string;
  dosage: string | null;
  instructions: string | null;
  times: TimeSlot[];
  start_date: IsoDate;
  end_date: IsoDate | null;
}

export type DoseStatus = "taken" | "skipped";

export interface Dose {
  medication_id: Uuid;
  name: string;
  dosage: string | null;
  instructions: string | null;
  time_slot: TimeSlot;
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
export type ScheduleKind = "appointment" | "exercise" | "activity" | "other";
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

export interface NoticedChange {
  key: string;
  section_key: string;
  short_title: string;
  usual: string;
  recent: string;
  different_days: number;
  recorded_days: number;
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
  noticed: { changes: NoticedChange[]; checked: number; rule: string };
}

export interface WeekDay {
  date: IsoDate;
  status: CheckinStatus;
  is_today: boolean;
  is_future: boolean;
  before_joining: boolean;
  editable: boolean;
}

export interface Home {
  today: IsoDate;
  full_name: string;
  timezone: string;
  checkin_status: CheckinStatus;
  checkin_progress: CheckinProgress;
  week: { days: WeekDay[]; completed: number; days_so_far: number };
  medication: Checklist;
  exercises: { exercise_id: Uuid; name: string; completed: boolean; repetitions: number | null }[];
  schedule_today: Occurrence[];
  upcoming_appointments: Occurrence[];
  glance: QuestionTrend[];
  glance_days: Bucket[];
}
