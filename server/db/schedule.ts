import type {
  LessonOccurrenceOverride,
  LessonSeries,
  LessonStatus,
  RecurrenceKind,
  Weekday,
} from "../../shared/types";
import { db, type Db } from "./index";

export interface LessonSeriesRow {
  id: string;
  teacher_id: string;
  student_id: string;
  title: string;
  start_at: string | number;
  duration_min: string | number;
  price_cents: string | number;
  timezone: string;
  recurrence_kind: RecurrenceKind;
  recurrence_weekdays: Weekday[] | string;
  recurrence_until: string | number | null;
  recurrence_count: string | number | null;
  notes: string;
  created_at: string | number;
  updated_at: string | number;
}

export interface LessonOccurrenceRow {
  id: string;
  series_id: string;
  teacher_id: string;
  original_date: string;
  status: LessonStatus;
  override_start_at: string | number | null;
  override_duration_min: string | number | null;
  override_price_cents: string | number | null;
  override_title: string | null;
  override_notes: string | null;
  charged_cents: string | number;
  charged_at: string | number | null;
  updated_at: string | number;
}

function parseWeekdays(raw: Weekday[] | string): Weekday[] {
  const arr = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  if (!Array.isArray(arr)) return [];
  return arr.filter((n): n is Weekday => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 6);
}

