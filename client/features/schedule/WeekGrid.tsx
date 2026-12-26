import { STUDENT_COLOR_META } from "@shared/constants";
import { formatMoney } from "@shared/money";
import { formatDateKey, zonedDateTimeToUtc, zonedParts } from "@shared/schedule";
import type { CalendarLesson, CurrencyCode } from "@shared/types";
import { clsx } from "clsx";
import { Check, GraduationCap, Repeat } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { formatTimeShort } from "@/lib/format";
import {
  DAY_MINUTES,
  HOUR_HEIGHT,
  buildWeekDays,
  layoutDayLessons,
  snapMinutes,
  type DayColumn,
} from "./calendarLayout";

const HOURS = Array.from({ length: 24 }, (_, i) => i);

export interface WeekGridProps {
  mode: "day" | "week";
  anchorMs: number;
  timeZone: string;
  currency: CurrencyCode;
  lessons: CalendarLesson[];
  disabled?: boolean;
  canCreate?: boolean;
  onCreateAt: (startAtMs: number) => void;
  onSelectLesson: (lesson: CalendarLesson) => void;
  onQuickReschedule: (lesson: CalendarLesson, nextStartAt: number, nextDurationMin: number) => void;
}

interface DragState {
  lesson: CalendarLesson;
  kind: "move" | "resize";
  originX: number;
  originY: number;
  originDayIdx: number;
  originStartMin: number;
  originDurationMin: number;
  currentDayIdx: number;
  currentStartMin: number;
  currentDurationMin: number;
  moved: boolean;
}

function weekdayShortLabel(day: DayColumn): string {
  const d = new Date(Date.UTC(day.year, day.month - 1, day.day));
  return d.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });
}

