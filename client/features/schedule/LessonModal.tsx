import { RECURRENCE_LABELS, STUDENT_COLOR_META } from "@shared/constants";
import { calcLessonPriceCents, centsToInputValue, formatMoney, parseMoneyToCents } from "@shared/money";
import { formatDateKey, parseDateKey, zonedDateTimeToUtc, zonedParts } from "@shared/schedule";
import type {
  CalendarLesson,
  CurrencyCode,
  EditScope,
  RecurrenceKind,
  Student,
  Weekday,
} from "@shared/types";
import { clsx } from "clsx";
import { useEffect, useState, type FormEvent } from "react";
import { describeApiError } from "@/api/client";
import { createLesson, updateLesson } from "@/api/schedule";
import { Button } from "@/components/Button";
import { DatePicker } from "@/components/DatePicker";
import { Field, Input, Select, TextArea } from "@/components/Field";
import { Modal } from "@/components/Modal";
import { TimeWheelPicker } from "./TimeWheelPicker";

const WEEKDAY_BUTTONS: { day: Weekday; label: string }[] = [
  { day: 1, label: "Mon" },
  { day: 2, label: "Tue" },
  { day: 3, label: "Wed" },
  { day: 4, label: "Thu" },
  { day: 5, label: "Fri" },
  { day: 6, label: "Sat" },
  { day: 0, label: "Sun" },
];

const DURATION_PRESETS = [30, 45, 60, 90, 120];

function snapTimestampTo5Min(ms: number): number {
  const step = 5 * 60_000;
  return Math.round(ms / step) * step;
}

export interface LessonModalProps {
  open: boolean;
  /** When set, edits an existing lesson; when null, creates a new one. */
  lesson: CalendarLesson | null;
  /** Default start timestamp (UTC ms) when creating a new lesson. */
  initialStartAt?: number;
  /** Optional preselected student when creating. */
  initialStudentId?: string;
  students: Student[];
  currency: CurrencyCode;
  timeZone: string;
  onClose: () => void;
  onSaved: () => void;
}