export function rowToSeries(row: LessonSeriesRow): LessonSeries {
  return {
    id: row.id,
    teacherId: row.teacher_id,
    studentId: row.student_id,
    title: row.title,
    startAt: Number(row.start_at),
    durationMin: Number(row.duration_min),
    priceCents: Number(row.price_cents),
    timezone: row.timezone,
    recurrenceKind: row.recurrence_kind,
    recurrenceWeekdays: parseWeekdays(row.recurrence_weekdays),
    recurrenceUntil: row.recurrence_until === null ? null : Number(row.recurrence_until),
    recurrenceCount: row.recurrence_count === null ? null : Number(row.recurrence_count),
    notes: row.notes,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

export function rowToOccurrence(row: LessonOccurrenceRow): LessonOccurrenceOverride {
  return {
    id: row.id,
    seriesId: row.series_id,
    teacherId: row.teacher_id,
    originalDate: row.original_date,
    status: row.status,
    overrideStartAt: row.override_start_at === null ? null : Number(row.override_start_at),
    overrideDurationMin: row.override_duration_min === null ? null : Number(row.override_duration_min),
    overridePriceCents: row.override_price_cents === null ? null : Number(row.override_price_cents),
    overrideTitle: row.override_title,
    overrideNotes: row.override_notes,
    chargedCents: Number(row.charged_cents),
    chargedAt: row.charged_at === null ? null : Number(row.charged_at),
    updatedAt: Number(row.updated_at),
  };
}

export async function listSeriesByTeacher(
  teacherId: string,
  studentId?: string,
  conn: Db = db,
): Promise<LessonSeries[]> {
  let q = conn.selectFrom("lesson_series").selectAll().where("teacher_id", "=", teacherId);
  if (studentId) q = q.where("student_id", "=", studentId);
  const rows = await q.orderBy("start_at", "asc").execute();
  return rows.map((r) => rowToSeries(r as LessonSeriesRow));
}

export async function findSeriesById(
  seriesId: string,
  teacherId: string,
  conn: Db = db,
): Promise<LessonSeries | null> {
  const row = await conn
    .selectFrom("lesson_series")
    .selectAll()
    .where("id", "=", seriesId)
    .where("teacher_id", "=", teacherId)
    .executeTakeFirst();
  return row ? rowToSeries(row as LessonSeriesRow) : null;
}

export async function insertSeries(
  input: Omit<LessonSeries, "createdAt" | "updatedAt"> & { now: number },
  conn: Db = db,
): Promise<LessonSeries> {
  await conn
    .insertInto("lesson_series")
    .values({
      id: input.id,
      teacher_id: input.teacherId,
      student_id: input.studentId,
      title: input.title,
      start_at: input.startAt,
      duration_min: input.durationMin,
      price_cents: input.priceCents,
      timezone: input.timezone,
      recurrence_kind: input.recurrenceKind,
      recurrence_weekdays: JSON.stringify(input.recurrenceWeekdays) as unknown as Weekday[],
      recurrence_until: input.recurrenceUntil,
      recurrence_count: input.recurrenceCount,
      notes: input.notes,
      created_at: input.now,
      updated_at: input.now,
    })
    .execute();
  return {
    id: input.id,
    teacherId: input.teacherId,
    studentId: input.studentId,
    title: input.title,
    startAt: input.startAt,
    durationMin: input.durationMin,
    priceCents: input.priceCents,
    timezone: input.timezone,
    recurrenceKind: input.recurrenceKind,
    recurrenceWeekdays: input.recurrenceWeekdays,
    recurrenceUntil: input.recurrenceUntil,
    recurrenceCount: input.recurrenceCount,
    notes: input.notes,
    createdAt: input.now,
    updatedAt: input.now,
  };
}

export async function updateSeries(
  seriesId: string,
  teacherId: string,
  patch: {
    studentId?: string;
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
    now: number;
  },
  conn: Db = db,
): Promise<LessonSeries | null> {
  const updates: Record<string, unknown> = { updated_at: patch.now };
  if (patch.studentId !== undefined) updates["student_id"] = patch.studentId;
  if (patch.title !== undefined) updates["title"] = patch.title;
  if (patch.startAt !== undefined) updates["start_at"] = patch.startAt;
  if (patch.durationMin !== undefined) updates["duration_min"] = patch.durationMin;
  if (patch.priceCents !== undefined) updates["price_cents"] = patch.priceCents;
  if (patch.timezone !== undefined) updates["timezone"] = patch.timezone;
  if (patch.recurrenceKind !== undefined) updates["recurrence_kind"] = patch.recurrenceKind;
  if (patch.recurrenceWeekdays !== undefined) {
    updates["recurrence_weekdays"] = JSON.stringify(patch.recurrenceWeekdays);
  }
  if (patch.recurrenceUntil !== undefined) updates["recurrence_until"] = patch.recurrenceUntil;
  if (patch.recurrenceCount !== undefined) updates["recurrence_count"] = patch.recurrenceCount;
  if (patch.notes !== undefined) updates["notes"] = patch.notes;

  const row = await conn
    .updateTable("lesson_series")
    .set(updates)
    .where("id", "=", seriesId)
    .where("teacher_id", "=", teacherId)
    .returningAll()
    .executeTakeFirst();
  return row ? rowToSeries(row as LessonSeriesRow) : null;
}

export async function deleteSeries(seriesId: string, teacherId: string, conn: Db = db): Promise<boolean> {
  const res = await conn
    .deleteFrom("lesson_series")
    .where("id", "=", seriesId)
    .where("teacher_id", "=", teacherId)
    .executeTakeFirst();
  return Number(res.numDeletedRows ?? 0) > 0;
}

export async function listOccurrencesByTeacher(
  teacherId: string,
  conn: Db = db,
): Promise<LessonOccurrenceOverride[]> {
  const rows = await conn
    .selectFrom("lesson_occurrences")
    .selectAll()
    .where("teacher_id", "=", teacherId)
    .execute();
  return rows.map((r) => rowToOccurrence(r as LessonOccurrenceRow));
}

export async function listOccurrencesBySeries(
  seriesId: string,
  teacherId: string,
  conn: Db = db,
): Promise<LessonOccurrenceOverride[]> {
  const rows = await conn
    .selectFrom("lesson_occurrences")
    .selectAll()
    .where("series_id", "=", seriesId)
    .where("teacher_id", "=", teacherId)
    .execute();
  return rows.map((r) => rowToOccurrence(r as LessonOccurrenceRow));
}

export async function findOccurrence(
  seriesId: string,
  originalDate: string,
  teacherId: string,
  conn: Db = db,
): Promise<LessonOccurrenceOverride | null> {
  const row = await conn
    .selectFrom("lesson_occurrences")
    .selectAll()
    .where("series_id", "=", seriesId)
    .where("original_date", "=", originalDate)
    .where("teacher_id", "=", teacherId)
    .executeTakeFirst();
  return row ? rowToOccurrence(row as LessonOccurrenceRow) : null;
}

export async function upsertOccurrence(
  input: {
    id: string;
    seriesId: string;
    teacherId: string;
    originalDate: string;
    status: LessonStatus;
    overrideStartAt: number | null;
    overrideDurationMin: number | null;
    overridePriceCents: number | null;
    overrideTitle: string | null;
    overrideNotes: string | null;
    chargedCents: number;
    chargedAt: number | null;
    now: number;
  },
  conn: Db = db,
): Promise<LessonOccurrenceOverride> {
  const row = await conn
    .insertInto("lesson_occurrences")
    .values({
      id: input.id,
      series_id: input.seriesId,
      teacher_id: input.teacherId,
      original_date: input.originalDate,
      status: input.status,
      override_start_at: input.overrideStartAt,
      override_duration_min: input.overrideDurationMin,
      override_price_cents: input.overridePriceCents,
      override_title: input.overrideTitle,
      override_notes: input.overrideNotes,
      charged_cents: input.chargedCents,
      charged_at: input.chargedAt,
      updated_at: input.now,
    })
    .onConflict((oc) =>
      oc.columns(["series_id", "original_date"]).doUpdateSet({
        status: (eb) => eb.ref("excluded.status"),
        override_start_at: (eb) => eb.ref("excluded.override_start_at"),
        override_duration_min: (eb) => eb.ref("excluded.override_duration_min"),
        override_price_cents: (eb) => eb.ref("excluded.override_price_cents"),
        override_title: (eb) => eb.ref("excluded.override_title"),
        override_notes: (eb) => eb.ref("excluded.override_notes"),
        charged_cents: (eb) => eb.ref("excluded.charged_cents"),
        charged_at: (eb) => eb.ref("excluded.charged_at"),
        updated_at: (eb) => eb.ref("excluded.updated_at"),
      }),
    )
    .returningAll()
    .executeTakeFirstOrThrow();
  return rowToOccurrence(row as LessonOccurrenceRow);
}

export async function deleteFutureOccurrencesFrom(
  seriesId: string,
  fromOriginalDate: string,
  conn: Db = db,
): Promise<void> {
  await conn
    .deleteFrom("lesson_occurrences")
    .where("series_id", "=", seriesId)
    .where("original_date", ">=", fromOriginalDate)
    .where("charged_at", "is", null)
    .execute();
}

export async function deleteAllUnchargedOccurrences(seriesId: string, conn: Db = db): Promise<void> {
  await conn
    .deleteFrom("lesson_occurrences")
    .where("series_id", "=", seriesId)
    .where("charged_at", "is", null)
    .execute();
}
