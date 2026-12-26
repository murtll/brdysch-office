import { MAX_OCCURRENCES_EXPANSION } from "./constants";
import { DEFAULT_CURRENCY } from "./constants";
import type {
  CalendarLesson,
  CurrencyCode,
  LessonViewerRole,
  LessonOccurrenceOverride,
  LessonSeries,
  Student,
  Weekday,
} from "./types";

export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  weekday: Weekday; // 0..6 (Sun..Sat)
}

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = dtfCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    dtfCache.set(timeZone, fmt);
  }
  return fmt;
}

export function isValidTimeZone(tz: string): boolean {
  if (typeof tz !== "string" || tz.trim() === "") return false;
  try {
    getFormatter(tz);
    return true;
  } catch {
    return false;
  }
}

export function zonedParts(utcMs: number, timeZone: string): ZonedDateParts {
  const parts = getFormatter(timeZone).formatToParts(new Date(utcMs));
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value) % 24;
    else if (part.type === "minute") minute = Number(part.value);
    else if (part.type === "second") second = Number(part.value);
  }
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay() as Weekday;
  return { year, month, day, hour, minute, second, weekday };
}

export function formatDateKey(parts: Pick<ZonedDateParts, "year" | "month" | "day">): string {
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number; weekday: Weekday } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, weekday: check.getUTCDay() as Weekday };
}

export function addDaysToDate(
  date: { year: number; month: number; day: number },
  deltaDays: number,
): { year: number; month: number; day: number; weekday: Weekday } {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    weekday: d.getUTCDay() as Weekday,
  };
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function utcOffsetMs(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - utcMs;
}

/** Converts wall-clock date/time in `timeZone` to UTC epoch ms (DST-safe two-pass). */
export function zonedDateTimeToUtc(
  local: { year: number; month: number; day: number; hour: number; minute: number; second?: number },
  timeZone: string,
): number {
  const second = local.second ?? 0;
  const targetAsUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, second);
  const firstGuess = targetAsUtc - utcOffsetMs(targetAsUtc, timeZone);
  return targetAsUtc - utcOffsetMs(firstGuess, timeZone);
}

/** Epoch day index (days since 1970-01-01) for a civil date. */
function epochDay(date: { year: number; month: number; day: number }): number {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / 86_400_000);
}

/** Monday-anchored week index so Mon..Sun stay in the same week for biweekly schedules. */
function mondayWeekIndex(date: { year: number; month: number; day: number; weekday: Weekday }): number {
  const mondayOffset = (date.weekday + 6) % 7; // Mon=0 .. Sun=6
  return Math.floor((epochDay(date) - mondayOffset) / 7);
}

export interface NominalSlot {
  originalDate: string;
  originalStartAt: number;
}

/**
 * Generates nominal (un-overridden) occurrence slots for a series whose nominal `originalStartAt <= maxNominalMs`.
 * If `minNominalMs` is provided, only slots with `originalStartAt >= minNominalMs` are returned in `slots`,
 * while still counting from `series.startAt` so `recurrenceCount` and `biweekly` alignment remain exact.
 */
