import { STUDENT_COLORS, STUDENT_COLOR_META } from "@shared/constants";
import { centsToInputValue, parseMoneyToCents } from "@shared/money";
import type { CurrencyCode, Student, StudentColor } from "@shared/types";
import { clsx } from "clsx";
import { useEffect, useState, type FormEvent } from "react";
import { describeApiError } from "@/api/client";
import { createStudent, updateStudent } from "@/api/students";
import { Button } from "@/components/Button";
import { Field, Input, TextArea } from "@/components/Field";
import { Modal } from "@/components/Modal";
import { useAuthStore } from "@/store/authStore";

export interface StudentFormModalProps {
  open: boolean;
  student: Student | null;
  currency: CurrencyCode;
  onClose: () => void;
  onSaved: (student: Student) => void;
}

export function StudentFormModal({ open, student, currency, onClose, onSaved }: StudentFormModalProps) {
  const isEdit = student !== null;
  const userDefaultRateCents = useAuthStore((s) => s.user?.defaultRateCents ?? 0);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [color, setColor] = useState<StudentColor>("blue");
  const [rateRaw, setRateRaw] = useState("");
  const [initialBalanceRaw, setInitialBalanceRaw] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (student) {
      setName(student.name);
      setContact(student.contact);
      setColor(student.color);
      setRateRaw(student.defaultRateCents > 0 ? centsToInputValue(student.defaultRateCents) : "");
      setInitialBalanceRaw("");
      setNotes(student.notes);
    } else {
      setName("");
      setContact("");
      setColor("blue");
      setRateRaw(userDefaultRateCents > 0 ? centsToInputValue(userDefaultRateCents) : "");
      setInitialBalanceRaw("");
      setNotes("");
    }
  }, [open, student, userDefaultRateCents]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a student name.");
      return;
    }
    const rateCents = rateRaw.trim() === "" ? 0 : parseMoneyToCents(rateRaw);
    if (rateCents === null) {
      setError("Enter a valid default lesson rate.");
      return;
    }
    let initialBalanceCents = 0;
    if (!isEdit && initialBalanceRaw.trim() !== "") {
      const parsed = parseMoneyToCents(initialBalanceRaw, { allowNegative: true });
      if (parsed === null) {
        setError("Enter a valid initial balance.");
        return;
      }
      initialBalanceCents = parsed;
    }

    setBusy(true);
    setError(null);
    try {
      const saved = isEdit
        ? await updateStudent(student.id, {
            name: trimmed,
            contact: contact.trim(),
            color,
            defaultRateCents: rateCents,
            notes: notes.trim(),
          })
        : await createStudent({
            name: trimmed,
            contact: contact.trim(),
            color,
            defaultRateCents: rateCents,
            initialBalanceCents,
            notes: notes.trim(),
          });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onClose}
      title={isEdit ? "Edit student" : "Add student"}
      width="md"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || name.trim().length === 0}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Add student"}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" htmlFor="stu-name">
            <Input
              id="stu-name"
              value={name}
              maxLength={80}
              required
              placeholder="Alisa Smirnova"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="Contact" htmlFor="stu-contact" hint="Email (auto-links if student joins via invite), Telegram, or phone.">
            <Input
              id="stu-contact"
              value={contact}
              maxLength={120}
              placeholder="@alisa_s"
              onChange={(e) => setContact(e.target.value)}
            />
          </Field>
        </div>

        <div className={clsx("grid gap-4", isEdit ? "sm:grid-cols-1" : "sm:grid-cols-2")}>
          <Field label={`Hourly rate (${currency}/h)`} htmlFor="stu-rate" hint="Pre-filled from your default rate; lesson prices scale with duration.">
            <Input
              id="stu-rate"
              inputMode="decimal"
              value={rateRaw}
              placeholder="1500"
              onChange={(e) => setRateRaw(e.target.value)}
            />
          </Field>
          {!isEdit ? (
            <Field label={`Starting balance (${currency})`} htmlFor="stu-balance" hint="Optional; can be negative.">
              <Input
                id="stu-balance"
                inputMode="decimal"
                value={initialBalanceRaw}
                placeholder="0"
                onChange={(e) => setInitialBalanceRaw(e.target.value)}
              />
            </Field>
          ) : null}
        </div>

        <Field label="Calendar color">
          <div className="flex flex-wrap gap-2">
            {STUDENT_COLORS.map((c) => {
              const meta = STUDENT_COLOR_META[c];
              const selected = color === c;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={meta.label}
                  title={meta.label}
                  className={clsx(
                    "flex h-7 cursor-pointer items-center gap-1.5 rounded-sm border px-2 text-[12px] transition-colors",
                    selected
                      ? "border-ink bg-surface-muted font-medium text-ink"
                      : "border-line bg-surface text-ink-soft hover:bg-surface-muted",
                  )}
                >
                  <span className="h-2.5 w-2.5 rounded-pill" style={{ backgroundColor: meta.dot }} />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Notes" htmlFor="stu-notes">
          <TextArea
            id="stu-notes"
            rows={3}
            maxLength={2000}
            value={notes}
            placeholder="Goals, level, textbooks, parent contact..."
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
