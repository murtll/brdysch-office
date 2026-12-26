import {
  MAX_LESSON_DURATION_MIN,
  MAX_MONEY_CENTS,
  MIN_LESSON_DURATION_MIN,
} from "../../shared/constants";
import { calcLessonPriceCents } from "../../shared/money";
import {
  expandSeriesOccurrences,
  formatDateKey,
  generateNominalSlots,
  isValidTimeZone,
  parseDateKey,
  zonedDateTimeToUtc,
  zonedParts,
} from "../../shared/schedule";
import type {
  CalendarLesson,
  EditScope,
  LessonSeries,
  LessonStatus,
  RecurrenceKind,
  ScheduleSummary,
  Weekday,
} from "../../shared/types";
import { withTransaction, type Db } from "../db/index";
import {
  deleteAllUnchargedOccurrences,
  deleteFutureOccurrencesFrom,
  deleteSeries,
  findOccurrence,
  findSeriesById,
  insertSeries,
  listOccurrencesBySeries,
  listOccurrencesByTeacher,
  listSeriesByTeacher,
  updateSeries,
  upsertOccurrence,
} from "../db/schedule";
import { adjustStudentBalanceRaw, findStudentById, listStudentLinksByUser, listStudentsByTeacher } from "../db/students";
import { getOrCreateTeacherSettings } from "../db/teacherSettings";
import { fetchIdUsersBatch } from "../auth/idClient";
import { insertTransaction } from "../db/transactions";
import { ApiError } from "../lib/errors";
import { newId } from "../lib/ids";
import { settlePastLessonsForTeacher } from "./settlement";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_MS = 185 * DAY_MS;

const VALID_RECURRENCES = new Set<RecurrenceKind>(["none", "daily", "weekly", "biweekly", "monthly"]);
const VALID_STATUSES = new Set<LessonStatus>(["scheduled", "completed", "cancelled"]);

function validateDuration(durationMin: number): number {
  const rounded = Math.round(durationMin);
  if (!Number.isInteger(rounded) || rounded < MIN_LESSON_DURATION_MIN || rounded > MAX_LESSON_DURATION_MIN) {
    throw new ApiError(
      "validation_error",
      `Duration must be between ${MIN_LESSON_DURATION_MIN} and ${MAX_LESSON_DURATION_MIN} minutes`,
    );
  }
  return rounded;
}

async function resolveUpdatedPriceCents(
  trx: Db,
  teacherId: string,
  studentId: string,
  prevPriceCents: number,
  prevDurationMin: number,
  nextDurationMin: number,
  explicitPriceCents: number | undefined,
): Promise<number> {
  if (explicitPriceCents !== undefined) return validatePrice(explicitPriceCents);
  if (nextDurationMin === prevDurationMin || prevDurationMin <= 0) return prevPriceCents;
  const student = await findStudentById(studentId, teacherId, trx);
  if (
    student &&
    student.defaultRateCents > 0 &&
    prevPriceCents === calcLessonPriceCents(student.defaultRateCents, prevDurationMin)
  ) {
    return validatePrice(calcLessonPriceCents(student.defaultRateCents, nextDurationMin));
  }
  return validatePrice(Math.round((prevPriceCents * nextDurationMin) / prevDurationMin));
}

function validatePrice(priceCents: number): number {
  const rounded = Math.round(priceCents);
  if (!Number.isInteger(rounded) || rounded < 0 || rounded > MAX_MONEY_CENTS) {
    throw new ApiError("validation_error", "Lesson price is out of range");
  }
  return rounded;
}

function validateTimezone(tz: string): string {
  const trimmed = tz.trim();
  if (!isValidTimeZone(trimmed)) throw new ApiError("validation_error", "Invalid timezone");
  return trimmed;
}

function validateRecurrenceKind(kind: string): RecurrenceKind {
  if (!VALID_RECURRENCES.has(kind as RecurrenceKind)) {
    throw new ApiError("validation_error", "Invalid recurrence kind");
  }
  return kind as RecurrenceKind;
}

