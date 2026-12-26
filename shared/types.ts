import type { Theme } from "./theme";
export type { Theme } from "./theme";

export type Id = string;
export type CurrencyCode = "RUB" | "USD" | "EUR" | "GBP" | "KZT" | "BYN";
export type StudentColor = "blue" | "emerald" | "amber" | "violet" | "rose" | "teal" | "slate";
export type TransactionKind = "topup" | "adjustment" | "lesson_charge" | "lesson_refund";
export type RecurrenceKind = "none" | "daily" | "weekly" | "biweekly" | "monthly";
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type LessonStatus = "scheduled" | "completed" | "cancelled";
export type EditScope = "single" | "following" | "all";
export type CalendarViewMode = "day" | "week" | "month";
export type LessonViewerRole = "teacher" | "student";

export interface UserPublic {
  id: Id;
  email: string;
  name: string;
  avatarUrl: string | null;
  theme: Theme;
  currency: CurrencyCode;
  timezone: string;
  defaultRateCents: number;
  createdAt: number;
}

export interface Student {
  id: Id;
  teacherId: Id;
  studentUserId: Id | null;
  name: string;
  contact: string;
  notes: string;
  color: StudentColor;
  defaultRateCents: number;
  balanceCents: number;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface TeacherRelation {
  studentRecordId: Id;
  teacherId: Id;
  teacherName: string;
  teacherEmail: string;
  teacherAvatarUrl: string | null;
  currency: CurrencyCode;
  color: StudentColor;
  defaultRateCents: number;
  balanceCents: number;
  archivedAt: number | null;
  createdAt: number;
}

export interface InvitePreview {
  teacherId: Id;
  teacherName: string;
  teacherAvatarUrl: string | null;
  studentName: string | null;
  expiresAt: number | null;
}

export interface ReferralInvite {
  id: Id;
  url: string;
  uses: number;
  createdAt: number;
}

export interface BalanceTransaction {
  id: Id;
  studentId: Id;
  teacherId: Id;
  kind: TransactionKind;
  amountCents: number;
  balanceAfterCents: number;
  note: string;
  seriesId: Id | null;
  occurrenceDate: string | null;
  createdAt: number;
}

export interface LessonSeries {
  id: Id;
  teacherId: Id;
  studentId: Id;
  title: string;
  startAt: number;
  durationMin: number;
  priceCents: number;
  timezone: string;
  recurrenceKind: RecurrenceKind;
  recurrenceWeekdays: Weekday[];
  recurrenceUntil: number | null;
  recurrenceCount: number | null;
  notes: string;
  createdAt: number;
  updatedAt: number;
}

export interface LessonOccurrenceOverride {
  id: Id;
  seriesId: Id;
  teacherId: Id;
  originalDate: string;
  status: LessonStatus;
  overrideStartAt: number | null;
  overrideDurationMin: number | null;
  overridePriceCents: number | null;
  overrideTitle: string | null;
  overrideNotes: string | null;
  chargedCents: number;
  chargedAt: number | null;
  updatedAt: number;
}

export interface CalendarLesson {
  seriesId: Id;
  originalDate: string;
  originalStartAt: number;
  startAt: number;
  endAt: number;
  durationMin: number;
  priceCents: number;
  currency: CurrencyCode;
  viewerRole: LessonViewerRole;
  teacherId: Id;
  teacherName: string;
  studentId: Id;
  studentName: string;
  studentColor: StudentColor;
  studentBalanceCents: number;
  title: string;
  notes: string;
  timezone: string;
  recurrenceKind: RecurrenceKind;
  recurrenceWeekdays: Weekday[];
  recurrenceUntil: number | null;
  isRecurring: boolean;
  isRescheduled: boolean;
  isOverridden: boolean;
  status: LessonStatus;
  chargedCents: number;
  chargedAt: number | null;
}

export interface ScheduleSummary {
  totalLessons: number;
  completedLessons: number;
  scheduledLessons: number;
  cancelledLessons: number;
  earnedCents: number;
  expectedCents: number;
}

export type ApiErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "validation_error"
  | "conflict"
  | "invite_invalid"
  | "invite_expired"
  | "invite_revoked"
  | "invite_exhausted"
  | "already_member"
  | "unsupported_media_type"
  | "internal_error";

export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
  };
}