export function WeekGrid({
  mode,
  anchorMs,
  timeZone,
  currency,
  lessons,
  disabled = false,
  canCreate = true,
  onCreateAt,
  onSelectLesson,
  onQuickReschedule,
}: WeekGridProps) {
  const days = useMemo(
    () => buildWeekDays(anchorMs, timeZone, mode === "day" ? 1 : 7),
    [anchorMs, timeZone, mode],
  );
  const todayKey = formatDateKey(zonedParts(Date.now(), timeZone));
  const scrollRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  // Prevents the trailing browser `click` event after a drag-drop from triggering slot creation.
  const suppressClickRef = useRef(false);

  const daysRef = useRef(days);
  daysRef.current = days;
  const timeZoneRef = useRef(timeZone);
  timeZoneRef.current = timeZone;
  const onSelectLessonRef = useRef(onSelectLesson);
  onSelectLessonRef.current = onSelectLesson;
  const onQuickRescheduleRef = useRef(onQuickReschedule);
  onQuickRescheduleRef.current = onQuickReschedule;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = 8 * HOUR_HEIGHT - 16;
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) return;

    const onPointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const dx = e.clientX - current.originX;
      const dy = e.clientY - current.originY;
      const moved = current.moved || Math.hypot(dx, dy) > 4;
      const currentDays = daysRef.current;

      if (current.kind === "move") {
        const colRect = columnsRef.current?.getBoundingClientRect();
        let nextDayIdx = current.originDayIdx;
        if (colRect && currentDays.length > 1) {
          const colWidth = colRect.width / currentDays.length;
          const relX = Math.max(0, Math.min(colRect.width - 1, e.clientX - colRect.left));
          nextDayIdx = Math.floor(relX / colWidth);
        }
        const maxStart = DAY_MINUTES - current.originDurationMin;
        const rawStart = current.originStartMin + Math.round((dy / HOUR_HEIGHT) * 60);
        const nextStartMin = Math.max(0, Math.min(maxStart, Math.round(rawStart / 15) * 15));
        setDrag({
          ...current,
          moved,
          currentDayIdx: nextDayIdx,
          currentStartMin: nextStartMin,
        });
      } else {
        const rawDur = current.originDurationMin + Math.round((dy / HOUR_HEIGHT) * 60);
        const snappedDur = Math.max(15, Math.min(480, Math.round(rawDur / 15) * 15));
        setDrag({
          ...current,
          moved,
          currentDurationMin: snappedDur,
        });
      }
    };

    const onPointerUp = () => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current) return;
      if (!current.moved) {
        onSelectLessonRef.current(current.lesson);
        return;
      }
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);

      const targetDay = daysRef.current[current.currentDayIdx];
      if (!targetDay) return;
      const hour = Math.floor(current.currentStartMin / 60);
      const minute = current.currentStartMin % 60;
      const nextStartAt = zonedDateTimeToUtc(
        { year: targetDay.year, month: targetDay.month, day: targetDay.day, hour, minute, second: 0 },
        timeZoneRef.current,
      );
      if (nextStartAt !== current.lesson.startAt || current.currentDurationMin !== current.lesson.durationMin) {
        onQuickRescheduleRef.current(current.lesson, nextStartAt, current.currentDurationMin);
      }
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [isDragging]);

  const nowParts = zonedParts(nowMs, timeZone);
  const nowMin = nowParts.hour * 60 + nowParts.minute;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-md border border-line bg-surface">
      {/* Header row */}
      <div className="flex border-b border-line bg-surface">
        <div className="w-14 shrink-0 border-r border-line" />
        <div className={clsx("grid flex-1", mode === "day" ? "grid-cols-1" : "grid-cols-7")}>
          {days.map((day) => {
            const isToday = day.dateKey === todayKey;
            return (
              <div
                key={day.dateKey}
                className="flex items-center justify-center gap-1.5 border-r border-line py-2.5 last:border-r-0"
              >
                <span className="text-[12px] font-medium text-ink-muted">{weekdayShortLabel(day)}</span>
                <span
                  className={clsx(
                    "inline-flex h-6 min-w-6 items-center justify-center rounded-sm px-1 text-[13px] font-semibold tabular-nums",
                    isToday ? "bg-accent text-white" : "text-ink",
                  )}
                >
                  {day.day}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable time grid */}
      <div ref={scrollRef} className="relative flex-1 overflow-y-auto select-none">
        <div className="flex" style={{ height: 24 * HOUR_HEIGHT }}>
          {/* Time gutter */}
          <div className="relative w-14 shrink-0 border-r border-line bg-surface-sunken">
            {HOURS.map((h) => (
              <div
                key={h}
                className="relative border-b border-line/60 pr-2 text-right text-[11px] tabular-nums text-ink-faint"
                style={{ height: HOUR_HEIGHT }}
              >
                {h > 0 ? (
                  <span className="relative -top-2">{`${String(h).padStart(2, "0")}:00`}</span>
                ) : null}
              </div>
            ))}
          </div>

          {/* Day columns */}
          <div
            ref={columnsRef}
            className={clsx("relative grid flex-1", mode === "day" ? "grid-cols-1" : "grid-cols-7")}
          >
            {days.map((day, dayIdx) => {
              const positioned = layoutDayLessons(lessons, day.startMs, day.endMs);
              const isToday = day.dateKey === todayKey;

              return (
                <div
                  key={day.dateKey}
                  className="relative border-r border-line last:border-r-0"
                  onClick={(e) => {
                    if (!canCreate || disabled || dragRef.current || suppressClickRef.current) return;
                    const rect = e.currentTarget.getBoundingClientRect();
                    const y = Math.max(0, e.clientY - rect.top);
                    const rawMin = Math.floor((y / HOUR_HEIGHT) * 60);
                    const snapped = snapMinutes(rawMin, 30);
                    const hour = Math.floor(snapped / 60);
                    const minute = snapped % 60;
                    const slotStart = zonedDateTimeToUtc(
                      { year: day.year, month: day.month, day: day.day, hour, minute, second: 0 },
                      timeZone,
                    );
                    onCreateAt(slotStart);
                  }}
                >
                  {/* Hour slot backgrounds */}
                  {HOURS.map((h) => (
                    <div
                      key={h}
                      className={clsx("border-b border-line/60", canCreate && "hover:bg-surface-sunken/70")}
                      style={{ height: HOUR_HEIGHT }}
                    />
                  ))}

                  {/* Current time line */}
                  {isToday ? (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                      style={{ top: (nowMin / 60) * HOUR_HEIGHT }}
                    >
                      <span className="-ml-1 h-2 w-2 rounded-pill bg-danger" />
                      <span className="h-[1.5px] flex-1 bg-danger" />
                    </div>
                  ) : null}

                  {/* Lesson blocks */}
                  {positioned.map((item) => {
                    const { lesson } = item;
                    const isDragged =
                      drag !== null &&
                      drag.moved &&
                      drag.lesson.seriesId === lesson.seriesId &&
                      drag.lesson.originalDate === lesson.originalDate;
                    const colorMeta = STUDENT_COLOR_META[lesson.studentColor];
                    const top = (item.startMin / 60) * HOUR_HEIGHT;
                    const height = Math.max(22, ((item.endMin - item.startMin) / 60) * HOUR_HEIGHT - 2);
                    const widthPct = 100 / item.totalCols;
                    const leftPct = item.col * widthPct;
                    const cancelled = lesson.status === "cancelled";
                    const editable = lesson.viewerRole === "teacher";

                    return (
                      <div
                        key={`${lesson.seriesId}:${lesson.originalDate}`}
                        onClick={(e) => e.stopPropagation()}
                        onPointerDown={(e) => {
                          if (disabled || e.button !== 0) return;
                          if (!editable) {
                            e.stopPropagation();
                            onSelectLessonRef.current(lesson);
                            return;
                          }
                          e.stopPropagation();
                          setDrag({
                            lesson,
                            kind: "move",
                            originX: e.clientX,
                            originY: e.clientY,
                            originDayIdx: dayIdx,
                            originStartMin: Math.round(item.startMin),
                            originDurationMin: lesson.durationMin,
                            currentDayIdx: dayIdx,
                            currentStartMin: Math.round(item.startMin),
                            currentDurationMin: lesson.durationMin,
                            moved: false,
                          });
                        }}
                        className={clsx(
                          "group absolute z-10 flex cursor-pointer flex-col overflow-hidden rounded-sm border px-1.5 py-1 text-left transition-opacity",
                          isDragged && "opacity-35",
                          cancelled && "opacity-55",
                        )}
                        style={{
                          top: top + 1,
                          height,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                          backgroundColor: colorMeta.softBg,
                          borderColor: colorMeta.border,
                          borderLeftWidth: 3,
                          borderLeftColor: colorMeta.dot,
                        }}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span
                            className={clsx(
                              "truncate text-[12px] font-semibold leading-tight text-ink",
                              cancelled && "line-through",
                            )}
                          >
                            {lesson.title || (lesson.viewerRole === "student" ? lesson.teacherName : lesson.studentName)}
                          </span>
                          <span className="flex shrink-0 items-center gap-0.5 text-ink-muted">
                            {lesson.viewerRole === "student" ? <GraduationCap size={11} /> : null}
                            {lesson.isRecurring ? <Repeat size={11} /> : null}
                            {lesson.status === "completed" ? (
                              <Check size={12} className="text-success" />
                            ) : null}
                          </span>
                        </div>
                        {height >= 38 ? (
                          <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] leading-tight text-ink-soft">
                            <span className="truncate tabular-nums">
                              {formatTimeShort(lesson.startAt, timeZone)}
                              {lesson.viewerRole === "student"
                                ? (lesson.teacherName ? ` · ${lesson.teacherName}` : "")
                                : (lesson.title && lesson.title !== lesson.studentName ? ` · ${lesson.studentName}` : "")}
                            </span>
                            <span className="shrink-0 font-medium tabular-nums">
                              {formatMoney(lesson.priceCents, lesson.currency || currency)}
                            </span>
                          </div>
                        ) : null}

                        {/* Resize handle */}
                        {editable ? (
                        <div
                          onPointerDown={(e) => {
                            if (disabled || e.button !== 0) return;
                            e.stopPropagation();
                            setDrag({
                              lesson,
                              kind: "resize",
                              originX: e.clientX,
                              originY: e.clientY,
                              originDayIdx: dayIdx,
                              originStartMin: Math.round(item.startMin),
                              originDurationMin: lesson.durationMin,
                              currentDayIdx: dayIdx,
                              currentStartMin: Math.round(item.startMin),
                              currentDurationMin: lesson.durationMin,
                              moved: false,
                            });
                          }}
                          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize opacity-0 group-hover:opacity-100"
                        />
                        ) : null}
                      </div>
                    );
                  })}

                  {/* Drag ghost preview */}
                  {drag && drag.moved && drag.currentDayIdx === dayIdx ? (
                    <div
                      className="pointer-events-none absolute inset-x-1 z-30 rounded-sm border border-accent bg-accent-soft/85 px-2 py-1 text-[12px] font-medium text-accent-ink shadow-md"
                      style={{
                        top: (drag.currentStartMin / 60) * HOUR_HEIGHT + 1,
                        height: Math.max(22, (drag.currentDurationMin / 60) * HOUR_HEIGHT - 2),
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="truncate">{drag.lesson.title || drag.lesson.studentName}</span>
                        <span className="tabular-nums text-[11px]">
                          {`${String(Math.floor(drag.currentStartMin / 60)).padStart(2, "0")}:${String(
                            drag.currentStartMin % 60,
                          ).padStart(2, "0")}`}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