function shiftWeekdaysForMovedStart(
  weekdays: readonly Weekday[],
  oldStartAt: number,
  oldTz: string,
  newStartAt: number,
  newTz: string,
): Weekday[] {
  const oldDay = zonedParts(oldStartAt, oldTz).weekday;
  const newDay = zonedParts(newStartAt, newTz).weekday;
  if (oldDay === newDay) return [...weekdays];
  const updated = new Set<Weekday>();
  let replaced = false;
  for (const w of weekdays) {
    if (w === oldDay) {
      updated.add(newDay);
      replaced = true;
    } else {
      updated.add(w);
    }
  }
  if (!replaced) updated.add(newDay);
  return [...updated].sort((a, b) => a - b);
}

function normalizeWeekdays(
  kind: RecurrenceKind,
  weekdays: readonly number[] | undefined,
  startAt: number,
  timezone: string,
): Weekday[] {
  if (kind !== "weekly" && kind !== "biweekly") return [];
  const raw = weekdays ?? [];
  const clean = new Set<Weekday>();
  for (const w of raw) {
    if (!Number.isInteger(w) || w < 0 || w > 6) {
      throw new ApiError("validation_error", "Invalid weekday");
    }
    clean.add(w as Weekday);
  }
  if (clean.size === 0) {
    clean.add(zonedParts(startAt, timezone).weekday);
  }
  return [...clean].sort((a, b) => a - b);
}

function validateStatus(status: string): LessonStatus {
  if (!VALID_STATUSES.has(status as LessonStatus)) {
    throw new ApiError("validation_error", "Invalid lesson status");
  }
  return status as LessonStatus;
}

function computeSummary(lessons: readonly CalendarLesson[]): ScheduleSummary {
  let completedLessons = 0;
  let scheduledLessons = 0;
  let cancelledLessons = 0;
  let earnedCents = 0;
  let expectedCents = 0;
  for (const lesson of lessons) {
    if (lesson.status === "completed") {
      completedLessons++;
      if (lesson.viewerRole === "teacher") earnedCents += lesson.priceCents;
    } else if (lesson.status === "scheduled") {
      scheduledLessons++;
      if (lesson.viewerRole === "teacher") expectedCents += lesson.priceCents;
    } else {
      cancelledLessons++;
    }
  }
  return {
    totalLessons: completedLessons + scheduledLessons,
    completedLessons,
    scheduledLessons,
    cancelledLessons,
    earnedCents,
    expectedCents,
  };
}

