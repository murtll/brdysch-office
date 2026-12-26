import { clsx } from "clsx";
import { Clock } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { controlClass } from "@/components/Field";

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);
const ITEM_HEIGHT = 36;
const VISIBLE_ROWS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ROWS; // 180px
const SPACER_HEIGHT = ITEM_HEIGHT * Math.floor(VISIBLE_ROWS / 2); // 72px

function parseTimeParts(value: string): { hour: number; minuteIndex: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return { hour: 10, minuteIndex: 0 };
  const rawHour = Number(match[1]);
  const rawMin = Number(match[2]);
  const hour = Number.isFinite(rawHour) ? Math.max(0, Math.min(23, rawHour)) : 10;
  const snappedIdx = Number.isFinite(rawMin) ? Math.round(rawMin / 5) % 12 : 0;
  return { hour, minuteIndex: Math.max(0, Math.min(11, snappedIdx)) };
}

function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export interface TimeWheelPickerProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function TimeWheelPicker({ id, value, onChange, disabled = false }: TimeWheelPickerProps) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 184,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourColRef = useRef<HTMLDivElement>(null);
  const minColRef = useRef<HTMLDivElement>(null);
  const hourTimerRef = useRef<number | null>(null);
  const minTimerRef = useRef<number | null>(null);
  const hourLockUntilRef = useRef(0);
  const minLockUntilRef = useRef(0);

  const { hour, minuteIndex } = parseTimeParts(value);
  const minute = MINUTES[minuteIndex] ?? 0;

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popoverHeight = 236;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= popoverHeight + 8 ? rect.bottom + 4 : Math.max(8, rect.top - popoverHeight - 4);
    const width = Math.max(184, rect.width);
    const left = Math.min(window.innerWidth - width - 8, Math.max(8, rect.left));
    setPos({ top, left, width });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open]);

  // Center selected hour and minute immediately when opened.
  useLayoutEffect(() => {
    if (!open) return;
    if (hourColRef.current) {
      hourLockUntilRef.current = performance.now() + 120;
      hourColRef.current.scrollTop = hour * ITEM_HEIGHT;
    }
    if (minColRef.current) {
      minLockUntilRef.current = performance.now() + 120;
      minColRef.current.scrollTop = minuteIndex * ITEM_HEIGHT;
    }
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

  useEffect(() => {
    return () => {
      if (hourTimerRef.current !== null) window.clearTimeout(hourTimerRef.current);
      if (minTimerRef.current !== null) window.clearTimeout(minTimerRef.current);
    };
  }, []);

  const selectHour = (nextHour: number, smooth = true) => {
    onChange(formatTime(nextHour, minute));
    const col = hourColRef.current;
    if (col) {
      hourLockUntilRef.current = performance.now() + 300;
      col.scrollTo({ top: nextHour * ITEM_HEIGHT, behavior: smooth ? "smooth" : "instant" });
    }
  };

  const selectMinuteIndex = (nextIdx: number, smooth = true) => {
    const nextMin = MINUTES[nextIdx] ?? 0;
    onChange(formatTime(hour, nextMin));
    const col = minColRef.current;
    if (col) {
      minLockUntilRef.current = performance.now() + 300;
      col.scrollTo({ top: nextIdx * ITEM_HEIGHT, behavior: smooth ? "smooth" : "instant" });
    }
  };

  const handleHourScroll = () => {
    if (performance.now() < hourLockUntilRef.current) return;
    if (hourTimerRef.current !== null) window.clearTimeout(hourTimerRef.current);
    hourTimerRef.current = window.setTimeout(() => {
      const col = hourColRef.current;
      if (!col) return;
      const idx = Math.max(0, Math.min(HOURS.length - 1, Math.round(col.scrollTop / ITEM_HEIGHT)));
      if (idx !== hour) {
        onChange(formatTime(idx, minute));
      }
      if (Math.abs(col.scrollTop - idx * ITEM_HEIGHT) > 1) {
        hourLockUntilRef.current = performance.now() + 250;
        col.scrollTo({ top: idx * ITEM_HEIGHT, behavior: "smooth" });
      }
    }, 80);
  };

  const handleMinScroll = () => {
    if (performance.now() < minLockUntilRef.current) return;
    if (minTimerRef.current !== null) window.clearTimeout(minTimerRef.current);
    minTimerRef.current = window.setTimeout(() => {
      const col = minColRef.current;
      if (!col) return;
      const idx = Math.max(0, Math.min(MINUTES.length - 1, Math.round(col.scrollTop / ITEM_HEIGHT)));
      if (idx !== minuteIndex) {
        onChange(formatTime(hour, MINUTES[idx] ?? 0));
      }
      if (Math.abs(col.scrollTop - idx * ITEM_HEIGHT) > 1) {
        minLockUntilRef.current = performance.now() + 250;
        col.scrollTo({ top: idx * ITEM_HEIGHT, behavior: "smooth" });
      }
    }, 80);
  };

  return (
    <>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={clsx(
          controlClass,
          "flex cursor-pointer items-center justify-between gap-2 text-left tabular-nums",
          open && "border-accent ring-2 ring-accent/20",
        )}
      >
        <span>{formatTime(hour, minute)}</span>
        <Clock size={14} className="shrink-0 text-ink-muted" />
      </button>

      {open
        ? createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label="Choose start time"
              style={{ top: pos.top, left: pos.left, width: pos.width }}
              className="fixed z-[60] overflow-hidden rounded-md border border-line bg-surface shadow-lg"
            >
              <div className="grid grid-cols-2 border-b border-line bg-surface-sunken px-2 py-1.5 text-center text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                <span>Hours</span>
                <span>Min</span>
              </div>

              <div className="relative grid grid-cols-2" style={{ height: WHEEL_HEIGHT }}>
                {/* Center highlight band */}
                <div
                  aria-hidden="true"
                  style={{ height: ITEM_HEIGHT }}
                  className="pointer-events-none absolute inset-x-2 top-1/2 z-0 -translate-y-1/2 rounded-sm border border-accent/35 bg-accent-soft/60"
                />

                {/* Top & bottom soft fades */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-20 h-10 bg-gradient-to-b from-surface/90 to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-10 bg-gradient-to-t from-surface/90 to-transparent"
                />

                {/* Hours column */}
                <div
                  ref={hourColRef}
                  onScroll={handleHourScroll}
                  aria-label="Hours"
                  className="relative z-10 h-full snap-y snap-mandatory overflow-y-auto border-r border-line/60 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
                  {HOURS.map((h) => {
                    const selected = h === hour;
                    return (
                      <button
                        key={h}
                        type="button"
                        onClick={() => selectHour(h)}
                        style={{ height: ITEM_HEIGHT }}
                        className={clsx(
                          "flex w-full snap-center cursor-pointer items-center justify-center text-sm tabular-nums transition-colors",
                          selected ? "font-semibold text-accent-ink" : "text-ink-soft hover:text-ink",
                        )}
                      >
                        {String(h).padStart(2, "0")}
                      </button>
                    );
                  })}
                  <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
                </div>

                {/* Minutes column (multiples of 5) */}
                <div
                  ref={minColRef}
                  onScroll={handleMinScroll}
                  aria-label="Minutes"
                  className="relative z-10 h-full snap-y snap-mandatory overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
                  {MINUTES.map((m, idx) => {
                    const selected = idx === minuteIndex;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => selectMinuteIndex(idx)}
                        style={{ height: ITEM_HEIGHT }}
                        className={clsx(
                          "flex w-full snap-center cursor-pointer items-center justify-center text-sm tabular-nums transition-colors",
                          selected ? "font-semibold text-accent-ink" : "text-ink-soft hover:text-ink",
                        )}
                      >
                        {String(m).padStart(2, "0")}
                      </button>
                    );
                  })}
                  <div style={{ height: SPACER_HEIGHT }} aria-hidden="true" />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
