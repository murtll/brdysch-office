import { describe, expect, it } from "vitest";
import {
  expandSeriesOccurrences,
  findDueOccurrences,
  zonedDateTimeToUtc,
  zonedParts,
} from "./schedule";
import type { LessonOccurrenceOverride, LessonSeries, Student } from "./types";

const STUDENT: Pick<Student, "id" | "name" | "color" | "balanceCents"> = {
  id: "stu-1",
  name: "Alice",
  color: "blue",
  balanceCents: 500000,
};

function makeSeries(overrides: Partial<LessonSeries> = {}): LessonSeries {
  return {
    id: "ser-1",
    teacherId: "tch-1",
    studentId: "stu-1",
    title: "English",
    startAt: Date.UTC(2026, 0, 5, 13, 0, 0), // Mon Jan 5 2026 16:00 Europe/Moscow (UTC+3)
    durationMin: 60,
    priceCents: 150000,
    timezone: "Europe/Moscow",
    recurrenceKind: "none",
    recurrenceWeekdays: [],
    recurrenceUntil: null,
    recurrenceCount: null,
    notes: "",
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

describe("schedule recurrence and overrides", () => {
  it("expands multi-weekday weekly recurrence accurately", () => {
    // Mon & Wed at 16:00 MSK starting Mon 2026-01-05
    const series = makeSeries({
      recurrenceKind: "weekly",
      recurrenceWeekdays: [1, 3], // Mon, Wed
    });
    const rangeStart = Date.UTC(2026, 0, 5, 0, 0, 0);
    const rangeEnd = Date.UTC(2026, 0, 19, 0, 0, 0); // 2 weeks
    const items = expandSeriesOccurrences(series, STUDENT, [], rangeStart, rangeEnd);
    expect(items.map((x) => x.originalDate)).toEqual([
      "2026-01-05",
      "2026-01-07",
      "2026-01-12",
      "2026-01-14",
    ]);
  });

  it("expands biweekly recurrence preserving Monday-anchored weeks", () => {
    const series = makeSeries({
      recurrenceKind: "biweekly",
      recurrenceWeekdays: [1, 3],
    });
    const rangeStart = Date.UTC(2026, 0, 5, 0, 0, 0);
    const rangeEnd = Date.UTC(2026, 1, 2, 0, 0, 0);
    const items = expandSeriesOccurrences(series, STUDENT, [], rangeStart, rangeEnd);
    expect(items.map((x) => x.originalDate)).toEqual([
      "2026-01-05",
      "2026-01-07",
      "2026-01-19",
      "2026-01-21",
    ]);
  });

  it("preserves wall-clock hour across DST transitions", () => {
    // America/New_York springs forward on 2026-03-08 (UTC-5 -> UTC-4)
    const startAt = zonedDateTimeToUtc(
      { year: 2026, month: 3, day: 1, hour: 10, minute: 0 },
      "America/New_York",
    );
    const series = makeSeries({
      timezone: "America/New_York",
      startAt,
      recurrenceKind: "weekly",
      recurrenceWeekdays: [0], // Sunday
    });
    const items = expandSeriesOccurrences(
      series,
      STUDENT,
      [],
      Date.UTC(2026, 2, 1, 0, 0, 0),
      Date.UTC(2026, 2, 20, 0, 0, 0),
    );
    expect(items).toHaveLength(3);
    for (const item of items) {
      const local = zonedParts(item.startAt, "America/New_York");
      expect(local.hour).toBe(10);
      expect(local.minute).toBe(0);
    }
  });

  it("clamps monthly recurrence on day 31 to month length", () => {
    const startAt = Date.UTC(2026, 0, 31, 10, 0, 0);
    const series = makeSeries({
      timezone: "UTC",
      startAt,
      recurrenceKind: "monthly",
    });
    const items = expandSeriesOccurrences(
      series,
      STUDENT,
      [],
      Date.UTC(2026, 0, 1, 0, 0, 0),
      Date.UTC(2026, 3, 15, 0, 0, 0),
    );
    expect(items.map((x) => x.originalDate)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]);
  });

  it("includes single-occurrence reschedules moved from outside range into range", () => {
    const series = makeSeries({
      timezone: "UTC",
      startAt: Date.UTC(2026, 0, 5, 10, 0, 0),
      recurrenceKind: "weekly",
      recurrenceWeekdays: [1],
    });
    const movedOverride: LessonOccurrenceOverride = {
      id: "ov-1",
      seriesId: series.id,
      teacherId: series.teacherId,
      originalDate: "2026-01-05",
      status: "scheduled",
      overrideStartAt: Date.UTC(2026, 0, 16, 15, 0, 0), // moved into next week
      overrideDurationMin: 90,
      overridePriceCents: 200000,
      overrideTitle: null,
      overrideNotes: null,
      chargedCents: 0,
      chargedAt: null,
      updatedAt: 0,
    };

    // Query only Jan 12 .. Jan 18
    const items = expandSeriesOccurrences(
      series,
      STUDENT,
      [movedOverride],
      Date.UTC(2026, 0, 12, 0, 0, 0),
      Date.UTC(2026, 0, 18, 0, 0, 0),
    );
    expect(items).toHaveLength(2);
    expect(items[0]?.originalDate).toBe("2026-01-12");
    expect(items[1]?.originalDate).toBe("2026-01-05");
    expect(items[1]?.isRescheduled).toBe(true);
    expect(items[1]?.durationMin).toBe(90);
    expect(items[1]?.priceCents).toBe(200000);
  });

  it("finds due uncharged occurrences and skips cancelled or moved-to-future ones", () => {
    const series = makeSeries({
      timezone: "UTC",
      startAt: Date.UTC(2026, 0, 5, 10, 0, 0),
      recurrenceKind: "weekly",
      recurrenceWeekdays: [1],
    });
    const overrides: LessonOccurrenceOverride[] = [
      {
        id: "ov-1",
        seriesId: series.id,
        teacherId: series.teacherId,
        originalDate: "2026-01-05",
        status: "cancelled",
        overrideStartAt: null,
        overrideDurationMin: null,
        overridePriceCents: null,
        overrideTitle: null,
        overrideNotes: null,
        chargedCents: 0,
        chargedAt: null,
        updatedAt: 0,
      },
      {
        id: "ov-2",
        seriesId: series.id,
        teacherId: series.teacherId,
        originalDate: "2026-01-12",
        status: "scheduled",
        overrideStartAt: Date.UTC(2026, 0, 25, 10, 0, 0), // postponed to future
        overrideDurationMin: null,
        overridePriceCents: null,
        overrideTitle: null,
        overrideNotes: null,
        chargedCents: 0,
        chargedAt: null,
        updatedAt: 0,
      },
    ];

    const nowMs = Date.UTC(2026, 0, 20, 0, 0, 0);
    const due = findDueOccurrences(series, overrides, nowMs);
    expect(due.map((d) => d.originalDate)).toEqual(["2026-01-19"]);
  });
});
