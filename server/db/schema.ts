import type {
  CurrencyCode,
  LessonStatus,
  RecurrenceKind,
  StudentColor,
  TransactionKind,
  Weekday,
} from "../../shared/types";

export interface TeacherSettingsTable {
  user_id: string;
  currency: CurrencyCode;
  timezone: string;
  timezone_set: boolean;
  default_rate_cents: number | string;
  updated_at: number | string;
}

export interface StudentsTable {
  id: string;
  teacher_id: string;
  student_user_id: string | null;
  name: string;
  contact: string;
  notes: string;
  color: StudentColor;
  default_rate_cents: number | string;
  balance_cents: number | string;
  archived_at: number | string | null;
  created_at: number | string;
  updated_at: number | string;
}

export interface LessonSeriesTable {
  id: string;
  teacher_id: string;
  student_id: string;
  title: string;
  start_at: number | string;
  duration_min: number | string;
  price_cents: number | string;
  timezone: string;
  recurrence_kind: RecurrenceKind;
  recurrence_weekdays: Weekday[] | string;
  recurrence_until: number | string | null;
  recurrence_count: number | string | null;
  notes: string;
  created_at: number | string;
  updated_at: number | string;
}

export interface LessonOccurrencesTable {
  id: string;
  series_id: string;
  teacher_id: string;
  original_date: string;
  status: LessonStatus;
  override_start_at: number | string | null;
  override_duration_min: number | string | null;
  override_price_cents: number | string | null;
  override_title: string | null;
  override_notes: string | null;
  charged_cents: number | string;
  charged_at: number | string | null;
  updated_at: number | string;
}

export interface BalanceTransactionsTable {
  id: string;
  student_id: string;
  teacher_id: string;
  kind: TransactionKind;
  amount_cents: number | string;
  balance_after_cents: number | string;
  note: string;
  series_id: string | null;
  occurrence_date: string | null;
  created_at: number | string;
}

export interface TeacherInvitesTable {
  id: string;
  teacher_id: string;
  student_id: string | null;
  token_hash: string;
  display_token: string | null;
  expires_at: number | string | null;
  max_uses: number | string | null;
  uses: number | string;
  revoked: boolean | number;
  created_at: number | string;
}

export interface Database {
  teacher_settings: TeacherSettingsTable;
  students: StudentsTable;
  lesson_series: LessonSeriesTable;
  lesson_occurrences: LessonOccurrencesTable;
  balance_transactions: BalanceTransactionsTable;
  teacher_invites: TeacherInvitesTable;
}
