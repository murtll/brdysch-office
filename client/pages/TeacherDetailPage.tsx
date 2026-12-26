import { formatMoney } from "@shared/money";
import type { BalanceTransaction, CalendarLesson, TeacherRelation, TransactionKind } from "@shared/types";
import { clsx } from "clsx";
import { ArrowLeft, Check, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { getTeacherDetail } from "@/api/teachers";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Spinner";
import { browserTimeZone, formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";

const TX_LABEL: Record<TransactionKind, string> = {
  topup: "Top-up",
  adjustment: "Adjustment",
  lesson_charge: "Lesson charge",
  lesson_refund: "Refund",
};

export function TeacherDetailPage() {
  const { teacherRecordId } = useParams<{ teacherRecordId: string }>();
  const user = useAuthStore((s) => s.user);
  const timeZone = user?.timezone ?? browserTimeZone();

  const [teacher, setTeacher] = useState<TeacherRelation | null>(null);
  const [transactions, setTransactions] = useState<BalanceTransaction[]>([]);
  const [lessons, setLessons] = useState<CalendarLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!teacherRecordId) return;
    setError(null);
    try {
      const detail = await getTeacherDetail(teacherRecordId);
      setTeacher(detail.teacher);
      setTransactions(detail.transactions);
      setLessons(detail.lessons);
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setLoading(false);
    }
  }, [teacherRecordId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-5">
        <div className="mb-4 flex items-center gap-2 text-[13px] text-ink-muted">
          <Link to="/teachers" className="inline-flex items-center gap-1.5 hover:text-ink">
            <ArrowLeft size={14} />
            Teachers
          </Link>
          {teacher ? (
            <>
              <span>/</span>
              <span className="text-ink">{teacher.teacherName}</span>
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

        {teacher ? (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="flex items-center gap-4 rounded-md border border-line bg-surface p-5 shadow-xs md:col-span-2">
                <Avatar
                  name={teacher.teacherName}
                  src={teacher.teacherAvatarUrl}
                  colorKey={teacher.teacherId}
                  size="md"
                  className="h-12 w-12 text-base"
                />
                <div>
                  <h1 className="text-lg font-semibold text-ink">{teacher.teacherName}</h1>
                  <p className="text-[13px] text-ink-muted">
                    {teacher.teacherEmail}
                    {teacher.defaultRateCents > 0
                      ? ` · Hourly rate: ${formatMoney(teacher.defaultRateCents, teacher.currency)}/h`
                      : ""}
                  </p>
                </div>
              </div>

              <div className="flex flex-col justify-center rounded-md border border-line bg-surface p-5 shadow-xs">
                <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                  Your balance
                </div>
                <div
                  className={clsx(
                    "mt-1 text-2xl font-semibold tabular-nums",
                    teacher.balanceCents < 0
                      ? "text-danger"
                      : teacher.balanceCents > 0
                        ? "text-success"
                        : "text-ink",
                  )}
                >
                  {formatMoney(teacher.balanceCents, teacher.currency)}
                </div>
                {teacher.defaultRateCents > 0 ? (
                  <div className="mt-0.5 text-[12px] text-ink-muted">
                    {teacher.balanceCents >= 0
                      ? `${Math.floor(teacher.balanceCents / teacher.defaultRateCents)} prepaid hours`
                      : "Balance is in debt"}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-md border border-line bg-surface shadow-xs">
                <div className="flex items-center justify-between border-b border-line px-4 py-3">
                  <h2 className="text-sm font-semibold text-ink">Lessons</h2>
                  <Link to="/schedule" className="text-[12px] font-medium text-accent hover:underline">
                    Open calendar
                  </Link>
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
                          <div
                            className={clsx(
                              "truncate font-medium text-ink",
                              l.status === "cancelled" && "line-through opacity-60",
                            )}
                          >
                            {l.title || teacher.teacherName}
                          </div>
                          <div className="text-[12px] text-ink-muted">{formatDateTime(l.startAt, timeZone)}</div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tabular-nums font-medium text-ink-soft">
                            {formatMoney(l.priceCents, teacher.currency)}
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

              <section className="rounded-md border border-line bg-surface shadow-xs">
                <div className="border-b border-line px-4 py-3">
                  <h2 className="text-sm font-semibold text-ink">Balance history</h2>
                </div>
                {transactions.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[13px] text-ink-muted">No balance transactions yet.</p>
                ) : (
                  <ul className="divide-y divide-line">
                    {transactions.map((tx) => (
                      <li key={tx.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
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
                            {formatMoney(tx.amountCents, teacher.currency, { signed: true })}
                          </div>
                          <div className="text-[11px] tabular-nums text-ink-muted">
                            After: {formatMoney(tx.balanceAfterCents, teacher.currency)}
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
    </AppShell>
  );
}
