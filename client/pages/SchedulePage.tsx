import { STUDENT_COLOR_META } from "@shared/constants";
import { calcLessonPriceCents, formatMoney } from "@shared/money";
import { addDaysToDate, zonedDateTimeToUtc, zonedParts } from "@shared/schedule";
import type {
  CalendarLesson,
  CalendarViewMode,
  EditScope,
  ScheduleSummary,
  Student,
  TeacherRelation,
} from "@shared/types";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, Copy, Plus, UserPlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { getReferralInvite } from "@/api/invites";
import { deleteLesson, fetchSchedule, updateLesson } from "@/api/schedule";
import { listStudents } from "@/api/students";
import { listTeachers } from "@/api/teachers";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Spinner } from "@/components/Spinner";
import { MonthGrid } from "@/features/schedule/MonthGrid";
import { WeekGrid } from "@/features/schedule/WeekGrid";
import { LessonDetailModal } from "@/features/schedule/LessonDetailModal";
import { LessonModal } from "@/features/schedule/LessonModal";
import { RecurrenceScopeModal } from "@/features/schedule/RecurrenceScopeModal";
import { buildMonthGrid, startOfDayUtc, startOfWeekUtc } from "@/features/schedule/calendarLayout";
import { StudentFormModal } from "@/features/students/StudentFormModal";
import { TopUpModal } from "@/features/students/TopUpModal";
import { browserTimeZone, formatTimeZoneLabel } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { useViewModeStore } from "@/store/viewModeStore";

const DAY_MS = 24 * 60 * 60 * 1000;

function formatPeriodTitle(anchorMs: number, mode: CalendarViewMode, timeZone: string): string {
  if (mode === "day") {
    return new Date(anchorMs).toLocaleDateString(undefined, {
      weekday: "short",
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone,
    });
  }
  if (mode === "month") {
    return new Date(anchorMs).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
      timeZone,
    });
  }
  const weekStart = startOfWeekUtc(anchorMs, timeZone);
  const weekEnd = weekStart + 6 * DAY_MS;
  const startStr = new Date(weekStart).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone,
  });
  const endStr = new Date(weekEnd).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  });
  return `${startStr} – ${endStr}`;
}

