import { STUDENT_COLOR_META } from "@shared/constants";
import { formatMoney } from "@shared/money";
import type { BalanceTransaction, CalendarLesson, Student, TransactionKind } from "@shared/types";
import { clsx } from "clsx";
import { ArrowLeft, CalendarPlus, Check, Link2, Pencil, Plus, SlidersHorizontal, UserCheck, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { createStudentInvite, getStudentDetail } from "@/api/students";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Spinner";
import { LessonModal } from "@/features/schedule/LessonModal";
import { AdjustBalanceModal } from "@/features/students/AdjustBalanceModal";
import { StudentFormModal } from "@/features/students/StudentFormModal";
import { TopUpModal } from "@/features/students/TopUpModal";
import { browserTimeZone, formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";

const TX_LABEL: Record<TransactionKind, string> = {
  topup: "Top-up",
  adjustment: "Adjustment",
  lesson_charge: "Lesson charge",
  lesson_refund: "Refund",
};

export function StudentDetailPage() {
  const { studentId } = useParams<{ studentId: string }>();
  const user = useAuthStore((s) => s.user);
  const currency = user?.currency ?? "RUB";
  const timeZone = user?.timezone ?? browserTimeZone();
  const pushToast = useUiStore((s) => s.pushToast);

  const [student, setStudent] = useState<Student | null>(null);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>([]);
  const [lessons, setLessons] = useState<CalendarLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [lessonOpen, setLessonOpen] = useState(false);

  const refresh = useCallback(async () => {
    if (!studentId) return;
    setError(null);
    try {
      const detail = await getStudentDetail(studentId);
      setStudent(detail.student);
      setTransactions(detail.transactions);
      setLessons(detail.lessons);
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-5">
        <div className="mb-4 flex items-center gap-2 text-[13px] text-ink-muted">
          <Link to="/students" className="inline-flex items-center gap-1.5 hover:text-ink">
            <ArrowLeft size={14} />
            Students
          </Link>
          {student ? (
            <>
              <span>/</span>
              <span className="text-ink">{student.name}</span>
            </>
          ) : null}
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Spinner size={24} />
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="flex items-center justify-between rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
          >
            <span>{error}</span>
            <Button size="sm" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        ) : null}

        {student ? (
          <div className="flex flex-col gap-5">
            {/* Student & balance header */}
            <div className="grid gap-4 md:grid-cols-3">
              <div className="flex flex-col justify-between rounded-md border border-line bg-surface p-5 shadow-xs md:col-span-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-pill"
                      style={{ backgroundColor: STUDENT_COLOR_META[student.color].dot }}
                    />
                    <div>
                      <h1 className="text-lg font-semibold text-ink">{student.name}</h1>
                      <p className="text-[13px] text-ink-muted">
                        {student.contact || "No contact"}
                        {student.defaultRateCents > 0
                          ? ` · Hourly rate: ${formatMoney(student.defaultRateCents, currency)}/h`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {student.studentUserId ? (
                      <span className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface-sunken px-2 py-1 text-[12px] text-success">
                        <UserCheck size={13} /> Linked
                      </span>
                    ) : (
                      <Button
                        size="sm"
                        icon={<Link2 size={13} />}
                        onClick={async () => {
                          try {
                            const res = await createStudentInvite(student.id);
                            await navigator.clipboard.writeText(`${window.location.origin}${res.url}`).catch(() => undefined);
                            pushToast({ message: "Student invite link copied.", tone: "info" });
                          } catch (err) {
                            pushToast({ message: describeApiError(err), tone: "error" });
                          }
                        }}
                      >
                        Invite link
                      </Button>
                    )}
                    <Button size="sm" icon={<Pencil size={13} />} onClick={() => setEditOpen(true)}>
                      Edit
                    </Button>
                  </div>
                </div>

                {student.notes ? (
                  <p className="mt-4 whitespace-pre-wrap rounded-sm border border-line bg-surface-sunken px-3 py-2 text-[13px] text-ink-soft">
                    {student.notes}
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col justify-between rounded-md border border-line bg-surface p-5 shadow-xs">
                <div>
                  <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                    Current balance
                  </div>
                  <div
                    className={clsx(
                      "mt-1 text-2xl font-semibold tabular-nums",
                      student.balanceCents < 0
                        ? "text-danger"
                        : student.balanceCents > 0
                          ? "text-success"
                          : "text-ink",
                    )}
                  >
                    {formatMoney(student.balanceCents, currency)}
                  </div>
                  {student.defaultRateCents > 0 ? (
                    <div className="mt-0.5 text-[12px] text-ink-muted">
                      {student.balanceCents >= 0
                        ? `${Math.floor(student.balanceCents / student.defaultRateCents)} prepaid hours`
                        : "Balance is in debt"}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={() => setTopUpOpen(true)}>
                    Top up
                  </Button>
                  <Button size="sm" icon={<SlidersHorizontal size={13} />} onClick={() => setAdjustOpen(true)}>
                    Adjust
                  </Button>
                </div>
              </div>
            </div>

            {/* Lessons & Transactions */}
            <div className="grid gap-5 lg:grid-cols-2">
              {/* Lessons */}
              <section className="rounded-md border border-line bg-surface shadow-xs">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <h2 className="text-sm font-semibold text-ink">Lessons</h2>
                  <Button size="sm" icon={<CalendarPlus size={14} />} onClick={() => setLessonOpen(true)}>
                    Schedule
                  </Button>
                </div>
                {lessons.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[13px] text-ink-muted">No lessons in this window.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {lessons.map((l) => (
                      <li
                        key={`${l.seriesId}:${l.originalDate}`}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0">
                          <div className={clsx("truncate font-medium text-ink", l.status === "cancelled" && "line-through opacity-60")}>
                            {l.title || l.studentName}
                          </div>
                          <div className="text-[12px] text-ink-muted">{formatDateTime(l.startAt, timeZone)}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums font-medium text-ink-soft">
                            {formatMoney(l.priceCents, currency)}
                          </span>
                          {l.status === "completed" ? (
                            <Check size={14} className="text-success" />
                          ) : l.status === "cancelled" ? (
                            <XCircle size={14} className="text-ink-muted" />
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Balance ledger */}
              <section className="rounded-md border border-line bg-surface shadow-xs">
                <div className="border-b border-line px-4 py-3">
                  <h2 className="text-sm font-semibold text-ink">Balance history</h2>
                </div>
                {transactions.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[13px] text-ink-muted">No balance transactions yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {transactions.map((tx) => (
                      <li
                        key={tx.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-ink">{TX_LABEL[tx.kind]}</div>
                          <div className="truncate text-[12px] text-ink-muted">
                            {tx.note} · {formatDateTime(tx.createdAt, timeZone)}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div
                            className={clsx(
                              "font-semibold tabular-nums",
                              tx.amountCents > 0 ? "text-success" : "text-danger",
                            )}
                          >
                            {formatMoney(tx.amountCents, currency, { signed: true })}
                          </div>
                          <div className="text-[11px] tabular-nums text-ink-muted">
                            After: {formatMoney(tx.balanceAfterCents, currency)}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>
        ) : null}
      </div>

      {student ? (
        <>
          <StudentFormModal
            open={editOpen}
            student={student}
            currency={currency}
            onClose={() => setEditOpen(false)}
            onSaved={() => void refresh()}
          />
          <TopUpModal
            student={topUpOpen ? student : null}
            currency={currency}
            onClose={() => setTopUpOpen(false)}
            onSuccess={() => void refresh()}
          />
          <AdjustBalanceModal
            student={adjustOpen ? student : null}
            currency={currency}
            onClose={() => setAdjustOpen(false)}
            onSuccess={() => void refresh()}
          />
          <LessonModal
            open={lessonOpen}
            lesson={null}
            initialStudentId={student.id}
            students={[student]}
            currency={currency}
            timeZone={timeZone}
            onClose={() => setLessonOpen(false)}
            onSaved={() => void refresh()}
          />
        </>
      ) : null}
    </AppShell>
  );
}