export async function getSchedule(
  userId: string,
  rangeStartMs: number,
  rangeEndMs: number,
  filter?: string | { studentId?: string; teacherId?: string; viewerName?: string },
): Promise<{ lessons: CalendarLesson[]; summary: ScheduleSummary }> {
  if (!Number.isFinite(rangeStartMs) || !Number.isFinite(rangeEndMs) || rangeEndMs <= rangeStartMs) {
    throw new ApiError("validation_error", "Invalid date range");
  }
  if (rangeEndMs - rangeStartMs > MAX_RANGE_MS) {
    throw new ApiError("validation_error", "Date range is too large");
  }

  const opts = typeof filter === "string" ? { studentId: filter } : (filter ?? {});
  const lessons: CalendarLesson[] = [];

  // 1. Lessons where caller is the teacher (skipped if filtering specifically by another teacher)
  if (!opts.teacherId) {
    await settlePastLessonsForTeacher(userId);
    const [mySettings, seriesList, occurrences, students] = await Promise.all([
      getOrCreateTeacherSettings(userId),
      listSeriesByTeacher(userId, opts.studentId),
      listOccurrencesByTeacher(userId),
      listStudentsByTeacher(userId, { includeArchived: true }),
    ]);

    const studentMap = new Map(students.map((s) => [s.id, s]));
    const occBySeries = new Map<string, typeof occurrences>();
    for (const occ of occurrences) {
      const arr = occBySeries.get(occ.seriesId);
      if (arr) arr.push(occ);
      else occBySeries.set(occ.seriesId, [occ]);
    }

    for (const series of seriesList) {
      const student = studentMap.get(series.studentId);
      if (!student) continue;
      lessons.push(
        ...expandSeriesOccurrences(
          series,
          student,
          occBySeries.get(series.id) ?? [],
          rangeStartMs,
          rangeEndMs,
          { viewerRole: "teacher", teacherName: opts.viewerName ?? "", currency: mySettings.currency },
        ),
      );
    }
  }

  // 2. Lessons where caller is a linked student (skipped if filtering specifically by one of caller own students)
  if (!opts.studentId) {
    const links = (await listStudentLinksByUser(userId)).filter(
      (l) => l.archivedAt === null && (!opts.teacherId || l.teacherId === opts.teacherId),
    );
    if (links.length > 0) {
      const teacherIds = Array.from(new Set(links.map((l) => l.teacherId)));
      await Promise.all(teacherIds.map((tid) => settlePastLessonsForTeacher(tid)));
      const [freshLinks, teacherUsers, settingsList] = await Promise.all([
        listStudentLinksByUser(userId),
        fetchIdUsersBatch(teacherIds).catch(() => new Map()),
        Promise.all(teacherIds.map((tid) => getOrCreateTeacherSettings(tid))),
      ]);
      const settingsMap = new Map(settingsList.map((st) => [st.userId, st]));
      const activeLinks = freshLinks.filter(
        (l) => l.archivedAt === null && (!opts.teacherId || l.teacherId === opts.teacherId),
      );

      for (const link of activeLinks) {
        const [seriesList, occurrences] = await Promise.all([
          listSeriesByTeacher(link.teacherId, link.id),
          listOccurrencesByTeacher(link.teacherId),
        ]);
        const occBySeries = new Map<string, typeof occurrences>();
        for (const occ of occurrences) {
          const arr = occBySeries.get(occ.seriesId);
          if (arr) arr.push(occ);
          else occBySeries.set(occ.seriesId, [occ]);
        }
        const teacherName = teacherUsers.get(link.teacherId)?.name ?? "Teacher";
        const currency = settingsMap.get(link.teacherId)?.currency ?? "RUB";
        for (const series of seriesList) {
          lessons.push(
            ...expandSeriesOccurrences(
              series,
              link,
              occBySeries.get(series.id) ?? [],
              rangeStartMs,
              rangeEndMs,
              { viewerRole: "student", teacherName, currency },
            ),
          );
        }
      }
    }
  }

  lessons.sort((a, b) => a.startAt - b.startAt);
  return { lessons, summary: computeSummary(lessons) };
}

export interface CreateLessonInput {
  studentId: string;
  title?: string;
  startAt: number;
  durationMin: number;
  priceCents: number;
  timezone: string;
  recurrenceKind?: RecurrenceKind;
  recurrenceWeekdays?: number[];
  recurrenceUntil?: number | null;
  recurrenceCount?: number | null;
  notes?: string;
}

export async function createLessonSeries(teacherId: string, input: CreateLessonInput): Promise<LessonSeries> {
  const student = await findStudentById(input.studentId, teacherId);
  if (!student) throw new ApiError("not_found", "Student not found");

  if (!Number.isFinite(input.startAt)) throw new ApiError("validation_error", "Invalid start time");
  const startAt = Math.round(input.startAt);
  const durationMin = validateDuration(input.durationMin);
  const priceCents = validatePrice(input.priceCents);
  const timezone = validateTimezone(input.timezone);
  const recurrenceKind = validateRecurrenceKind(input.recurrenceKind ?? "none");
  const recurrenceWeekdays = normalizeWeekdays(recurrenceKind, input.recurrenceWeekdays, startAt, timezone);
  const title = (input.title ?? "").trim().slice(0, 120);
  const notes = (input.notes ?? "").trim().slice(0, 2000);

  let recurrenceUntil: number | null = null;
  if (recurrenceKind !== "none" && input.recurrenceUntil !== undefined && input.recurrenceUntil !== null) {
    if (!Number.isFinite(input.recurrenceUntil) || input.recurrenceUntil < startAt) {
      throw new ApiError("validation_error", "Recurrence end must be after start time");
    }
    recurrenceUntil = Math.round(input.recurrenceUntil);
  }

  let recurrenceCount: number | null = null;
  if (recurrenceKind !== "none" && input.recurrenceCount !== undefined && input.recurrenceCount !== null) {
    const c = Math.round(input.recurrenceCount);
    if (!Number.isInteger(c) || c < 1 || c > 500) {
      throw new ApiError("validation_error", "Recurrence count must be between 1 and 500");
    }
    recurrenceCount = c;
  }

  const now = Date.now();
  const created = await withTransaction(async (trx) => {
    const series = await insertSeries(
      {
        id: newId(),
        teacherId,
        studentId: student.id,
        title,
        startAt,
        durationMin,
        priceCents,
        timezone,
        recurrenceKind,
        recurrenceWeekdays,
        recurrenceUntil,
        recurrenceCount,
        notes,
        now,
      },
      trx,
    );
    await settlePastLessonsForTeacher(teacherId, now, trx);
    return series;
  });

  return created;
}

