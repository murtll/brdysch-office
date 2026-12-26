import { describe, expect, it } from "vitest";
import type { CalendarLesson } from "@shared/types";
import { buildMonthGrid, buildWeekDays, layoutDayLessons } from "./calendarLayout";

function makeLesson(id: string, startMin: number, durationMin: number, dayStartMs: number): CalendarLesson {
  const startAt = dayStartMs + startMin * 60_000;
  return {
    seriesId: id,
    originalDate: "2026-01-05",
    originalStartAt: startAt,
    startAt,
    endAt: startAt + durationMin * 60_000,
    durationMin,
    priceCents: 150000,
    currency: "RUB",
    viewerRole: "teacher",
    teacherId: "t1",
    teacherName: "Teacher",
    studentId: "s1",
    studentName: "Alice",
    studentColor: "blue",
    studentBalanceCents: 0,
    title: "English",
    notes: "",
    timezone: "UTC",
    recurrenceKind: "none",
    recurrenceWeekdays: [],
    recurrenceUntil: null,
    isRecurring: false,
    isRescheduled: false,
    isOverridden: false,
    status: "scheduled",
    chargedCents: 0,
    chargedAt: null,
  };
}

describe("calendarLayout", () => {
  it("builds a Monday-anchored 7-day week and 42-cell month grid", () => {
    const wed = Date.UTC(2026, 0, 7, 12, 0, 0); // Wed Jan 7 2026
    const week = buildWeekDays(wed, "UTC", 7);
    expect(week).toHaveLength(7);
    expect(week[0]?.dateKey).toBe("2026-01-05"); // Monday
    expect(week[6]?.dateKey).toBe("2026-01-11"); // Sunday

    const month = buildMonthGrid(wed, "UTC");
    expect(month.year).toBe(2026);
    expect(month.month).toBe(1);
    expect(month.cells).toHaveLength(42);
  });

  it("places overlapping events side-by-side without inflating non-overlapping clusters", () => {
    const dayStart = Date.UTC(2026, 0, 5, 0, 0, 0);
    const dayEnd = dayStart + 24 * 3_600_000;
    const items = [
      makeLesson("a", 9 * 60, 60, dayStart),
      makeLesson("b", 9 * 60 + 30, 60, dayStart),
      makeLesson("c", 14 * 60, 60, dayStart),
    ];
    const laid = layoutDayLessons(items, dayStart, dayEnd);
    expect(laid).toHaveLength(3);
    expect(laid[0]?.totalCols).toBe(2);
    expect(laid[1]?.totalCols).toBe(2);
    expect(laid[0]?.col).not.toBe(laid[1]?.col);
    expect(laid[2]?.totalCols).toBe(1);
    expect(laid[2]?.col).toBe(0);
  });
});
