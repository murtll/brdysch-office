import { RECURRENCE_LABELS, STUDENT_COLOR_META } from "@shared/constants";
import { formatMoney } from "@shared/money";
import type { CalendarLesson, CurrencyCode, Student, TeacherRelation } from "@shared/types";
import { clsx } from "clsx";
import { Check, GraduationCap, Pencil, Plus, Repeat, RotateCcw, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { updateLesson } from "@/api/schedule";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";
import { formatDateTime, formatTimeShort } from "@/lib/format";

export interface LessonDetailModalProps {
  lesson: CalendarLesson | null;
  student: Student | null;
  teacherRelation?: TeacherRelation | null;
  currency: CurrencyCode;
  timeZone: string;
  onClose: () => void;
  onEdit: (lesson: CalendarLesson) => void;
  onDelete: (lesson: CalendarLesson) => void;
  onTopUp: (student: Student) => void;
  onChanged: () => void;
}

export function LessonDetailModal({
  lesson,
  student,
  teacherRelation,
  currency,
  timeZone,
  onClose,
  onEdit,
  onDelete,
  onTopUp,
  onChanged,
}: LessonDetailModalProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!lesson) return null;

  const isTeacher = lesson.viewerRole === "teacher";
  const effectiveCurrency = lesson.currency || currency;
  const colorMeta = STUDENT_COLOR_META[lesson.studentColor];
  const currentBalance = isTeacher
    ? (student ? student.balanceCents : lesson.studentBalanceCents)
    : (teacherRelation ? teacherRelation.balanceCents : lesson.studentBalanceCents);
  const lowBalance = currentBalance < 0 || (lesson.status === "scheduled" && currentBalance < lesson.priceCents);

  const setStatus = async (status: "scheduled" | "completed" | "cancelled") => {
    setBusy(true);
    setError(null);
    try {
      await updateLesson(lesson.seriesId, lesson.originalDate, { scope: "single", status });
      onChanged();
      onClose();
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={true}
      onClose={busy ? () => undefined : onClose}
      title={lesson.title || (isTeacher ? lesson.studentName : lesson.teacherName)}
      description={`${formatDateTime(lesson.startAt, timeZone)} – ${formatTimeShort(lesson.endAt, timeZone)} (${lesson.durationMin} min)`}
      width="sm"
      footer={
        isTeacher ? (
          <div className="flex w-full items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              icon={<Trash2 size={14} />}
              className="text-danger hover:bg-danger-soft"
              disabled={busy}
              onClick={() => {
                onClose();
                onDelete(lesson);
              }}
            >
              Delete
            </Button>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                icon={<Pencil size={14} />}
                disabled={busy}
                onClick={() => {
                  onClose();
                  onEdit(lesson);
                }}
              >
                Edit
              </Button>
            </div>
          </div>
        ) : (
          <Button onClick={onClose}>Close</Button>
        )
      }
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <p role="alert" className="rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3 rounded-sm border border-line bg-surface-sunken px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {isTeacher ? (
              <span className="h-3 w-3 shrink-0 rounded-pill" style={{ backgroundColor: colorMeta.dot }} />
            ) : (
              <GraduationCap size={15} className="shrink-0 text-ink-muted" />
            )}
            <div className="min-w-0">
              {isTeacher ? (
                <Link
                  to={`/students/${lesson.studentId}`}
                  className="block truncate text-sm font-medium text-ink hover:underline"
                >
                  {lesson.studentName}
                </Link>
              ) : (
                <Link
                  to={teacherRelation ? `/teachers/${teacherRelation.studentRecordId}` : "/teachers"}
                  className="block truncate text-sm font-medium text-ink hover:underline"
                >
                  Teacher: {lesson.teacherName}
                </Link>
              )}
              <p className={clsx("text-[12px] tabular-nums", lowBalance ? "text-danger" : "text-ink-muted")}>
                {isTeacher ? "Balance" : "Your balance"}: {formatMoney(currentBalance, effectiveCurrency)}
              </p>
            </div>
          </div>
          {isTeacher && student ? (
            <Button size="sm" icon={<Plus size={13} />} onClick={() => onTopUp(student)}>
              Top up
            </Button>
          ) : null}
        </div>

        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Price</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-ink">
              {formatMoney(lesson.priceCents, effectiveCurrency)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Status</dt>
            <dd className="mt-0.5">
              {lesson.status === "completed" ? (
                <span className="inline-flex items-center gap-1 font-medium text-success">
                  <Check size={13} />
                  Completed{lesson.chargedAt ? " & charged" : ""}
                </span>
              ) : lesson.status === "cancelled" ? (
                <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                  <XCircle size={13} />
                  Cancelled
                </span>
              ) : (
                <span className="font-medium text-ink">Scheduled</span>
              )}
            </dd>
          </div>
        </dl>

        {lesson.isRecurring ? (
          <div className="flex items-center gap-2 text-[12px] text-ink-muted">
            <Repeat size={13} />
            <span>
              {RECURRENCE_LABELS[lesson.recurrenceKind]}
              {lesson.isRescheduled ? " · This occurrence rescheduled" : ""}
            </span>
          </div>
        ) : null}

        {lesson.notes ? (
          <div className="whitespace-pre-wrap rounded-sm border border-line bg-surface px-3 py-2 text-[13px] text-ink-soft">
            {lesson.notes}
          </div>
        ) : null}

        {isTeacher ? (
          <div className="flex flex-wrap gap-2 border-t border-line pt-3">
            {lesson.status === "scheduled" ? (
              <>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Check size={14} />}
                  disabled={busy}
                  onClick={() => void setStatus("completed")}
                >
                  Complete & charge
                </Button>
                <Button
                  size="sm"
                  icon={<XCircle size={14} />}
                  disabled={busy}
                  onClick={() => void setStatus("cancelled")}
                >
                  Cancel lesson
                </Button>
              </>
            ) : null}

            {lesson.status === "completed" ? (
              <Button
                size="sm"
                icon={<XCircle size={14} />}
                disabled={busy}
                onClick={() => void setStatus("cancelled")}
              >
                Cancel & refund
              </Button>
            ) : null}

            {lesson.status === "cancelled" ? (
              <Button
                size="sm"
                icon={<RotateCcw size={14} />}
                disabled={busy}
                onClick={() => void setStatus("scheduled")}
              >
                Restore lesson
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