function resolveNominalStartForDate(series: LessonSeries, originalDate: string): number {
  const parsed = parseDateKey(originalDate);
  if (!parsed) throw new ApiError("validation_error", "Invalid occurrence date");
  const startLocal = zonedParts(series.startAt, series.timezone);
  if (series.recurrenceKind === "none") {
    if (originalDate !== formatDateKey(startLocal)) {
      throw new ApiError("not_found", "Lesson occurrence not found");
    }
    return series.startAt;
  }
  const candidateStart = zonedDateTimeToUtc(
    {
      year: parsed.year,
      month: parsed.month,
      day: parsed.day,
      hour: startLocal.hour,
      minute: startLocal.minute,
      second: startLocal.second,
    },
    series.timezone,
  );
  const matching = generateNominalSlots(series, candidateStart + 1000, candidateStart - 1000).find(
    (s) => s.originalDate === originalDate,
  );
  if (!matching) throw new ApiError("not_found", "Lesson occurrence not found");
  return matching.originalStartAt;
}

async function recordBalanceChange(
  trx: Db,
  input: {
    teacherId: string;
    studentId: string;
    kind: "lesson_charge" | "lesson_refund";
    deltaCents: number;
    note: string;
    seriesId: string;
    occurrenceDate: string;
    now: number;
  },
): Promise<void> {
  if (input.deltaCents === 0) return;
  const newBalance = await adjustStudentBalanceRaw(
    input.studentId,
    input.teacherId,
    input.deltaCents,
    input.now,
    trx,
  );
  if (newBalance === null) return;
  await insertTransaction(
    {
      id: newId(),
      studentId: input.studentId,
      teacherId: input.teacherId,
      kind: input.kind,
      amountCents: input.deltaCents,
      balanceAfterCents: newBalance,
      note: input.note,
      seriesId: input.seriesId,
      occurrenceDate: input.occurrenceDate,
      createdAt: input.now,
    },
    trx,
  );
}

async function reconcileOccurrenceBilling(
  trx: Db,
  opts: {
    teacherId: string;
    studentId: string;
    seriesId: string;
    originalDate: string;
    lessonLabel: string;
    prevChargedCents: number;
    prevChargedAt: number | null;
    newStatus: LessonStatus;
    newPriceCents: number;
    now: number;
  },
): Promise<{ chargedCents: number; chargedAt: number | null }> {
  const { prevChargedCents, prevChargedAt, newStatus, newPriceCents, now } = opts;

  if (newStatus !== "completed") {
    if (prevChargedCents > 0) {
      await recordBalanceChange(trx, {
        teacherId: opts.teacherId,
        studentId: opts.studentId,
        kind: "lesson_refund",
        deltaCents: prevChargedCents,
        note: `Refund: ${opts.lessonLabel} (${opts.originalDate})`,
        seriesId: opts.seriesId,
        occurrenceDate: opts.originalDate,
        now,
      });
    }
    return { chargedCents: 0, chargedAt: null };
  }

  if (prevChargedAt === null) {
    if (newPriceCents > 0) {
      await recordBalanceChange(trx, {
        teacherId: opts.teacherId,
        studentId: opts.studentId,
        kind: "lesson_charge",
        deltaCents: -newPriceCents,
        note: `${opts.lessonLabel} (${opts.originalDate})`,
        seriesId: opts.seriesId,
        occurrenceDate: opts.originalDate,
        now,
      });
    }
    return { chargedCents: newPriceCents, chargedAt: now };
  }

  const diff = newPriceCents - prevChargedCents;
  if (diff > 0) {
    await recordBalanceChange(trx, {
      teacherId: opts.teacherId,
      studentId: opts.studentId,
      kind: "lesson_charge",
      deltaCents: -diff,
      note: `Price update: ${opts.lessonLabel} (${opts.originalDate})`,
      seriesId: opts.seriesId,
      occurrenceDate: opts.originalDate,
      now,
    });
  } else if (diff < 0) {
    await recordBalanceChange(trx, {
      teacherId: opts.teacherId,
      studentId: opts.studentId,
      kind: "lesson_refund",
      deltaCents: -diff,
      note: `Price adjustment: ${opts.lessonLabel} (${opts.originalDate})`,
      seriesId: opts.seriesId,
      occurrenceDate: opts.originalDate,
      now,
    });
  }

  return { chargedCents: newPriceCents, chargedAt: prevChargedAt };
}