export function LessonModal({
  open,
  lesson,
  initialStartAt,
  initialStudentId,
  students,
  currency,
  timeZone,
  onClose,
  onSaved,
}: LessonModalProps) {
  const isEdit = lesson !== null;
  const activeStudents = students.filter((s) => s.archivedAt === null || s.id === lesson?.studentId);

  const [studentId, setStudentId] = useState("");
  const [title, setTitle] = useState("");
  const [dateStr, setDateStr] = useState("");
  const [timeStr, setTimeStr] = useState("10:00");
  const [durationStr, setDurationStr] = useState("60");
  const [hourlyRateRaw, setHourlyRateRaw] = useState("0");
  const [rateEditedManually, setRateEditedManually] = useState(false);
  const [recurrenceKind, setRecurrenceKind] = useState<RecurrenceKind>("none");
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [untilDateStr, setUntilDateStr] = useState("");
  const [notes, setNotes] = useState("");
  const [scope, setScope] = useState<EditScope>("single");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedStudent = activeStudents.find((s) => s.id === studentId) ?? null;

  const resolveHourlyRateCents = (stu: Student | null, targetLesson: CalendarLesson | null): number => {
    if (!targetLesson) {
      return stu?.defaultRateCents ?? 0;
    }
    if (
      stu &&
      stu.defaultRateCents > 0 &&
      targetLesson.priceCents === calcLessonPriceCents(stu.defaultRateCents, targetLesson.durationMin)
    ) {
      return stu.defaultRateCents;
    }
    if (targetLesson.durationMin > 0) {
      return Math.round((targetLesson.priceCents * 60) / targetLesson.durationMin);
    }
    return stu?.defaultRateCents ?? 0;
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setRateEditedManually(false);

    if (lesson) {
      const snappedMs = snapTimestampTo5Min(lesson.startAt);
      const p = zonedParts(snappedMs, timeZone);
      const stu = activeStudents.find((s) => s.id === lesson.studentId) ?? null;
      const initialRateCents = resolveHourlyRateCents(stu, lesson);
      setStudentId(lesson.studentId);
      setTitle(lesson.title === lesson.studentName ? "" : lesson.title);
      setDateStr(formatDateKey(p));
      setTimeStr(`${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`);
      setDurationStr(String(lesson.durationMin));
      setHourlyRateRaw(initialRateCents > 0 ? centsToInputValue(initialRateCents) : "0");
      setRecurrenceKind(lesson.recurrenceKind);
      setWeekdays(lesson.recurrenceWeekdays.length > 0 ? lesson.recurrenceWeekdays : [p.weekday]);
      setUntilDateStr(lesson.recurrenceUntil ? formatDateKey(zonedParts(lesson.recurrenceUntil, timeZone)) : "");
      setNotes(lesson.notes);
      setScope("single");
    } else {
      const firstStudent =
        activeStudents.find((s) => s.id === initialStudentId) ?? activeStudents[0] ?? null;
      const startMs = snapTimestampTo5Min(initialStartAt ?? Date.now());
      const p = zonedParts(startMs, timeZone);
      const initialDuration = 60;
      const rate = firstStudent?.defaultRateCents ?? 0;
      setStudentId(firstStudent?.id ?? "");
      setTitle("");
      setDateStr(formatDateKey(p));
      setTimeStr(`${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`);
      setDurationStr(String(initialDuration));
      setHourlyRateRaw(rate > 0 ? centsToInputValue(rate) : "0");
      setRecurrenceKind("none");
      setWeekdays([p.weekday]);
      setUntilDateStr("");
      setNotes("");
      setScope("all");
    }
  }, [open, lesson, initialStartAt, initialStudentId, timeZone]); // eslint-disable-line react-hooks/exhaustive-deps

  const parsedDuration = Number(durationStr);
  const effectiveDurationMin = Number.isFinite(parsedDuration) && parsedDuration > 0 ? Math.round(parsedDuration) : 60;
  const parsedHourlyRateCents = parseMoneyToCents(hourlyRateRaw);
  const finalPriceCents =
    parsedHourlyRateCents === null
      ? null
      : isEdit && lesson && !rateEditedManually && effectiveDurationMin === lesson.durationMin
        ? lesson.priceCents
        : calcLessonPriceCents(parsedHourlyRateCents, effectiveDurationMin);

  const handleStudentChange = (nextId: string) => {
    setStudentId(nextId);
    if (!isEdit) {
      const s = activeStudents.find((item) => item.id === nextId) ?? null;
      const rate = s?.defaultRateCents ?? 0;
      setRateEditedManually(false);
      setHourlyRateRaw(rate > 0 ? centsToInputValue(rate) : "0");
    }
  };

  const applyDuration = (nextDur: number, rawText?: string) => {
    setDurationStr(rawText ?? String(nextDur));
  };

  const toggleWeekday = (day: Weekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day].sort(),
    );
  };

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!studentId) {
      setError("Add a student first before scheduling a lesson.");
      return;
    }
    const parsedDate = parseDateKey(dateStr);
    if (!parsedDate) {
      setError("Pick a valid date.");
      return;
    }
    const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr);
    if (!timeMatch) {
      setError("Pick a valid start time.");
      return;
    }
    const hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2]);
    if (hour > 23 || minute > 59 || minute % 5 !== 0) {
      setError("Pick a valid start time.");
      return;
    }
    if (parsedHourlyRateCents === null) {
      setError("Enter a valid hourly rate.");
      return;
    }
    const durationMin = Number(durationStr);
    if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 480) {
      setError("Duration must be between 15 and 480 minutes.");
      return;
    }
    const priceCents =
      isEdit && lesson && !rateEditedManually && durationMin === lesson.durationMin
        ? lesson.priceCents
        : calcLessonPriceCents(parsedHourlyRateCents, durationMin);

    const tz = timeZone;
    const startAt = zonedDateTimeToUtc(
      { year: parsedDate.year, month: parsedDate.month, day: parsedDate.day, hour, minute, second: 0 },
      tz,
    );

    let recurrenceUntil: number | null | undefined = undefined;
    if (recurrenceKind !== "none" && untilDateStr.trim() !== "") {
      const parsedUntil = parseDateKey(untilDateStr);
      if (!parsedUntil) {
        setError("Enter a valid repeat-until date.");
        return;
      }
      recurrenceUntil = zonedDateTimeToUtc(
        { year: parsedUntil.year, month: parsedUntil.month, day: parsedUntil.day, hour: 23, minute: 59, second: 59 },
        tz,
      );
      if (recurrenceUntil < startAt) {
        setError("Repeat-until date must be on or after the start date.");
        return;
      }
    }

    setBusy(true);
    setError(null);
    try {
      if (isEdit && lesson) {
        const isEditingSeriesSettings = !lesson.isRecurring || scope !== "single";
        await updateLesson(lesson.seriesId, lesson.originalDate, {
          scope: lesson.isRecurring ? scope : "single",
          title: title.trim(),
          startAt,
          durationMin,
          priceCents,
          notes: notes.trim(),
          ...(isEditingSeriesSettings
            ? {
                timezone: timeZone,
                recurrenceKind,
                recurrenceWeekdays: recurrenceKind === "weekly" || recurrenceKind === "biweekly" ? weekdays : [],
                ...(recurrenceUntil !== undefined ? { recurrenceUntil } : {}),
              }
            : {}),
        });
      } else {
        await createLesson({
          studentId,
          title: title.trim(),
          startAt,
          durationMin,
          priceCents,
          timezone: tz,
          recurrenceKind,
          recurrenceWeekdays: recurrenceKind === "weekly" || recurrenceKind === "biweekly" ? weekdays : [],
          recurrenceUntil: recurrenceUntil ?? null,
          notes: notes.trim(),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const showRecurrenceControls = !isEdit || !lesson?.isRecurring || scope !== "single";
  const studentDefaultRate = selectedStudent?.defaultRateCents ?? 0;
  const differsFromStudentDefault =
    studentDefaultRate > 0 && parsedHourlyRateCents !== studentDefaultRate;

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={isEdit ? "Edit lesson" : "Schedule lesson"}
      width="md"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || activeStudents.length === 0}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create lesson"}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)}>
        {error ? (
          <p role="alert" className="rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        {isEdit && lesson?.isRecurring ? (
          <Field label="Apply changes to">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["single", "Only this"],
                  ["following", "This & following"],
                  ["all", "All in series"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setScope(value)}
                  className={clsx(
                    "cursor-pointer rounded-sm border px-2 py-1.5 text-[12px] font-medium transition-colors",
                    scope === value
                      ? "border-accent bg-accent-soft text-accent-ink"
                      : "border-line bg-surface text-ink-soft hover:bg-surface-muted",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Student" htmlFor="lesson-student">
            <Select
              id="lesson-student"
              value={studentId}
              disabled={isEdit || activeStudents.length === 0}
              placeholder="No students yet"
              searchPlaceholder="Search student…"
              options={activeStudents.map((s) => ({
                value: s.id,
                label: s.name,
                dotColor: STUDENT_COLOR_META[s.color].dot,
              }))}
              onChange={handleStudentChange}
            />
          </Field>

          <Field label="Lesson label" htmlFor="lesson-title" hint="Optional; defaults to student name.">
            <Input
              id="lesson-title"
              value={title}
              maxLength={120}
              placeholder="IELTS Speaking"
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" htmlFor="lesson-date">
            <DatePicker
              id="lesson-date"
              value={dateStr}
              timeZone={timeZone}
              onChange={(nextDate) => {
                setDateStr(nextDate);
                const parsed = parseDateKey(nextDate);
                if (parsed && weekdays.length <= 1) {
                  setWeekdays([parsed.weekday]);
                }
              }}
            />
          </Field>

          <Field label="Start time" htmlFor="lesson-time">
            <TimeWheelPicker id="lesson-time" value={timeStr} onChange={setTimeStr} />
          </Field>

          <Field label={`Hourly rate (${currency}/h)`} htmlFor="lesson-rate">
            <Input
              id="lesson-rate"
              inputMode="decimal"
              value={hourlyRateRaw}
              onChange={(e) => {
                setRateEditedManually(true);
                setHourlyRateRaw(e.target.value);
              }}
            />
            {differsFromStudentDefault ? (
              <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                <span>Student: {formatMoney(studentDefaultRate, currency)}/h</span>
                <button
                  type="button"
                  onClick={() => {
                    setRateEditedManually(true);
                    setHourlyRateRaw(centsToInputValue(studentDefaultRate));
                  }}
                  className="cursor-pointer font-medium text-accent hover:underline"
                >
                  Reset
                </button>
              </div>
            ) : null}
          </Field>
        </div>

        <Field label="Duration (minutes)" htmlFor="lesson-duration">
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyDuration(preset)}
                className={clsx(
                  "cursor-pointer rounded-sm border px-2.5 py-1 text-[12px]",
                  effectiveDurationMin === preset && durationStr === String(preset)
                    ? "border-accent bg-accent-soft font-medium text-accent-ink"
                    : "border-line bg-surface text-ink-soft hover:bg-surface-muted",
                )}
              >
                {preset}m
              </button>
            ))}
            <Input
              id="lesson-duration"
              type="number"
              min={15}
              max={480}
              step={5}
              value={durationStr}
              onChange={(e) => {
                const raw = e.target.value;
                const val = Number(raw);
                applyDuration(Number.isFinite(val) && val > 0 ? Math.round(val) : 0, raw);
              }}
              className="w-24 tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
          </div>
        </Field>

        <div className="flex items-center justify-between gap-3 rounded-md border border-success/30 bg-success-soft px-4 py-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-success">
              Final lesson price
            </div>
            <div className="mt-0.5 text-[12px] tabular-nums text-ink-soft">
              {parsedHourlyRateCents !== null
                ? `${formatMoney(parsedHourlyRateCents, currency)}/h × ${effectiveDurationMin}m`
                : "Enter a valid hourly rate"}
            </div>
          </div>
          <div className="text-xl font-semibold tabular-nums text-success">
            {finalPriceCents !== null ? formatMoney(finalPriceCents, currency) : "—"}
          </div>
        </div>

        {showRecurrenceControls ? (
          <div className="flex flex-col gap-3 rounded-sm border border-line bg-surface-sunken p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Repeat" htmlFor="lesson-repeat">
                <Select
                  id="lesson-repeat"
                  value={recurrenceKind}
                  searchable={false}
                  options={(Object.keys(RECURRENCE_LABELS) as RecurrenceKind[]).map((k) => ({
                    value: k,
                    label: RECURRENCE_LABELS[k],
                  }))}
                  onChange={setRecurrenceKind}
                />
              </Field>
              {recurrenceKind !== "none" ? (
                <Field label="Repeat until (optional)" htmlFor="lesson-until">
                  <DatePicker
                    id="lesson-until"
                    value={untilDateStr}
                    placeholder="No end date"
                    clearable
                    minDate={dateStr || undefined}
                    defaultViewDate={dateStr || undefined}
                    timeZone={timeZone}
                    onChange={setUntilDateStr}
                  />
                </Field>
              ) : null}
            </div>

            {recurrenceKind === "weekly" || recurrenceKind === "biweekly" ? (
              <Field label="Days of week">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_BUTTONS.map((btn) => {
                    const active = weekdays.includes(btn.day);
                    return (
                      <button
                        key={btn.day}
                        type="button"
                        onClick={() => toggleWeekday(btn.day)}
                        className={clsx(
                          "cursor-pointer rounded-sm border px-2.5 py-1 text-[12px] font-medium transition-colors",
                          active
                            ? "border-accent bg-accent text-white"
                            : "border-line bg-surface text-ink-soft hover:bg-surface-muted",
                        )}
                      >
                        {btn.label}
                      </button>
                    );
                  })}
                </div>
              </Field>
            ) : null}
          </div>
        ) : null}

        <Field label="Notes" htmlFor="lesson-notes">
          <TextArea
            id="lesson-notes"
            rows={2}
            maxLength={2000}
            value={notes}
            placeholder="Lesson topic, homework..."
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
