import { RECURRENCE_LABELS } from "@shared/constants";
import { centsToInputValue, parseMoneyToCents } from "@shared/money";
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
import { Field, Input, Select, TextArea } from "@/components/Field";
import { Modal } from "@/components/Modal";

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
  const [durationMin, setDurationMin] = useState(60);
  const [priceRaw, setPriceRaw] = useState("0");
  const [recurrenceKind, setRecurrenceKind] = useState<RecurrenceKind>("none");
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [untilDateStr, setUntilDateStr] = useState("");
  const [notes, setNotes] = useState("");
  const [scope, setScope] = useState<EditScope>("single");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);

    if (lesson) {
      const p = zonedParts(lesson.startAt, timeZone);
      setStudentId(lesson.studentId);
      setTitle(lesson.title === lesson.studentName ? "" : lesson.title);
      setDateStr(formatDateKey(p));
      setTimeStr(`${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`);
      setDurationMin(lesson.durationMin);
      setPriceRaw(centsToInputValue(lesson.priceCents));
      setRecurrenceKind(lesson.recurrenceKind);
      setWeekdays(lesson.recurrenceWeekdays.length > 0 ? lesson.recurrenceWeekdays : [p.weekday]);
      setUntilDateStr(lesson.recurrenceUntil ? formatDateKey(zonedParts(lesson.recurrenceUntil, timeZone)) : "");
      setNotes(lesson.notes);
      setScope("single");
    } else {
      const firstStudent =
        activeStudents.find((s) => s.id === initialStudentId) ?? activeStudents[0] ?? null;
      const startMs = initialStartAt ?? Date.now();
      const p = zonedParts(startMs, timeZone);
      setStudentId(firstStudent?.id ?? "");
      setTitle("");
      setDateStr(formatDateKey(p));
      setTimeStr(`${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`);
      setDurationMin(60);
      setPriceRaw(firstStudent && firstStudent.defaultRateCents > 0 ? centsToInputValue(firstStudent.defaultRateCents) : "0");
      setRecurrenceKind("none");
      setWeekdays([p.weekday]);
      setUntilDateStr("");
      setNotes("");
      setScope("all");
    }
  }, [open, lesson, initialStartAt, initialStudentId, timeZone]);

  const handleStudentChange = (nextId: string) => {
    setStudentId(nextId);
    if (!isEdit) {
      const s = activeStudents.find((item) => item.id === nextId);
      if (s) {
        setPriceRaw(s.defaultRateCents > 0 ? centsToInputValue(s.defaultRateCents) : "0");
      }
    }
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
    if (hour > 23 || minute > 59) {
      setError("Pick a valid start time.");
      return;
    }
    const priceCents = parseMoneyToCents(priceRaw);
    if (priceCents === null) {
      setError("Enter a valid lesson price.");
      return;
    }
    if (!Number.isInteger(durationMin) || durationMin < 15 || durationMin > 480) {
      setError("Duration must be between 15 and 480 minutes.");
      return;
    }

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
              disabled={isEdit}
              onChange={(e) => handleStudentChange(e.target.value)}
            >
              {activeStudents.length === 0 ? (
                <option value="">No students yet</option>
              ) : (
                activeStudents.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))
              )}
            </Select>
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
            <Input
              id="lesson-date"
              type="date"
              value={dateStr}
              onChange={(e) => {
                setDateStr(e.target.value);
                const parsed = parseDateKey(e.target.value);
                if (parsed && weekdays.length <= 1) {
                  setWeekdays([parsed.weekday]);
                }
              }}
            />
          </Field>

          <Field label="Start time" htmlFor="lesson-time">
            <Input
              id="lesson-time"
              type="time"
              value={timeStr}
              onChange={(e) => setTimeStr(e.target.value)}
            />
          </Field>

          <Field label={`Price (${currency})`} htmlFor="lesson-price">
            <Input
              id="lesson-price"
              inputMode="decimal"
              value={priceRaw}
              onChange={(e) => setPriceRaw(e.target.value)}
            />
          </Field>
        </div>

        <Field label="Duration (minutes)" htmlFor="lesson-duration">
          <div className="flex flex-wrap items-center gap-1.5">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDurationMin(preset)}
                className={clsx(
                  "cursor-pointer rounded-sm border px-2.5 py-1 text-[12px]",
                  durationMin === preset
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
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value) || 60)}
              className="w-24"
            />
          </div>
        </Field>

        {showRecurrenceControls ? (
          <div className="flex flex-col gap-3 rounded-sm border border-line bg-surface-sunken p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Repeat" htmlFor="lesson-repeat">
                <Select
                  id="lesson-repeat"
                  value={recurrenceKind}
                  onChange={(e) => setRecurrenceKind(e.target.value as RecurrenceKind)}
                >
                  {(Object.keys(RECURRENCE_LABELS) as RecurrenceKind[]).map((k) => (
                    <option key={k} value={k}>
                      {RECURRENCE_LABELS[k]}
                    </option>
                  ))}
                </Select>
              </Field>
              {recurrenceKind !== "none" ? (
                <Field label="Repeat until (optional)" htmlFor="lesson-until">
                  <Input
                    id="lesson-until"
                    type="date"
                    value={untilDateStr}
                    onChange={(e) => setUntilDateStr(e.target.value)}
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
