import { addDaysToDate, formatDateKey, parseDateKey, zonedParts } from "@shared/schedule";
import { clsx } from "clsx";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { controlClass } from "@/components/Field";

const WEEKDAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const MONTH_SHORT_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_LONG_LABELS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function getTodayKey(timeZone?: string): string {
  if (timeZone) {
    return formatDateKey(zonedParts(Date.now(), timeZone));
  }
  const now = new Date();
  return formatDateKey({
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

function formatTriggerDate(dateKey: string): string | null {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return null;
  const monthLabel = MONTH_SHORT_LABELS[parsed.month - 1] ?? "";
  return `${monthLabel} ${parsed.day}, ${parsed.year}`;
}

export interface DatePickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  minDate?: string;
  maxDate?: string;
  defaultViewDate?: string;
  timeZone?: string;
  className?: string;
  "aria-label"?: string;
}

export function DatePicker({
  id,
  value,
  onChange,
  placeholder = "Select date",
  disabled = false,
  clearable = false,
  minDate,
  maxDate,
  defaultViewDate,
  timeZone,
  className,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"days" | "months">("days");
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 268,
  });

  const todayKey = getTodayKey(timeZone);
  const initialDate = parseDateKey(value) ?? parseDateKey(defaultViewDate ?? "") ?? parseDateKey(todayKey)!;
  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const parsedMin = minDate ? parseDateKey(minDate) : null;
  const parsedMax = maxDate ? parseDateKey(maxDate) : null;

  const isDateDisabled = (dateKey: string) => {
    if (minDate && parseDateKey(minDate) && dateKey < minDate) return true;
    if (maxDate && parseDateKey(maxDate) && dateKey > maxDate) return true;
    return false;
  };

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popoverHeight = 318;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popoverHeight + 8 ? rect.bottom + 4 : Math.max(8, rect.top - popoverHeight - 4);
    const width = Math.max(268, rect.width);
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
    setPos({ top, left, width });
  };

  useLayoutEffect(() => {
    if (!open) return;
    const target = parseDateKey(value) ?? parseDateKey(defaultViewDate ?? "") ?? parseDateKey(todayKey)!;
    setViewYear(target.year);
    setViewMonth(target.month);
    setMode("days");
    updatePosition();
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return;
      setOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const onWindowScrollOrResize = (e: Event) => {
      if (popoverRef.current && e.target instanceof Node && popoverRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onWindowScrollOrResize);
    window.addEventListener("scroll", onWindowScrollOrResize, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onWindowScrollOrResize);
      window.removeEventListener("scroll", onWindowScrollOrResize, true);
    };
  }, [open]);

  const cells = useMemo(() => {
    const first = { year: viewYear, month: viewMonth, day: 1 };
    const firstWeekday = new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay();
    const leadDays = (firstWeekday + 6) % 7; // Mon=0..Sun=6
    const startDate = addDaysToDate(first, -leadDays);
    return Array.from({ length: 42 }, (_, idx) => {
      const d = addDaysToDate(startDate, idx);
      const dateKey = formatDateKey(d);
      return {
        dateKey,
        day: d.day,
        inMonth: d.year === viewYear && d.month === viewMonth,
      };
    });
  }, [viewYear, viewMonth]);

  const stepMonth = (delta: number) => {
    const total = viewYear * 12 + (viewMonth - 1) + delta;
    setViewYear(Math.floor(total / 12));
    setViewMonth((((total % 12) + 12) % 12) + 1);
  };

  const selectDate = (dateKey: string) => {
    if (isDateDisabled(dateKey)) return;
    onChange(dateKey);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleDayKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, dateKey: string) => {
    let delta = 0;
    if (e.key === "ArrowLeft") delta = -1;
    else if (e.key === "ArrowRight") delta = 1;
    else if (e.key === "ArrowUp") delta = -7;
    else if (e.key === "ArrowDown") delta = 7;
    else return;

    e.preventDefault();
    const parsed = parseDateKey(dateKey);
    if (!parsed) return;
    const next = addDaysToDate(parsed, delta);
    const nextKey = formatDateKey(next);
    if (next.year !== viewYear || next.month !== viewMonth) {
      setViewYear(next.year);
      setViewMonth(next.month);
    }
    requestAnimationFrame(() => {
      const btn = popoverRef.current?.querySelector<HTMLButtonElement>(`[data-date="${nextKey}"]`);
      btn?.focus();
    });
  };

  const formatted = formatTriggerDate(value);
  const todayDisabled = isDateDisabled(todayKey);

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          controlClass,
          "flex cursor-pointer items-center justify-between gap-2 text-left tabular-nums",
          open && "border-accent ring-2 ring-accent/20",
          className,
        )}
      >
        <span className={clsx("truncate", !formatted && "text-ink-faint")}>
          {formatted ?? placeholder}
        </span>
        <Calendar size={14} className="shrink-0 text-ink-muted" />
      </button>

      {open
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={ariaLabel ?? "Choose date"}
              style={{ top: pos.top, left: pos.left, width: pos.width }}
              className="fixed z-[60] overflow-hidden rounded-md border border-line bg-surface shadow-lg"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-line bg-surface-sunken px-2 py-1.5">
                <button
                  type="button"
                  aria-label={mode === "days" ? "Previous month" : "Previous year"}
                  onClick={() => (mode === "days" ? stepMonth(-1) : setViewYear((y) => y - 1))}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <ChevronLeft size={14} />
                </button>

                <button
                  type="button"
                  onClick={() => setMode((m) => (m === "days" ? "months" : "days"))}
                  className="cursor-pointer rounded-sm px-2 py-1 text-[13px] font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  {mode === "days" ? `${MONTH_LONG_LABELS[viewMonth - 1]} ${viewYear}` : String(viewYear)}
                </button>

                <button
                  type="button"
                  aria-label={mode === "days" ? "Next month" : "Next year"}
                  onClick={() => (mode === "days" ? stepMonth(1) : setViewYear((y) => y + 1))}
                  className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-sm text-ink-soft transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <ChevronRight size={14} />
                </button>
              </div>

              {mode === "days" ? (
                <div className="p-2">
                  <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    {WEEKDAY_LABELS.map((label) => (
                      <span key={label} className="py-1">
                        {label}
                      </span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-0.5">
                    {cells.map((cell) => {
                      const selected = cell.dateKey === value;
                      const isToday = cell.dateKey === todayKey;
                      const cellDisabled = isDateDisabled(cell.dateKey);
                      return (
                        <button
                          key={cell.dateKey}
                          type="button"
                          data-date={cell.dateKey}
                          disabled={cellDisabled}
                          aria-selected={selected}
                          onClick={() => selectDate(cell.dateKey)}
                          onKeyDown={(e) => handleDayKeyDown(e, cell.dateKey)}
                          className={clsx(
                            "flex h-8 w-full items-center justify-center rounded-sm text-[13px] tabular-nums transition-colors",
                            cellDisabled
                              ? "cursor-not-allowed text-ink-faint opacity-35"
                              : selected
                                ? "cursor-pointer bg-accent font-semibold text-white"
                                : isToday
                                  ? "cursor-pointer border border-accent/40 bg-accent-soft/60 font-semibold text-accent-ink hover:bg-accent-soft"
                                  : cell.inMonth
                                    ? "cursor-pointer text-ink hover:bg-surface-muted"
                                    : "cursor-pointer text-ink-faint hover:bg-surface-muted hover:text-ink-muted",
                          )}
                        >
                          {cell.day}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 p-2.5">
                  {MONTH_SHORT_LABELS.map((label, idx) => {
                    const m = idx + 1;
                    const isCurrentView = m === viewMonth;
                    const monthDisabled =
                      (parsedMin !== null &&
                        (viewYear < parsedMin.year || (viewYear === parsedMin.year && m < parsedMin.month))) ||
                      (parsedMax !== null &&
                        (viewYear > parsedMax.year || (viewYear === parsedMax.year && m > parsedMax.month)));
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={monthDisabled}
                        onClick={() => {
                          setViewMonth(m);
                          setMode("days");
                        }}
                        className={clsx(
                          "h-9 rounded-sm text-[13px] transition-colors",
                          monthDisabled
                            ? "cursor-not-allowed text-ink-faint opacity-35"
                            : isCurrentView
                              ? "cursor-pointer border border-accent/40 bg-accent-soft/60 font-semibold text-accent-ink"
                              : "cursor-pointer text-ink-soft hover:bg-surface-muted hover:text-ink",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Footer */}
              <div className="flex items-center justify-between border-t border-line bg-surface-sunken px-2.5 py-1.5">
                <button
                  type="button"
                  disabled={todayDisabled}
                  onClick={() => selectDate(todayKey)}
                  className={clsx(
                    "text-[12px] font-medium",
                    todayDisabled
                      ? "cursor-not-allowed text-ink-faint opacity-50"
                      : "cursor-pointer text-accent hover:underline",
                  )}
                >
                  Today
                </button>
                {clearable && value ? (
                  <button
                    type="button"
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className="cursor-pointer text-[12px] font-medium text-ink-muted hover:text-ink"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
