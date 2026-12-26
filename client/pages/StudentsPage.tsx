import { STUDENT_COLOR_META } from "@shared/constants";
import { formatMoney } from "@shared/money";
import type { ReferralInvite, Student } from "@shared/types";
import { clsx } from "clsx";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { getReferralInvite, rotateReferralInvite } from "@/api/invites";
import { createStudentInvite, deleteStudent, listStudents, updateStudent } from "@/api/students";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/Button";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Input } from "@/components/Field";
import { Spinner } from "@/components/Spinner";
import { StudentFormModal } from "@/features/students/StudentFormModal";
import { TopUpModal } from "@/features/students/TopUpModal";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";

type FilterTab = "active" | "debt" | "archived";

export function StudentsPage() {
  const user = useAuthStore((s) => s.user);
  const pushToast = useUiStore((s) => s.pushToast);
  const currency = user?.currency ?? "RUB";

  const [students, setStudents] = useState<Student[] | null>(null);
  const [referral, setReferral] = useState<ReferralInvite | null>(null);
  const [rotatingRef, setRotatingRef] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<FilterTab>("active");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Student | null>(null);
  const [topUpTarget, setTopUpTarget] = useState<Student | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [list, inv] = await Promise.all([listStudents(true), getReferralInvite()]);
      setStudents(list);
      setReferral(inv);
    } catch (err) {
      setError(describeApiError(err));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const stats = useMemo(() => {
    const active = (students ?? []).filter((s) => s.archivedAt === null);
    let prepaid = 0;
    let debt = 0;
    for (const s of active) {
      if (s.balanceCents >= 0) prepaid += s.balanceCents;
      else debt += s.balanceCents;
    }
    return { activeCount: active.length, prepaid, debt, net: prepaid + debt };
  }, [students]);

  const filtered = useMemo(() => {
    if (!students) return [];
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (tab === "archived" && s.archivedAt === null) return false;
      if (tab === "active" && s.archivedAt !== null) return false;
      if (tab === "debt" && (s.archivedAt !== null || s.balanceCents >= 0)) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.contact.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [students, tab, search]);

  const copyReferral = async () => {
    if (!referral) return;
    const full = `${window.location.origin}${referral.url}`;
    await navigator.clipboard.writeText(full).catch(() => undefined);
    pushToast({ message: "Referral invite link copied.", tone: "info" });
  };

  const rotateReferral = async () => {
    setRotatingRef(true);
    try {
      const next = await rotateReferralInvite();
      setReferral(next);
      pushToast({ message: "Previous referral link revoked; new link ready.", tone: "info" });
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    } finally {
      setRotatingRef(false);
    }
  };

  const copyStudentLink = async (stu: Student) => {
    try {
      const res = await createStudentInvite(stu.id);
      const full = `${window.location.origin}${res.url}`;
      await navigator.clipboard.writeText(full).catch(() => undefined);
      pushToast({ message: `Invite link for ${stu.name} copied.`, tone: "info" });
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    }
  };

  const toggleArchive = async (stu: Student) => {
    try {
      await updateStudent(stu.id, { archived: stu.archivedAt === null });
      await refresh();
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteStudent(deleteTarget.id);
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      pushToast({ message: describeApiError(err), tone: "error" });
    } finally {
      setDeleting(false);
    }
  };

  const referralUrl = referral ? `${window.location.origin}${referral.url}` : "";

  return (
    <AppShell
      primaryAction={
        <Button
          variant="primary"
          size="sm"
          icon={<Plus size={15} />}
          onClick={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        >
          Add student
        </Button>
      }
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-5">
        {/* Referral invite banner */}
        {referral ? (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 shadow-xs">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-ink">Student referral link</div>
              <p className="truncate text-[12px] text-ink-muted">
                Share this link so students can sign up and automatically join your list:{" "}
                <span className="font-mono text-ink-soft">{referralUrl}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" icon={<Copy size={13} />} onClick={() => void copyReferral()}>
                Copy link
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<RefreshCw size={13} />}
                disabled={rotatingRef}
                onClick={() => void rotateReferral()}
                title="Revoke current link and generate a new one"
              >
                Reset
              </Button>
            </div>
          </div>
        ) : null}

        {/* Summary strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
            <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Active students</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-ink">{stats.activeCount}</div>
          </div>
          <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
            <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Prepaid balance</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-success">
              {formatMoney(stats.prepaid, currency)}
            </div>
          </div>
          <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
            <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Outstanding debt</div>
            <div
              className={clsx(
                "mt-1 text-lg font-semibold tabular-nums",
                stats.debt < 0 ? "text-danger" : "text-ink-muted",
              )}
            >
              {formatMoney(stats.debt, currency)}
            </div>
          </div>
          <div className="rounded-md border border-line bg-surface p-3.5 shadow-xs">
            <div className="text-[11px] font-medium uppercase tracking-wide text-ink-muted">Net balance</div>
            <div className="mt-1 text-lg font-semibold tabular-nums text-ink">
              {formatMoney(stats.net, currency)}
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-sm border border-line bg-surface p-0.5">
            {(
              [
                ["active", "Active"],
                ["debt", "Negative balance"],
                ["archived", "Archived"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={clsx(
                  "cursor-pointer rounded-xs px-3 py-1 text-[12px] font-medium transition-colors",
                  tab === key ? "bg-accent text-white" : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or contact…"
              className="pl-8"
            />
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

        {students === null && !error ? (
          <div className="mt-8 flex justify-center">
            <Spinner size={24} />
          </div>
        ) : null}

        {students !== null && filtered.length === 0 ? (
          <div className="mt-5 flex flex-col items-center gap-3 rounded-md border border-dashed border-line-strong bg-surface px-6 py-14 text-center">
            <p className="text-[15px] font-medium text-ink">
              {students.length === 0 ? "No students yet" : "No matching students"}
            </p>
            <p className="max-w-sm text-[13px] text-ink-muted">
              {students.length === 0
                ? "Add students manually or share your referral invite link above."
                : "Try clearing your search or switching tabs."}
            </p>
            {students.length === 0 ? (
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => {
                  setEditing(null);
                  setFormOpen(true);
                }}
              >
                Add student
              </Button>
            ) : null}
          </div>
        ) : null}

        {students !== null && filtered.length > 0 ? (
          <div className="mt-4 overflow-hidden rounded-md border border-line bg-surface shadow-xs">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface-sunken text-[11px] font-medium uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2.5">Student</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Contact</th>
                  <th className="px-4 py-2.5 text-right">Lesson rate</th>
                  <th className="px-4 py-2.5 text-right">Balance</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {filtered.map((stu) => {
                  const meta = STUDENT_COLOR_META[stu.color];
                  const lessonsLeft =
                    stu.defaultRateCents > 0 ? Math.floor(stu.balanceCents / stu.defaultRateCents) : null;
                  return (
                    <tr key={stu.id} className="hover:bg-surface-sunken/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <Link
                            to={`/students/${stu.id}`}
                            className="flex items-center gap-2.5 font-medium text-ink hover:underline"
                          >
                            <span className="h-2.5 w-2.5 shrink-0 rounded-pill" style={{ backgroundColor: meta.dot }} />
                            <span>{stu.name}</span>
                          </Link>
                          {stu.studentUserId ? (
                            <span title="Linked to student account" className="text-success">
                              <UserCheck size={13} />
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="hidden px-4 py-3 text-ink-muted sm:table-cell">
                        {stu.contact || "—"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-ink-soft">
                        {stu.defaultRateCents > 0 ? formatMoney(stu.defaultRateCents, currency) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div
                          className={clsx(
                            "font-semibold tabular-nums",
                            stu.balanceCents < 0
                              ? "text-danger"
                              : stu.balanceCents > 0
                                ? "text-success"
                                : "text-ink",
                          )}
                        >
                          {formatMoney(stu.balanceCents, currency)}
                        </div>
                        {lessonsLeft !== null ? (
                          <div className="text-[11px] text-ink-muted">
                            {lessonsLeft >= 0
                              ? `${lessonsLeft} ${lessonsLeft === 1 ? "lesson" : "lessons"}`
                              : "Debt"}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" icon={<Wallet size={13} />} onClick={() => setTopUpTarget(stu)}>
                            Top up
                          </Button>
                          {!stu.studentUserId ? (
                            <button
                              type="button"
                              title="Copy invite link for this student"
                              aria-label={`Invite ${stu.name}`}
                              onClick={() => void copyStudentLink(stu)}
                              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                            >
                              <Link2 size={14} />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            title="Edit student"
                            aria-label={`Edit ${stu.name}`}
                            onClick={() => {
                              setEditing(stu);
                              setFormOpen(true);
                            }}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            title={stu.archivedAt === null ? "Archive" : "Restore"}
                            aria-label={stu.archivedAt === null ? `Archive ${stu.name}` : `Restore ${stu.name}`}
                            onClick={() => void toggleArchive(stu)}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-surface-muted hover:text-ink"
                          >
                            {stu.archivedAt === null ? <Archive size={14} /> : <ArchiveRestore size={14} />}
                          </button>
                          <button
                            type="button"
                            title="Delete"
                            aria-label={`Delete ${stu.name}`}
                            onClick={() => setDeleteTarget(stu)}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm text-ink-muted hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <StudentFormModal
        open={formOpen}
        student={editing}
        currency={currency}
        onClose={() => setFormOpen(false)}
        onSaved={() => void refresh()}
      />

      <TopUpModal
        student={topUpTarget}
        currency={currency}
        onClose={() => setTopUpTarget(null)}
        onSuccess={() => void refresh()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete student?"
        description={
          deleteTarget
            ? `Remove "${deleteTarget.name}" along with their scheduled lessons and balance ledger? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete student"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />
    </AppShell>
  );
}
