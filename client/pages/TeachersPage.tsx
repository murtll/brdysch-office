import { STUDENT_COLOR_META } from "@shared/constants";
import { formatMoney } from "@shared/money";
import type { TeacherRelation } from "@shared/types";
import { clsx } from "clsx";
import { Calendar, GraduationCap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { listTeachers } from "@/api/teachers";
import { AppShell } from "@/components/AppShell";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Spinner } from "@/components/Spinner";

export function TeachersPage() {
  const [teachers, setTeachers] = useState<TeacherRelation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setTeachers(await listTeachers());
    } catch (err) {
      setError(describeApiError(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <AppShell
      primaryAction={
        <Link to="/schedule">
          <Button size="sm" icon={<Calendar size={14} />}>
            Schedule
          </Button>
        </Link>
      }
    >
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-[15px] font-semibold text-ink">My teachers</h1>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              Teachers who invited you. Click a teacher to view your balance history and lessons.
            </p>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-center justify-between rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
          >
            <span>{error}</span>
            <Button size="sm" onClick={() => void refresh()}>
              Retry
            </Button>
          </div>
        ) : null}

        {teachers === null && !error ? (
          <div className="mt-8 flex justify-center">
            <Spinner size={24} />
          </div>
        ) : null}

        {teachers !== null && teachers.length === 0 ? (
          <div className="mt-5 flex flex-col items-center gap-3 rounded-md border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
            <GraduationCap size={24} className="text-ink-muted" />
            <p className="text-[15px] font-medium text-ink">No teachers yet</p>
            <p className="max-w-sm text-[13px] text-ink-muted">
              Ask your teacher for an invite link. Once you accept it, they will appear here and your lessons will show up in Schedule.
            </p>
          </div>
        ) : null}

        {teachers !== null && teachers.length > 0 ? (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {teachers.map((t) => {
              const meta = STUDENT_COLOR_META[t.color];
              const lessonsLeft =
                t.defaultRateCents > 0 ? Math.floor(t.balanceCents / t.defaultRateCents) : null;
              return (
                <Link
                  key={t.studentRecordId}
                  to={`/teachers/${t.studentRecordId}`}
                  className="flex flex-col justify-between rounded-md border border-line bg-surface p-4 shadow-xs transition-shadow hover:border-line-strong hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={t.teacherName}
                        src={t.teacherAvatarUrl}
                        colorKey={t.teacherId}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{t.teacherName}</div>
                        <div className="truncate text-[12px] text-ink-muted">{t.teacherEmail}</div>
                      </div>
                    </div>
                    <span
                      className="mt-1 h-2.5 w-2.5 shrink-0 rounded-pill"
                      style={{ backgroundColor: meta.dot }}
                    />
                  </div>

                  <div className="mt-4 flex items-end justify-between border-t border-line pt-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-wide text-ink-muted">Your balance</div>
                      <div
                        className={clsx(
                          "text-base font-semibold tabular-nums",
                          t.balanceCents < 0
                            ? "text-danger"
                            : t.balanceCents > 0
                              ? "text-success"
                              : "text-ink",
                        )}
                      >
                        {formatMoney(t.balanceCents, t.currency)}
                      </div>
                    </div>
                    {lessonsLeft !== null ? (
                      <div className="text-[12px] text-ink-muted">
                        {lessonsLeft >= 0
                          ? `${lessonsLeft} ${lessonsLeft === 1 ? "lesson" : "lessons"}`
                          : "Debt"}
                      </div>
                    ) : null}
                  </div>
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