export interface UpdateLessonInput {
  scope?: EditScope;
  title?: string;
  startAt?: number;
  durationMin?: number;
  priceCents?: number;
  timezone?: string;
  recurrenceKind?: RecurrenceKind;
  recurrenceWeekdays?: number[];
  recurrenceUntil?: number | null;
  recurrenceCount?: number | null;
  notes?: string;
  status?: LessonStatus;
}

export async function updateLesson(
  teacherId: string,
  seriesId: string,
  originalDate: string,
  input: UpdateLessonInput,
): Promise<{ seriesId: string }> {
  const scope: EditScope = input.scope ?? "single";
  const now = Date.now();

  return withTransaction(async (trx) => {
    const series = await findSeriesById(seriesId, teacherId, trx);
    if (!series) throw new ApiError("not_found", "Lesson not found");

    const originalStartAt = resolveNominalStartForDate(series, originalDate);
    const existing = await findOccurrence(seriesId, originalDate, teacherId, trx);

    const isConvertingRecurrence =
      series.recurrenceKind === "none" &&
      input.recurrenceKind !== undefined &&
      input.recurrenceKind !== "none";

    // Single occurrence edit (or non-recurring event edit without converting to recurring)
    if (scope === "single" && !isConvertingRecurrence) {
      const nextStartAt =
        input.startAt !== undefined ? Math.round(input.startAt) : (existing?.overrideStartAt ?? originalStartAt);
      if (!Number.isFinite(nextStartAt)) throw new ApiError("validation_error", "Invalid start time");
      const prevDurationMin = existing?.overrideDurationMin ?? series.durationMin;
      const prevPriceCents = existing?.overridePriceCents ?? series.priceCents;
      const nextDurationMin =
        input.durationMin !== undefined
          ? validateDuration(input.durationMin)
          : prevDurationMin;
      const nextPriceCents = await resolveUpdatedPriceCents(
        trx,
        teacherId,
        series.studentId,
        prevPriceCents,
        prevDurationMin,
        nextDurationMin,
        input.priceCents,
      );
      const nextTitle =
        input.title !== undefined ? input.title.trim().slice(0, 120) : (existing?.overrideTitle ?? null);
      const nextNotes =
        input.notes !== undefined ? input.notes.trim().slice(0, 2000) : (existing?.overrideNotes ?? null);

      let nextStatus: LessonStatus =
        input.status !== undefined ? validateStatus(input.status) : (existing?.status ?? "scheduled");

      const nextEndAt = nextStartAt + nextDurationMin * 60_000;
      // Moving an already-completed lesson into the future resets it to scheduled and refunds.
      if (input.status === undefined && input.startAt !== undefined && nextStatus === "completed" && nextEndAt > now) {
        nextStatus = "scheduled";
      }

      // If non-recurring, also keep series fields aligned when no recurrence fields change.
      let effectiveOriginalDate = originalDate;
      if (series.recurrenceKind === "none") {
        const updatedDateKey = formatDateKey(zonedParts(nextStartAt, series.timezone));
        await updateSeries(
          seriesId,
          teacherId,
          {
            startAt: nextStartAt,
            durationMin: nextDurationMin,
            priceCents: nextPriceCents,
            title: nextTitle ?? series.title,
            notes: nextNotes ?? series.notes,
            now,
          },
          trx,
        );
        // Keep occurrence row aligned with the new date key if one exists.
        if (existing && updatedDateKey !== originalDate) {
          await trx.deleteFrom("lesson_occurrences").where("series_id", "=", seriesId).where("original_date", "=", originalDate).execute();
        }
        effectiveOriginalDate = updatedDateKey;
      }

      const billing = await reconcileOccurrenceBilling(trx, {
        teacherId,
        studentId: series.studentId,
        seriesId,
        originalDate: effectiveOriginalDate,
        lessonLabel: (nextTitle ?? series.title) || "Lesson",
        prevChargedCents: existing?.chargedCents ?? 0,
        prevChargedAt: existing?.chargedAt ?? null,
        newStatus: nextStatus,
        newPriceCents: nextPriceCents,
        now,
      });

      const isSingleSeries = series.recurrenceKind === "none";
      await upsertOccurrence(
        {
          id: existing?.id ?? newId(),
          seriesId,
          teacherId,
          originalDate: effectiveOriginalDate,
          status: nextStatus,
          overrideStartAt: isSingleSeries || nextStartAt === originalStartAt ? null : nextStartAt,
          overrideDurationMin: isSingleSeries || nextDurationMin === series.durationMin ? null : nextDurationMin,
          overridePriceCents: isSingleSeries || nextPriceCents === series.priceCents ? null : nextPriceCents,
          overrideTitle: isSingleSeries ? null : nextTitle,
          overrideNotes: isSingleSeries ? null : nextNotes,
          chargedCents: billing.chargedCents,
          chargedAt: billing.chargedAt,
          now,
        },
        trx,
      );

      if (nextStatus === "scheduled" && nextEndAt <= now) {
        await settlePastLessonsForTeacher(teacherId, now, trx);
      }

      return { seriesId };
    }

    // "This and following" split (only when splitting past the first occurrence and staying after series.startAt)
    const tentativeNextStartAt = input.startAt !== undefined ? Math.round(input.startAt) : originalStartAt;
    if (scope === "following" && originalStartAt > series.startAt && tentativeNextStartAt > series.startAt) {
      const nextTimezone = input.timezone !== undefined ? validateTimezone(input.timezone) : series.timezone;
      const nextStartAt = tentativeNextStartAt;
      if (!Number.isFinite(nextStartAt)) throw new ApiError("validation_error", "Invalid start time");
      const nextDurationMin =
        input.durationMin !== undefined ? validateDuration(input.durationMin) : series.durationMin;
      const nextPriceCents = await resolveUpdatedPriceCents(
        trx,
        teacherId,
        series.studentId,
        series.priceCents,
        series.durationMin,
        nextDurationMin,
        input.priceCents,
      );
      const nextRecurrenceKind =
        input.recurrenceKind !== undefined ? validateRecurrenceKind(input.recurrenceKind) : series.recurrenceKind;
      const baseWeekdays =
        input.recurrenceWeekdays !== undefined
          ? input.recurrenceWeekdays
          : input.startAt !== undefined
            ? shiftWeekdaysForMovedStart(
                series.recurrenceWeekdays,
                existing?.overrideStartAt ?? originalStartAt,
                series.timezone,
                nextStartAt,
                nextTimezone,
              )
            : series.recurrenceWeekdays;
      const nextWeekdays =
        input.recurrenceWeekdays !== undefined || input.recurrenceKind !== undefined || input.startAt !== undefined
          ? normalizeWeekdays(nextRecurrenceKind, baseWeekdays, nextStartAt, nextTimezone)
          : series.recurrenceWeekdays;
      const nextTitle = input.title !== undefined ? input.title.trim().slice(0, 120) : series.title;
      const nextNotes = input.notes !== undefined ? input.notes.trim().slice(0, 2000) : series.notes;

      let nextUntil = series.recurrenceUntil;
      if (input.recurrenceUntil !== undefined) {
        nextUntil = input.recurrenceUntil === null ? null : Math.round(input.recurrenceUntil);
      }
      if (nextRecurrenceKind === "none") nextUntil = null;

      const splitCutoffMs = Math.min(originalStartAt, nextStartAt);
      const splitCutoffDate = formatDateKey(zonedParts(splitCutoffMs, series.timezone));
      // Refund any charged overrides on/after the split point, then clear overrides on/after split.
      const seriesOccurrences = await listOccurrencesBySeries(seriesId, teacherId, trx);
      for (const occ of seriesOccurrences) {
        if (occ.originalDate >= splitCutoffDate && occ.chargedCents > 0) {
          await recordBalanceChange(trx, {
            teacherId,
            studentId: series.studentId,
            kind: "lesson_refund",
            deltaCents: occ.chargedCents,
            note: `Rescheduled series: ${series.title || "Lesson"} (${occ.originalDate})`,
            seriesId,
            occurrenceDate: occ.originalDate,
            now,
          });
        }
      }
      await deleteFutureOccurrencesFrom(seriesId, splitCutoffDate, trx);
      await trx
        .deleteFrom("lesson_occurrences")
        .where("series_id", "=", seriesId)
        .where("original_date", ">=", splitCutoffDate)
        .execute();

      await updateSeries(
        seriesId,
        teacherId,
        {
          recurrenceUntil: splitCutoffMs - 1,
          recurrenceCount: null,
          now,
        },
        trx,
      );

      const newSeriesId = newId();
      await insertSeries(
        {
          id: newSeriesId,
          teacherId,
          studentId: series.studentId,
          title: nextTitle,
          startAt: nextStartAt,
          durationMin: nextDurationMin,
          priceCents: nextPriceCents,
          timezone: nextTimezone,
          recurrenceKind: nextRecurrenceKind,
          recurrenceWeekdays: nextWeekdays,
          recurrenceUntil: nextUntil,
          recurrenceCount: input.recurrenceCount !== undefined ? input.recurrenceCount : null,
          notes: nextNotes,
          now,
        },
        trx,
      );

      await settlePastLessonsForTeacher(teacherId, now, trx);
      return { seriesId: newSeriesId };
    }

    // "All events in series" (or converting single -> recurring)
    const nextTimezone = input.timezone !== undefined ? validateTimezone(input.timezone) : series.timezone;
    const nextStartAt = input.startAt !== undefined ? Math.round(input.startAt) : series.startAt;
    if (!Number.isFinite(nextStartAt)) throw new ApiError("validation_error", "Invalid start time");
    const nextDurationMin =
      input.durationMin !== undefined ? validateDuration(input.durationMin) : series.durationMin;
    const nextPriceCents = await resolveUpdatedPriceCents(
      trx,
      teacherId,
      series.studentId,
      series.priceCents,
      series.durationMin,
      nextDurationMin,
      input.priceCents,
    );
    const nextRecurrenceKind =
      input.recurrenceKind !== undefined ? validateRecurrenceKind(input.recurrenceKind) : series.recurrenceKind;
    const allBaseWeekdays =
      input.recurrenceWeekdays !== undefined
        ? input.recurrenceWeekdays
        : input.startAt !== undefined
          ? shiftWeekdaysForMovedStart(
              series.recurrenceWeekdays,
              existing?.overrideStartAt ?? originalStartAt,
              series.timezone,
              nextStartAt,
              nextTimezone,
            )
          : series.recurrenceWeekdays;
    const nextWeekdays = normalizeWeekdays(
      nextRecurrenceKind,
      allBaseWeekdays,
      nextStartAt,
      nextTimezone,
    );
    const nextTitle = input.title !== undefined ? input.title.trim().slice(0, 120) : series.title;
    const nextNotes = input.notes !== undefined ? input.notes.trim().slice(0, 2000) : series.notes;

    let nextUntil = series.recurrenceUntil;
    if (input.recurrenceUntil !== undefined) {
      nextUntil = input.recurrenceUntil === null ? null : Math.round(input.recurrenceUntil);
    }
    if (nextRecurrenceKind === "none") nextUntil = null;

    let nextCount = series.recurrenceCount;
    if (input.recurrenceCount !== undefined) {
      nextCount = input.recurrenceCount === null ? null : Math.round(input.recurrenceCount);
    }
    if (nextRecurrenceKind === "none") nextCount = null;

    await updateSeries(
      seriesId,
      teacherId,
      {
        title: nextTitle,
        startAt: nextStartAt,
        durationMin: nextDurationMin,
        priceCents: nextPriceCents,
        timezone: nextTimezone,
        recurrenceKind: nextRecurrenceKind,
        recurrenceWeekdays: nextWeekdays,
        recurrenceUntil: nextUntil,
        recurrenceCount: nextCount,
        notes: nextNotes,
        now,
      },
      trx,
    );

    if (
      input.startAt !== undefined ||
      input.recurrenceKind !== undefined ||
      input.recurrenceWeekdays !== undefined
    ) {
      await deleteAllUnchargedOccurrences(seriesId, trx);
    }

    await settlePastLessonsForTeacher(teacherId, now, trx);
    return { seriesId };
  });
}