export function SchedulePage() {
  const user = useAuthStore((s) => s.user);
  const mode = useViewModeStore((s) => s.mode);
  const toggleMode = useViewModeStore((s) => s.toggleMode);
  const pushToast = useUiStore((s) => s.pushToast);
  const currency = user?.currency ?? "RUB";
  const timeZone = user?.timezone ?? browserTimeZone();

  const isTeacherMode = mode === "teacher";

  const [viewMode, setViewMode] = useState<CalendarViewMode>("week");
  const [anchorMs, setAnchorMs] = useState(() => Date.now());
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>("");

  const [students, setStudents] = useState<Student[]>([]);
  const [teachers, setTeachers] = useState<TeacherRelation[]>([]);
  const [lessons, setLessons] = useState<CalendarLesson[]>([]);
  const [summary, setSummary] = useState<ScheduleSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<CalendarLesson | null>(null);
  const [createInitialStartAt, setCreateInitialStartAt] = useState<number | undefined>(undefined);

  const [detailLesson, setDetailLesson] = useState<CalendarLesson | null>(null);
  const [studentModalOpen, setStudentModalOpen] = useState(false);
  const [topUpTarget, setTopUpTarget] = useState<Student | null>(null);

  const [pendingMove, setPendingMove] = useState<{
    lesson: CalendarLesson;
    nextStartAt: number;
    nextDurationMin: number;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<CalendarLesson | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const range = useMemo(() => {
    if (viewMode === "day") {
      const from = startOfDayUtc(anchorMs, timeZone);
      const p = zonedParts(from, timeZone);
      const next = addDaysToDate(p, 1);
      const to = zonedDateTimeToUtc({ year: next.year, month: next.month, day: next.day, hour: 0, minute: 0 }, timeZone);
      return { from, to };
    }
    if (viewMode === "week") {
      const from = startOfWeekUtc(anchorMs, timeZone);
      const p = zonedParts(from, timeZone);
      const next = addDaysToDate(p, 7);
      const to = zonedDateTimeToUtc({ year: next.year, month: next.month, day: next.day, hour: 0, minute: 0 }, timeZone);
      return { from, to };
    }
    const { cells } = buildMonthGrid(anchorMs, timeZone);
    return { from: cells[0]!.startMs, to: cells[cells.length - 1]!.endMs };
  }, [anchorMs, viewMode, timeZone]);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      if (isTeacherMode) {
        const [sched, stuList] = await Promise.all([
          fetchSchedule(range.from, range.to, { studentId: selectedStudentId || undefined }),
          listStudents(false),
        ]);
        setLessons(sched.lessons.filter((l) => l.viewerRole === "teacher"));
        setSummary(sched.summary);
        setStudents(stuList);
      } else {
        const [sched, teacherList] = await Promise.all([
          fetchSchedule(range.from, range.to, { teacherId: selectedTeacherId || undefined }),
          listTeachers(),
        ]);
        setLessons(sched.lessons.filter((l) => l.viewerRole === "student"));
        setSummary(null);
        setTeachers(teacherList);
      }
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, isTeacherMode, selectedStudentId, selectedTeacherId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stepPeriod = (dir: -1 | 1) => {
    const p = zonedParts(anchorMs, timeZone);
    if (viewMode === "day") {
      const d = addDaysToDate(p, dir);
      setAnchorMs(zonedDateTimeToUtc({ year: d.year, month: d.month, day: d.day, hour: 12, minute: 0 }, timeZone));
    } else if (viewMode === "week") {
      const d = addDaysToDate(p, dir * 7);
      setAnchorMs(zonedDateTimeToUtc({ year: d.year, month: d.month, day: d.day, hour: 12, minute: 0 }, timeZone));
    } else {
      const totalMonths = p.year * 12 + (p.month - 1) + dir;
      const year = Math.floor(totalMonths / 12);
      const month = (totalMonths % 12) + 1;
      setAnchorMs(zonedDateTimeToUtc({ year, month, day: 15, hour: 12, minute: 0 }, timeZone));
    }
  };

  const openCreateAt = (startAtMs: number) => {
    if (!isTeacherMode) return;
    if (students.length === 0) {
      setStudentModalOpen(true);
      pushToast({ message: "Add a student first to schedule a lesson.", tone: "info" });
      return;
    }
    setEditingLesson(null);
    setCreateInitialStartAt(startAtMs);
    setLessonModalOpen(true);
  };

  const copyReferral = async () => {
    try {
      const inv = await getReferralInvite();
      await navigator.clipboard.writeText(`${window.location.origin}${inv.url}`).catch(() => undefined);
      pushToast({ message: "Student referral link copied.", tone: "info" });
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    }
  };

  const commitMove = async (
    lesson: CalendarLesson,
    nextStartAt: number,
    nextDurationMin: number,
    scope: EditScope,
  ) => {
    setActionBusy(true);
    try {
      let nextPriceCents: number | undefined = undefined;
      if (nextDurationMin !== lesson.durationMin && lesson.durationMin > 0) {
        const stu = studentById.get(lesson.studentId);
        if (stu && stu.defaultRateCents > 0 && lesson.priceCents === calcLessonPriceCents(stu.defaultRateCents, lesson.durationMin)) {
          nextPriceCents = calcLessonPriceCents(stu.defaultRateCents, nextDurationMin);
        } else {
          nextPriceCents = Math.round((lesson.priceCents * nextDurationMin) / lesson.durationMin);
        }
      }
      await updateLesson(lesson.seriesId, lesson.originalDate, {
        scope,
        startAt: nextStartAt,
        durationMin: nextDurationMin,
        ...(nextPriceCents !== undefined ? { priceCents: nextPriceCents } : {}),
      });
      await refresh();
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    } finally {
      setActionBusy(false);
    }
  };

  const handleQuickReschedule = (lesson: CalendarLesson, nextStartAt: number, nextDurationMin: number) => {
    if (!isTeacherMode || lesson.viewerRole !== "teacher") return;
    if (!lesson.isRecurring) {
      void commitMove(lesson, nextStartAt, nextDurationMin, "single");
      return;
    }
    setPendingMove({ lesson, nextStartAt, nextDurationMin });
  };

  const handleDeleteRequest = (lesson: CalendarLesson) => {
    if (!isTeacherMode || lesson.viewerRole !== "teacher") return;
    setPendingDelete(lesson);
  };

  const commitDelete = async (lesson: CalendarLesson, scope: EditScope) => {
    setActionBusy(true);
    try {
      await deleteLesson(lesson.seriesId, lesson.originalDate, scope);
      setPendingDelete(null);
      await refresh();
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSwitchMode = () => {
    setSelectedStudentId("");
    setSelectedTeacherId("");
    setDetailLesson(null);
    setLessonModalOpen(false);
    toggleMode();
  };

  const studentById = useMemo(() => new Map(students.map((s) => [s.id, s])), [students]);
  const teacherById = useMemo(() => new Map(teachers.map((t) => [t.teacherId, t])), [teachers]);

  return (
    <AppShell
      primaryAction={
        isTeacherMode ? (
          <Button
            variant="primary"
            size="sm"
            icon={<Plus size={15} />}
            onClick={() => openCreateAt(Math.ceil(Date.now() / 3_600_000) * 3_600_000)}
          >
            New lesson
          </Button>
        ) : undefined
      }
    >
      <div className="mx-auto flex h-[calc(100vh-3.5rem)] w-full max-w-7xl flex-col gap-4 px-4 py-4 sm:px-5 lg:flex-row">
        {/* Left sidebar */}
        <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-64">
          {isTeacherMode && summary ? (
            <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
              <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                This {viewMode}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <div className="text-[11px] text-ink-muted">Completed</div>
                  <div className="text-sm font-semibold tabular-nums text-success">
                    {formatMoney(summary.earnedCents, currency)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-ink-muted">Scheduled</div>
                  <div className="text-sm font-semibold tabular-nums text-ink">
                    {formatMoney(summary.expectedCents, currency)}
                  </div>
                </div>
              </div>
              <div className="mt-2 border-t border-line pt-2 text-[12px] text-ink-muted">
                {summary.totalLessons} {summary.totalLessons === 1 ? "lesson" : "lessons"}
                {summary.cancelledLessons > 0 ? ` · ${summary.cancelledLessons} cancelled` : ""}
              </div>
            </div>
          ) : null}

          {isTeacherMode ? (
            <div className="flex min-h-0 flex-1 flex-col rounded-md border border-line bg-surface shadow-xs">
              <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                <span className="text-[13px] font-semibold text-ink">Students</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void copyReferral()}
                    title="Copy referral invite link"
                    aria-label="Copy referral invite link"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudentModalOpen(true)}
                    title="Add student"
                    aria-label="Add student"
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                  >
                    <UserPlus size={14} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedStudentId("")}
                  className={clsx(
                    "flex w-full cursor-pointer items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-[13px]",
                    selectedStudentId === ""
                      ? "bg-accent-soft font-medium text-accent-ink"
                      : "text-ink-soft hover:bg-surface-muted",
                  )}
                >
                  <span>All students</span>
                  <span className="text-[11px] tabular-nums opacity-75">{students.length}</span>
                </button>

                {students.length === 0 && !loading ? (
                  <div className="px-2.5 py-4 text-center text-[12px] text-ink-muted">
                    No students yet.{" "}
                    <button
                      type="button"
                      onClick={() => setStudentModalOpen(true)}
                      className="cursor-pointer font-medium text-accent hover:underline"
                    >
                      Add student
                    </button>
                  </div>
                ) : null}

                {students.map((stu) => {
                  const active = selectedStudentId === stu.id;
                  const meta = STUDENT_COLOR_META[stu.color];
                  return (
                    <div
                      key={stu.id}
                      className={clsx(
                        "group mt-0.5 flex items-center justify-between gap-1 rounded-sm px-2 py-1.5 text-[13px]",
                        active ? "bg-accent-soft text-accent-ink" : "text-ink-soft hover:bg-surface-muted",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedStudentId(active ? "" : stu.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                      >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ backgroundColor: meta.dot }} />
                        <span className="truncate font-medium">{stu.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTopUpTarget(stu)}
                        title="Top up balance"
                        className={clsx(
                          "shrink-0 cursor-pointer rounded-xs px-1.5 py-0.5 text-[11px] font-medium tabular-nums hover:bg-surface",
                          stu.balanceCents < 0 ? "text-danger" : "text-ink-muted",
                        )}
                      >
                        {formatMoney(stu.balanceCents, currency)}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-line px-3 py-2 text-[12px]">
                <Link to="/students" className="font-medium text-accent hover:underline">
                  Manage students & invites
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col rounded-md border border-line bg-surface shadow-xs">
              <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
                <span className="text-[13px] font-semibold text-ink">Teachers</span>
                <Link to="/teachers" className="text-[12px] font-medium text-accent hover:underline">
                  All
                </Link>
              </div>
              <div className="flex-1 overflow-y-auto p-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedTeacherId("")}
                  className={clsx(
                    "flex w-full cursor-pointer items-center justify-between rounded-sm px-2.5 py-1.5 text-left text-[13px]",
                    selectedTeacherId === ""
                      ? "bg-accent-soft font-medium text-accent-ink"
                      : "text-ink-soft hover:bg-surface-muted",
                  )}
                >
                  <span>All teachers</span>
                  <span className="text-[11px] tabular-nums opacity-75">{teachers.length}</span>
                </button>

                {teachers.length === 0 && !loading ? (
                  <div className="px-2.5 py-4 text-center text-[12px] text-ink-muted">
                    No teachers yet. Ask your teacher for an invite link.
                  </div>
                ) : null}

                {teachers.map((t) => {
                  const active = selectedTeacherId === t.teacherId;
                  const meta = STUDENT_COLOR_META[t.color];
                  return (
                    <div
                      key={t.studentRecordId}
                      className={clsx(
                        "mt-0.5 flex items-center justify-between gap-1 rounded-sm px-2 py-1.5 text-[13px]",
                        active ? "bg-accent-soft text-accent-ink" : "text-ink-soft hover:bg-surface-muted",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTeacherId(active ? "" : t.teacherId)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                      >
                        <span className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ backgroundColor: meta.dot }} />
                        <span className="truncate font-medium">{t.teacherName}</span>
                      </button>
                      <Link
                        to={`/teachers/${t.studentRecordId}`}
                        title="Open teacher profile & balance history"
                        className={clsx(
                          "shrink-0 rounded-xs px-1.5 py-0.5 text-[11px] font-medium tabular-nums hover:bg-surface",
                          t.balanceCents < 0 ? "text-danger" : "text-ink-muted",
                        )}
                      >
                        {formatMoney(t.balanceCents, t.currency)}
                      </Link>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subtle role & timezone footer at bottom-left */}
          <div className="flex flex-col gap-1 pt-0.5">
            <button
              type="button"
              onClick={handleSwitchMode}
              className="cursor-pointer px-1 py-0.5 text-left text-[12px] text-ink-faint transition-colors hover:text-ink-muted"
            >
              {isTeacherMode ? "Switch to Student view" : "Switch to Teacher view"}
            </button>
            <Link
              to="/account"
              className="px-1 text-[11px] text-ink-faint transition-colors hover:text-ink-muted"
              title="Change timezone in settings"
            >
              {formatTimeZoneLabel(timeZone)}
            </Link>
          </div>
        </aside>

        {/* Main calendar workspace */}
        <section className="flex min-h-[540px] min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-sm border border-line bg-surface">
                <button
                  type="button"
                  aria-label="Previous period"
                  onClick={() => stepPeriod(-1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center border-r border-line text-ink-soft hover:bg-surface-muted hover:text-ink"
                >
                  <ChevronLeft size={15} />
                </button>
                <button
                  type="button"
                  onClick={() => setAnchorMs(Date.now())}
                  className="h-8 cursor-pointer px-3 text-[13px] font-medium text-ink-soft hover:bg-surface-muted hover:text-ink"
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-label="Next period"
                  onClick={() => stepPeriod(1)}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center border-l border-line text-ink-soft hover:bg-surface-muted hover:text-ink"
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <h1 className="text-[15px] font-semibold text-ink">
                {formatPeriodTitle(anchorMs, viewMode, timeZone)}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              {loading ? <Spinner size={15} /> : null}
              <div className="flex rounded-sm border border-line bg-surface p-0.5">
                {(["day", "week", "month"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setViewMode(m)}
                    className={clsx(
                      "cursor-pointer rounded-xs px-2.5 py-1 text-[12px] font-medium capitalize transition-colors",
                      viewMode === m
                        ? "bg-accent text-white"
                        : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
            >
              <span>{error}</span>
              <Button size="sm" onClick={() => void refresh()}>
                Retry
              </Button>
            </div>
          ) : null}

          <div className="min-h-0 flex-1">
            {viewMode === "month" ? (
              <MonthGrid
                anchorMs={anchorMs}
                timeZone={timeZone}
                lessons={lessons}
                canCreate={isTeacherMode}
                onCreateAt={openCreateAt}
                onSelectLesson={setDetailLesson}
                onOpenDay={(dayStartMs) => {
                  setAnchorMs(dayStartMs + 12 * 3_600_000);
                  setViewMode("day");
                }}
              />
            ) : (
              <WeekGrid
                mode={viewMode}
                anchorMs={anchorMs}
                timeZone={timeZone}
                currency={currency}
                lessons={lessons}
                disabled={actionBusy}
                canCreate={isTeacherMode}
                onCreateAt={openCreateAt}
                onSelectLesson={setDetailLesson}
                onQuickReschedule={handleQuickReschedule}
              />
            )}
          </div>
        </section>
      </div>

      {isTeacherMode ? (
        <LessonModal
          open={lessonModalOpen}
          lesson={editingLesson}
          initialStartAt={createInitialStartAt}
          initialStudentId={selectedStudentId || undefined}
          students={students}
          currency={currency}
          timeZone={timeZone}
          onClose={() => setLessonModalOpen(false)}
          onSaved={() => void refresh()}
        />
      ) : null}

      <LessonDetailModal
        lesson={detailLesson}
        student={detailLesson ? (studentById.get(detailLesson.studentId) ?? null) : null}
        teacherRelation={detailLesson ? (teacherById.get(detailLesson.teacherId) ?? null) : null}
        currency={currency}
        timeZone={timeZone}
        onClose={() => setDetailLesson(null)}
        onEdit={(lesson) => {
          setEditingLesson(lesson);
          setLessonModalOpen(true);
        }}
        onDelete={handleDeleteRequest}
        onTopUp={(stu) => setTopUpTarget(stu)}
        onChanged={() => void refresh()}
      />

      {isTeacherMode ? (
        <>
          <RecurrenceScopeModal
            open={pendingMove !== null}
            mode="move"
            busy={actionBusy}
            onCancel={() => setPendingMove(null)}
            onConfirm={(scope) => {
              if (!pendingMove) return;
              const target = pendingMove;
              setPendingMove(null);
              void commitMove(target.lesson, target.nextStartAt, target.nextDurationMin, scope);
            }}
          />

          {pendingDelete && pendingDelete.isRecurring ? (
            <RecurrenceScopeModal
              open={true}
              mode="delete"
              busy={actionBusy}
              onCancel={() => setPendingDelete(null)}
              onConfirm={(scope) => void commitDelete(pendingDelete, scope)}
            />
          ) : (
            <ConfirmDialog
              open={pendingDelete !== null}
              title="Delete lesson?"
              description={
                pendingDelete
                  ? pendingDelete.chargedCents > 0
                    ? `This will remove "${pendingDelete.title || pendingDelete.studentName}" and refund ${formatMoney(
                        pendingDelete.chargedCents,
                        currency,
                      )} to ${pendingDelete.studentName}.`
                    : `This will remove "${pendingDelete.title || pendingDelete.studentName}" from your schedule.`
                  : ""
              }
              confirmLabel="Delete lesson"
              busy={actionBusy}
              onCancel={() => setPendingDelete(null)}
              onConfirm={() => {
                if (pendingDelete) void commitDelete(pendingDelete, "all");
              }}
            />
          )}

          <StudentFormModal
            open={studentModalOpen}
            student={null}
            currency={currency}
            onClose={() => setStudentModalOpen(false)}
            onSaved={() => void refresh()}
          />

          <TopUpModal
            student={topUpTarget}
            currency={currency}
            onClose={() => setTopUpTarget(null)}
            onSuccess={() => void refresh()}
          />
        </>
      ) : null}
    </AppShell>
  );
}
