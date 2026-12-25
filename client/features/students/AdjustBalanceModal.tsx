import { formatMoney, parseMoneyToCents } from "@shared/money";
import type { CurrencyCode, Student } from "@shared/types";
import { useEffect, useState, type FormEvent } from "react";
import { describeApiError } from "@/api/client";
import { adjustStudentBalance } from "@/api/students";
import { Button } from "@/components/Button";
import { Field, Input } from "@/components/Field";
import { Modal } from "@/components/Modal";

export interface AdjustBalanceModalProps {
  student: Student | null;
  currency: CurrencyCode;
  onClose: () => void;
  onSuccess: (student: Student) => void;
}

export function AdjustBalanceModal({ student, currency, onClose, onSuccess }: AdjustBalanceModalProps) {
  const [deltaRaw, setDeltaRaw] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!student) return;
    setError(null);
    setDeltaRaw("");
    setNote("");
  }, [student]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!student) return;
    const cents = parseMoneyToCents(deltaRaw, { allowNegative: true });
    if (cents === null || cents === 0) {
      setError("Enter a non-zero positive or negative amount.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await adjustStudentBalance(student.id, cents, note.trim() || undefined);
      onSuccess(res.student);
      onClose();
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={student !== null}
      onClose={busy ? () => undefined : onClose}
      title={student ? `Adjust balance — ${student.name}` : "Adjust balance"}
      description={
        student ? `Current balance: ${formatMoney(student.balanceCents, currency)}` : undefined
      }
      width="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void submit()} disabled={busy || deltaRaw.trim() === ""}>
            {busy ? "Saving…" : "Apply adjustment"}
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

        <Field
          label={`Adjustment (${currency})`}
          htmlFor="adj-amount"
          hint="Use a negative number (e.g. -500) to subtract, positive to add."
        >
          <Input
            id="adj-amount"
            inputMode="decimal"
            value={deltaRaw}
            placeholder="-500"
            onChange={(e) => setDeltaRaw(e.target.value)}
          />
        </Field>

        <Field label="Reason" htmlFor="adj-note">
          <Input
            id="adj-note"
            value={note}
            maxLength={200}
            placeholder="Manual correction"
            onChange={(e) => setNote(e.target.value)}
          />
        </Field>
      </form>
    </Modal>
  );
}