export function generateNominalSlots(
  series: Pick<
    LessonSeries,
    "startAt" | "timezone" | "recurrenceKind" | "recurrenceWeekdays" | "recurrenceUntil" | "recurrenceCount"
  >,
  maxNominalMs: number,
  minNominalMs = Number.NEGATIVE_INFINITY,
): NominalSlot[] {
  const effectiveMax =
    series.recurrenceUntil !== null ? Math.min(maxNominalMs, series.recurrenceUntil) : maxNominalMs;
  if (series.startAt > effectiveMax) return [];

  const startLocal = zonedParts(series.startAt, series.timezone);
  const subSecMs = ((series.startAt % 1000) + 1000) % 1000;
  const startDateKey = formatDateKey(startLocal);

  if (series.recurrenceKind === "none") {
    if (series.startAt < minNominalMs) return [];
    return [{ originalDate: startDateKey, originalStartAt: series.startAt }];
  }

  const maxCount = series.recurrenceCount ?? MAX_OCCURRENCES_EXPANSION;
  const slots: NominalSlot[] = [];
  let emitted = 0;

  if (series.recurrenceKind === "monthly") {
    const startTotalMonths = startLocal.year * 12 + (startLocal.month - 1);
    for (let step = 0; step < MAX_OCCURRENCES_EXPANSION && emitted < maxCount; step++) {
      const totalMonths = startTotalMonths + step;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      const day = Math.min(startLocal.day, daysInMonth(year, month));
      const slotMs = zonedDateTimeToUtc(
        { year, month, day, hour: startLocal.hour, minute: startLocal.minute, second: startLocal.second },
        series.timezone,
      ) + subSecMs;
      if (slotMs < series.startAt) continue;
      if (slotMs > effectiveMax) break;
      emitted++;
      if (slotMs >= minNominalMs) {
        slots.push({ originalDate: formatDateKey({ year, month, day }), originalStartAt: slotMs });
      }
    }
    return slots;
  }

  const weekdaysSet = new Set<Weekday>(
    series.recurrenceWeekdays.length > 0 ? series.recurrenceWeekdays : [startLocal.weekday],
  );
  const startWeekIdx = mondayWeekIndex(startLocal);
  const startEpoch = epochDay(startLocal);
  const maxDaySteps =
    Math.min(
      MAX_OCCURRENCES_EXPANSION * 7,
      Math.max(0, Math.ceil((effectiveMax - series.startAt) / 86_400_000)) + 2,
    );

  // Fast-forward day offset when `minNominalMs` is far in the future AND there is no `recurrenceCount`
  // limit to track from the beginning.
  let initialDayStep = 0;
  if (series.recurrenceCount === null && minNominalMs > series.startAt + 3 * 86_400_000) {
    const jumpDays = Math.floor((minNominalMs - series.startAt) / 86_400_000) - 2;
    if (jumpDays > 0) initialDayStep = jumpDays;
  }

  for (let dayOffset = initialDayStep; dayOffset <= maxDaySteps && emitted < maxCount; dayOffset++) {
    const d = addDaysToDate(startLocal, dayOffset);
    if (series.recurrenceKind === "weekly" || series.recurrenceKind === "biweekly") {
      if (!weekdaysSet.has(d.weekday)) continue;
      if (series.recurrenceKind === "biweekly") {
        const weekDiff = mondayWeekIndex(d) - startWeekIdx;
        if (weekDiff % 2 !== 0) continue;
      }
    }
    // Safety against infinite loops if startEpoch shifted.
    if (epochDay(d) < startEpoch) continue;

    const slotMs = zonedDateTimeToUtc(
      {
        year: d.year,
        month: d.month,
        day: d.day,
        hour: startLocal.hour,
        minute: startLocal.minute,
        second: startLocal.second,
      },
      series.timezone,
    ) + subSecMs;
    if (slotMs < series.startAt) continue;
    if (slotMs > effectiveMax) break;
    emitted++;
    if (slotMs >= minNominalMs) {
      slots.push({ originalDate: formatDateKey(d), originalStartAt: slotMs });
    }
  }

  return slots;
}

export interface LessonContext {
  viewerRole?: LessonViewerRole;
  teacherName?: string;
  currency?: CurrencyCode;
}

function buildCalendarLesson(
  series: LessonSeries,
  student: Pick<Student, "id" | "name" | "color" | "balanceCents">,
  originalDate: string,
  originalStartAt: number,
  override: LessonOccurrenceOverride | undefined,
  ctx: LessonContext = {},
): CalendarLesson {
  const startAt = override?.overrideStartAt ?? originalStartAt;
  const durationMin = override?.overrideDurationMin ?? series.durationMin;
  const endAt = startAt + durationMin * 60_000;
  const priceCents = override?.overridePriceCents ?? series.priceCents;
  const title = override?.overrideTitle ?? (series.title || student.name);
  const notes = override?.overrideNotes ?? series.notes;
  const status = override?.status ?? "scheduled";
  const isRescheduled =
    override !== undefined && override.overrideStartAt !== null && override.overrideStartAt !== originalStartAt;
  const isOverridden =
    override !== undefined &&
    (override.overrideStartAt !== null ||
      override.overrideDurationMin !== null ||
      override.overridePriceCents !== null ||
      override.overrideTitle !== null ||
      override.overrideNotes !== null ||
      override.status === "cancelled");

  return {
    seriesId: series.id,
    originalDate,
    originalStartAt,
    startAt,
    endAt,
    durationMin,
    priceCents,
    currency: ctx.currency ?? DEFAULT_CURRENCY,
    viewerRole: ctx.viewerRole ?? "teacher",
    teacherId: series.teacherId,
    teacherName: ctx.teacherName ?? "",
    studentId: student.id,
    studentName: student.name,
    studentColor: student.color,
    studentBalanceCents: student.balanceCents,
    title,
    notes,
    timezone: series.timezone,
    recurrenceKind: series.recurrenceKind,
    recurrenceWeekdays: series.recurrenceWeekdays,
    recurrenceUntil: series.recurrenceUntil,
    isRecurring: series.recurrenceKind !== "none",
    isRescheduled,
    isOverridden,
    status,
    chargedCents: override?.chargedCents ?? 0,
    chargedAt: override?.chargedAt ?? null,
  };
}

/**
 * Expands a series + its overrides into CalendarLesson items intersecting `[rangeStartMs, rangeEndMs)`.
 * Includes occurrences nominally outside the window whose `overrideStartAt` moved them inside.
 */