export async function deleteLesson(
  teacherId: string,
  seriesId: string,
  originalDate: string,
  scope: EditScope = "single",
): Promise<void> {
  const now = Date.now();
  await withTransaction(async (trx) => {
    const series = await findSeriesById(seriesId, teacherId, trx);
    if (!series) throw new ApiError("not_found", "Lesson not found");

    const originalStartAt = resolveNominalStartForDate(series, originalDate);

    if (series.recurrenceKind === "none" || scope === "all" || (scope === "following" && originalStartAt <= series.startAt)) {
      const seriesOccurrences = await listOccurrencesBySeries(seriesId, teacherId, trx);
      for (const occ of seriesOccurrences) {
        if (occ.chargedCents > 0) {
          await recordBalanceChange(trx, {
            teacherId,
            studentId: series.studentId,
            kind: "lesson_refund",
            deltaCents: occ.chargedCents,
            note: `Deleted lesson: ${series.title || "Lesson"} (${occ.originalDate})`,
            seriesId,
            occurrenceDate: occ.originalDate,
            now,
          });
        }
      }
      await deleteSeries(seriesId, teacherId, trx);
      return;
    }

    if (scope === "single") {
      const existing = await findOccurrence(seriesId, originalDate, teacherId, trx);
      if (existing && existing.chargedCents > 0) {
        await recordBalanceChange(trx, {
          teacherId,
          studentId: series.studentId,
          kind: "lesson_refund",
          deltaCents: existing.chargedCents,
          note: `Cancelled lesson: ${series.title || "Lesson"} (${originalDate})`,
          seriesId,
          occurrenceDate: originalDate,
          now,
        });
      }
      await upsertOccurrence(
        {
          id: existing?.id ?? newId(),
          seriesId,
          teacherId,
          originalDate,
          status: "cancelled",
          overrideStartAt: existing?.overrideStartAt ?? null,
          overrideDurationMin: existing?.overrideDurationMin ?? null,
          overridePriceCents: existing?.overridePriceCents ?? null,
          overrideTitle: existing?.overrideTitle ?? null,
          overrideNotes: existing?.overrideNotes ?? null,
          chargedCents: 0,
          chargedAt: null,
          now,
        },
        trx,
      );
      return;
    }

    // scope === "following" and originalStartAt > series.startAt
    const seriesOccurrences = await listOccurrencesBySeries(seriesId, teacherId, trx);
    for (const occ of seriesOccurrences) {
      if (occ.originalDate >= originalDate && occ.chargedCents > 0) {
        await recordBalanceChange(trx, {
          teacherId,
          studentId: series.studentId,
          kind: "lesson_refund",
          deltaCents: occ.chargedCents,
          note: `Cancelled series from ${originalDate}: ${series.title || "Lesson"} (${occ.originalDate})`,
          seriesId,
          occurrenceDate: occ.originalDate,
          now,
        });
      }
    }
    await trx
      .deleteFrom("lesson_occurrences")
      .where("series_id", "=", seriesId)
      .where("original_date", ">=", originalDate)
      .execute();

    await updateSeries(
      seriesId,
      teacherId,
      {
        recurrenceUntil: originalStartAt - 1,
        recurrenceCount: null,
        now,
      },
      trx,
    );
  });
}
