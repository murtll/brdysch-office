import type {
  CalendarLesson,
  EditScope,
  LessonSeries,
  LessonStatus,
  RecurrenceKind,
  ScheduleSummary,
  Weekday,
} from "@shared/types";
import { api } from "./client";

export async function fetchSchedule(
  from: number,
  to: number,
  filter?: string | { studentId?: string; teacherId?: string },
): Promise<{ lessons: CalendarLesson[]; summary: ScheduleSummary }> {
  const params = new URLSearchParams({ from: String(from), to: String(to) });
  if (typeof filter === "string" && filter) {
    params.set("studentId", filter);
  } else if (typeof filter === "object" && filter !== null) {
    if (filter.studentId) params.set("studentId", filter.studentId);
    if (filter.teacherId) params.set("teacherId", filter.teacherId);
  }
  return api.get<{ lessons: CalendarLesson[]; summary: ScheduleSummary }>(`/schedule?${params.toString()}`);
}

export async function createLesson(input: {
  studentId: string;
  title?: string;
  startAt: number;
  durationMin: number;
  priceCents: number;
  timezone: string;
  recurrenceKind?: RecurrenceKind;
  recurrenceWeekdays?: Weekday[];
  recurrenceUntil?: number | null;
  recurrenceCount?: number | null;
  notes?: string;
}): Promise<LessonSeries> {
  const res = await api.post<{ series: LessonSeries }>("/schedule/lessons", input);
  return res.series;
}

export async function updateLesson(
  seriesId: string,
  originalDate: string,
  input: {
    scope?: EditScope;
    title?: string;
    startAt?: number;
    durationMin?: number;
    priceCents?: number;
    timezone?: string;
    recurrenceKind?: RecurrenceKind;
    recurrenceWeekdays?: Weekday[];
    recurrenceUntil?: number | null;
    recurrenceCount?: number | null;
    notes?: string;
    status?: LessonStatus;
  },
): Promise<{ seriesId: string }> {
  return api.patch<{ seriesId: string }>(
    `/schedule/lessons/${encodeURIComponent(seriesId)}/${encodeURIComponent(originalDate)}`,
    input,
  );
}

export async function deleteLesson(
  seriesId: string,
  originalDate: string,
  scope: EditScope,
): Promise<void> {
  await api.del(
    `/schedule/lessons/${encodeURIComponent(seriesId)}/${encodeURIComponent(originalDate)}?scope=${encodeURIComponent(scope)}`,
  );
}
