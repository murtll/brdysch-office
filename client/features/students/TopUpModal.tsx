import { centsToInputValue, formatMoney, parseMoneyToCents } from "@shared/money";
import type { CurrencyCode, Student } from "@shared/types";
import { useEffect, useState, type FormEvent } from "react";
import { describeApiError } from "@/api/client";
import { topUpStudent } from "@/api/students";
import { Button } from "@/components/Button";
import { Field, Input } from "@/components/Field";
import { Modal } from "@/components/Modal";

export interface TopUpModalProps {
  student: Student | null;
  currency: CurrencyCode;
  onClose: () => void;
  onSuccess: (student: Student) => void;
}

export function TopUpModal({ student, currency, onClose, onSuccess }: TopUpModalProps) {
  const [amountRaw, setAmountRaw] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!student) return;
    setError(null);
    setAmountRaw(student.defaultRateCents > 0 ? centsToInputValue(student.defaultRateCents) : "");
    setNote("");
  }, [student]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!student) return;
    const cents = parseMoneyToCents(amountRaw);
    if (cents === null || cents <= 0) {
      setError("Enter a positive amount.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await topUpStudent(student.id, cents, note.trim() || undefined);
      onSuccess(res.student);
      onClose();
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const presets = student && student.defaultRateCents > 0 ? [1, 4, 8] : [];

  return (
    <Modal
      open={student !== null}
      onClose={busy ? () => undefined : onClose}
      title={student ? `Top up balance — ${student.name}` : "Top up balance"}
      description={
        student ? `Current balance: ${formatMoney(student.balanceCents, currency)}` : undefined
      }
      width="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || amountRaw.trim() === ""}>
            {busy ? "Saving…" : "Add funds"}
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

        {presets.length > 0 && student ? (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((count) => {
              const cents = student.defaultRateCents * count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => setAmountRaw(centsToInputValue(cents))}
                  className="cursor-pointer rounded-sm border border-line bg-surface-sunken px-2.5 py-1 text-[12px] text-ink-soft hover:border-line-strong hover:bg-surface-muted hover:text-ink"
                >
                  +{count} {count === 1 ? "lesson" : "lessons"} ({formatMoney(cents, currency)})
                </button>
              );
            })}
          </div>
        ) : null}

        <Field label={`Amount (${currency})`} htmlFor="topup-amount">
          <Input
            id="topup-amount"
            inputMode="decimal"
            value={amountRaw}
            placeholder="1500"
            onChange={(e) => setAmountRaw(e.target.value)}
          />
        </Field>

        <Field label="Note" htmlFor="topup-note" hint="Optional (e.g. Card transfer, Cash).">
          <Input
            id="topup-note"
            value={note}
            maxLength={200}
            placeholder="Bank transfer"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