export function expandSeriesOccurrences(
  series: LessonSeries,
  student: Pick<Student, "id" | "name" | "color" | "balanceCents">,
  overrides: readonly LessonOccurrenceOverride[],
  rangeStartMs: number,
  rangeEndMs: number,
  ctx: LessonContext = {},
): CalendarLesson[] {
  const overrideMap = new Map<string, LessonOccurrenceOverride>();
  for (const ov of overrides) {
    overrideMap.set(ov.originalDate, ov);
  }

  // Look back by max possible duration (8h) + 1 day for TZ margin so overlapping events at rangeStart are captured.
  const lookbackMs = rangeStartMs - 36 * 3_600_000;
  const lookaheadMs = rangeEndMs + 24 * 3_600_000;
  const nominalSlots = generateNominalSlots(series, lookaheadMs, lookbackMs);

  const seenDates = new Set<string>();
  const lessons: CalendarLesson[] = [];

  for (const slot of nominalSlots) {
    seenDates.add(slot.originalDate);
    const ov = overrideMap.get(slot.originalDate);
    const lesson = buildCalendarLesson(series, student, slot.originalDate, slot.originalStartAt, ov, ctx);
    if (lesson.endAt > rangeStartMs && lesson.startAt < rangeEndMs) {
      lessons.push(lesson);
    }
  }

  // Also include any override from outside the nominal window whose overridden time falls into the window.
  const startLocal = zonedParts(series.startAt, series.timezone);
  for (const ov of overrides) {
    if (seenDates.has(ov.originalDate)) continue;
    if (ov.overrideStartAt === null) continue;
    const dur = ov.overrideDurationMin ?? series.durationMin;
    const ovEnd = ov.overrideStartAt + dur * 60_000;
    if (ovEnd <= rangeStartMs || ov.overrideStartAt >= rangeEndMs) continue;
    const parsedDate = parseDateKey(ov.originalDate);
    const originalStartAt = parsedDate
      ? zonedDateTimeToUtc(
          {
            year: parsedDate.year,
            month: parsedDate.month,
            day: parsedDate.day,
            hour: startLocal.hour,
            minute: startLocal.minute,
            second: startLocal.second,
          },
          series.timezone,
        )
      : ov.overrideStartAt;
    lessons.push(buildCalendarLesson(series, student, ov.originalDate, originalStartAt, ov, ctx));
  }

  lessons.sort((a, b) => a.startAt - b.startAt);
  return lessons;
}

export interface DueOccurrence {
  originalDate: string;
  originalStartAt: number;
  startAt: number;
  endAt: number;
  durationMin: number;
  priceCents: number;
  override: LessonOccurrenceOverride | null;
}

/**
 * Finds all scheduled, uncharged occurrences of `series` whose effective `endAt <= nowMs`.
 */
export function findDueOccurrences(
  series: LessonSeries,
  overrides: readonly LessonOccurrenceOverride[],
  nowMs: number,
): DueOccurrence[] {
  const overrideMap = new Map<string, LessonOccurrenceOverride>();
  for (const ov of overrides) {
    overrideMap.set(ov.originalDate, ov);
  }

  const nominalSlots = generateNominalSlots(series, nowMs);
  const seenDates = new Set<string>();
  const due: DueOccurrence[] = [];

  for (const slot of nominalSlots) {
    seenDates.add(slot.originalDate);
    const ov = overrideMap.get(slot.originalDate) ?? null;
    if (ov !== null && (ov.status !== "scheduled" || ov.chargedAt !== null)) continue;
    const startAt = ov?.overrideStartAt ?? slot.originalStartAt;
    const durationMin = ov?.overrideDurationMin ?? series.durationMin;
    const endAt = startAt + durationMin * 60_000;
    if (endAt > nowMs) continue;
    const priceCents = ov?.overridePriceCents ?? series.priceCents;
    due.push({
      originalDate: slot.originalDate,
      originalStartAt: slot.originalStartAt,
      startAt,
      endAt,
      durationMin,
      priceCents,
      override: ov,
    });
  }

  // Also check overrides whose nominal date was > nowMs, but they were rescheduled earlier to <= nowMs.
  const startLocal = zonedParts(series.startAt, series.timezone);
  for (const ov of overrides) {
    if (seenDates.has(ov.originalDate)) continue;
    if (ov.status !== "scheduled" || ov.chargedAt !== null || ov.overrideStartAt === null) continue;
    const durationMin = ov.overrideDurationMin ?? series.durationMin;
    const endAt = ov.overrideStartAt + durationMin * 60_000;
    if (endAt > nowMs) continue;
    const parsed = parseDateKey(ov.originalDate);
    const originalStartAt = parsed
      ? zonedDateTimeToUtc(
          {
            year: parsed.year,
            month: parsed.month,
            day: parsed.day,
            hour: startLocal.hour,
            minute: startLocal.minute,
            second: startLocal.second,
          },
          series.timezone,
        )
      : ov.overrideStartAt;
    due.push({
      originalDate: ov.originalDate,
      originalStartAt,
      startAt: ov.overrideStartAt,
      endAt,
      durationMin,
      priceCents: ov.overridePriceCents ?? series.priceCents,
      override: ov,
    });
  }

  due.sort((a, b) => a.startAt - b.startAt);
  return due;
}
