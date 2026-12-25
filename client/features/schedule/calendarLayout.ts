import { addDaysToDate, formatDateKey, zonedDateTimeToUtc, zonedParts } from "@shared/schedule";
import type { CalendarLesson } from "@shared/types";

export const HOUR_HEIGHT = 56; // px per hour
export const DAY_MINUTES = 24 * 60;

export function snapMinutes(minutes: number, step = 15): number {
  return Math.max(0, Math.min(DAY_MINUTES - step, Math.round(minutes / step) * step));
}

export function startOfDayUtc(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone);
  return zonedDateTimeToUtc({ year: p.year, month: p.month, day: p.day, hour: 0, minute: 0, second: 0 }, timeZone);
}

/** Monday-anchored start of week in `timeZone`. */
export function startOfWeekUtc(utcMs: number, timeZone: string): number {
  const p = zonedParts(utcMs, timeZone);
  const mondayOffset = (p.weekday + 6) % 7; // Mon=0 .. Sun=6
  const mon = addDaysToDate(p, -mondayOffset);
  return zonedDateTimeToUtc({ year: mon.year, month: mon.month, day: mon.day, hour: 0, minute: 0, second: 0 }, timeZone);
}

export interface DayColumn {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  startMs: number;
  endMs: number;
}

export function buildWeekDays(anchorUtcMs: number, timeZone: string, count: 1 | 7): DayColumn[] {
  const baseMs = count === 1 ? startOfDayUtc(anchorUtcMs, timeZone) : startOfWeekUtc(anchorUtcMs, timeZone);
  const baseParts = zonedParts(baseMs, timeZone);
  const days: DayColumn[] = [];
  for (let i = 0; i < count; i++) {
    const d = addDaysToDate(baseParts, i);
    const nextD = addDaysToDate(baseParts, i + 1);
    const startMs = zonedDateTimeToUtc(
      { year: d.year, month: d.month, day: d.day, hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    const endMs = zonedDateTimeToUtc(
      { year: nextD.year, month: nextD.month, day: nextD.day, hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    days.push({
      dateKey: formatDateKey(d),
      year: d.year,
      month: d.month,
      day: d.day,
      startMs,
      endMs,
    });
  }
  return days;
}

export interface MonthCell {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  inMonth: boolean;
  startMs: number;
  endMs: number;
}

export function buildMonthGrid(anchorUtcMs: number, timeZone: string): {
  year: number;
  month: number;
  cells: MonthCell[];
} {
  const p = zonedParts(anchorUtcMs, timeZone);
  const firstOfMonth = { year: p.year, month: p.month, day: 1 };
  const firstWeekday = new Date(Date.UTC(p.year, p.month - 1, 1)).getUTCDay();
  const leadDays = (firstWeekday + 6) % 7; // Mon=0 .. Sun=6
  const startDate = addDaysToDate(firstOfMonth, -leadDays);

  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = addDaysToDate(startDate, i);
    const nextD = addDaysToDate(startDate, i + 1);
    const startMs = zonedDateTimeToUtc(
      { year: d.year, month: d.month, day: d.day, hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    const endMs = zonedDateTimeToUtc(
      { year: nextD.year, month: nextD.month, day: nextD.day, hour: 0, minute: 0, second: 0 },
      timeZone,
    );
    cells.push({
      dateKey: formatDateKey(d),
      year: d.year,
      month: d.month,
      day: d.day,
      inMonth: d.year === p.year && d.month === p.month,
      startMs,
      endMs,
    });
  }
  return { year: p.year, month: p.month, cells };
}

export interface PositionedLesson {
  lesson: CalendarLesson;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
}

/**
 * Places overlapping events within `[dayStartMs, dayEndMs)` into non-overlapping side-by-side columns.
 */
export function layoutDayLessons(
  lessons: readonly CalendarLesson[],
  dayStartMs: number,
  dayEndMs: number,
): PositionedLesson[] {
  const dayItems = lessons
    .filter((l) => l.endAt > dayStartMs && l.startAt < dayEndMs)
    .map((lesson) => {
      const clampedStart = Math.max(lesson.startAt, dayStartMs);
      const clampedEnd = Math.min(lesson.endAt, dayEndMs);
      const startMin = (clampedStart - dayStartMs) / 60_000;
      const endMin = Math.max(startMin + 15, (clampedEnd - dayStartMs) / 60_000);
      return { lesson, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  if (dayItems.length === 0) return [];

  // Cluster overlapping intervals into connected components so each cluster gets its own column count.
  const clusters: Array<typeof dayItems> = [];
  let currentCluster: typeof dayItems = [];
  let clusterEnd = -1;

  for (const item of dayItems) {
    if (currentCluster.length === 0 || item.startMin < clusterEnd) {
      currentCluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const result: PositionedLesson[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const placed: Array<{ item: (typeof dayItems)[number]; col: number }> = [];
    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }
    const totalCols = colEnds.length;
    for (const p of placed) {
      result.push({
        lesson: p.item.lesson,
        startMin: p.item.startMin,
        endMin: p.item.endMin,
        col: p.col,
        totalCols,
      });
    }
  }

  return result;
}
