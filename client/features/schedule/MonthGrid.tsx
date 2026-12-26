import { STUDENT_COLOR_META } from "@shared/constants";
import { formatDateKey, zonedDateTimeToUtc, zonedParts } from "@shared/schedule";
import type { CalendarLesson } from "@shared/types";
import { clsx } from "clsx";
import { Check, Plus } from "lucide-react";
import { formatTimeShort } from "@/lib/format";
import { buildMonthGrid } from "./calendarLayout";

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface MonthGridProps {
  anchorMs: number;
  timeZone: string;
  lessons: CalendarLesson[];
  canCreate?: boolean;
  onCreateAt: (startAtMs: number) => void;
  onSelectLesson: (lesson: CalendarLesson) => void;
  onOpenDay: (dayStartMs: number) => void;
}

export function MonthGrid({
  anchorMs,
  timeZone,
  lessons,
  canCreate = true,
  onCreateAt,
  onSelectLesson,
  onOpenDay,
}: MonthGridProps) {
  const { cells } = buildMonthGrid(anchorMs, timeZone);
  const todayKey = formatDateKey(zonedParts(Date.now(), timeZone));

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-line bg-surface">
      <div className="grid grid-cols-7 border-b border-line bg-surface-sunken">
        {WEEKDAY_HEADERS.map((label) => (
          <div
            key={label}
            className="border-r border-line py-2 text-center text-[12px] font-medium text-ink-muted last:border-r-0"
          >
            {label}
          </div>
        ))}
      </div>

      <div className="grid flex-1 grid-cols-7 grid-rows-6">
        {cells.map((cell) => {
          const dayLessons = lessons.filter((l) => l.endAt > cell.startMs && l.startAt < cell.endMs);
          const isToday = cell.dateKey === todayKey;
          const visible = dayLessons.slice(0, 3);
          const extra = dayLessons.length - visible.length;

          return (
            <div
              key={cell.dateKey}
              className={clsx(
                "group flex min-h-[104px] flex-col gap-1 border-b border-r border-line p-1.5 [&:nth-child(7n)]:border-r-0",
                !cell.inMonth && "bg-surface-sunken/70 text-ink-faint",
              )}
            >
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onOpenDay(cell.startMs)}
                  className={clsx(
                    "inline-flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-sm px-1 text-[12px] font-semibold tabular-nums",
                    isToday
                      ? "bg-accent text-white"
                      : cell.inMonth
                        ? "text-ink hover:bg-surface-muted"
                        : "text-ink-faint hover:bg-surface-muted",
                  )}
                >
                  {cell.day}
                </button>
                {canCreate ? (
                <button
                  type="button"
                  aria-label={`Add lesson on ${cell.dateKey}`}
                  onClick={() =>
                    onCreateAt(
                      zonedDateTimeToUtc(
                        { year: cell.year, month: cell.month, day: cell.day, hour: 10, minute: 0, second: 0 },
                        timeZone,
                      ),
                    )
                  }
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded-xs text-ink-muted opacity-0 hover:bg-surface-muted hover:text-ink group-hover:opacity-100"
                >
                  <Plus size={12} />
                </button>
                ) : null}
              </div>

              <div className="flex flex-col gap-0.5 overflow-hidden">
                {visible.map((lesson) => {
                  const meta = STUDENT_COLOR_META[lesson.studentColor];
                  const cancelled = lesson.status === "cancelled";
                  return (
                    <button
                      key={`${lesson.seriesId}:${lesson.originalDate}`}
                      type="button"
                      onClick={() => onSelectLesson(lesson)}
                      className={clsx(
                        "flex w-full cursor-pointer items-center gap-1 rounded-xs px-1.5 py-0.5 text-left text-[11px] leading-tight transition-opacity hover:opacity-85",
                        cancelled && "opacity-55 line-through",
                      )}
                      style={{
                        backgroundColor: meta.softBg,
                        borderLeft: `2.5px solid ${meta.dot}`,
                      }}
                    >
                      <span className="shrink-0 tabular-nums text-ink-muted">
                        {formatTimeShort(lesson.startAt, timeZone)}
                      </span>
                      <span className="truncate font-medium text-ink">
                        {lesson.title || (lesson.viewerRole === "student" ? lesson.teacherName : lesson.studentName)}
                      </span>
                      {lesson.status === "completed" ? (
                        <Check size={10} className="ml-auto shrink-0 text-success" />
                      ) : null}
                    </button>
                  );
                })}
                {extra > 0 ? (
                  <button
                    type="button"
                    onClick={() => onOpenDay(cell.startMs)}
                    className="cursor-pointer px-1 text-left text-[11px] font-medium text-ink-muted hover:text-ink"
                  >
                    +{extra} more
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
