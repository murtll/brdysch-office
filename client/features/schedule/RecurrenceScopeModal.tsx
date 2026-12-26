import type { EditScope } from "@shared/types";
import { clsx } from "clsx";
import { useEffect, useState } from "react";
import { Button } from "@/components/Button";
import { Modal } from "@/components/Modal";

export interface RecurrenceScopeModalProps {
  open: boolean;
  mode: "move" | "delete" | "edit";
  title?: string;
  description?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (scope: EditScope) => void;
}

const LABELS: Record<
  RecurrenceScopeModalProps["mode"],
  { heading: string; desc: string; single: string; following: string; all: string; action: string }
> = {
  move: {
    heading: "Reschedule recurring lesson",
    desc: "Choose which occurrences of this lesson should be updated.",
    single: "Only this lesson",
    following: "This and following lessons",
    all: "All lessons in the series",
    action: "Apply",
  },
  edit: {
    heading: "Edit recurring lesson",
    desc: "Choose which occurrences of this lesson should be updated.",
    single: "Only this lesson",
    following: "This and following lessons",
    all: "All lessons in the series",
    action: "Save",
  },
  delete: {
    heading: "Delete recurring lesson",
    desc: "Past completed lessons will be refunded only if you delete the entire series.",
    single: "Only this lesson (mark cancelled)",
    following: "This and following lessons",
    all: "All lessons in the series",
    action: "Delete",
  },
};

export function RecurrenceScopeModal({
  open,
  mode,
  title,
  description,
  busy = false,
  onCancel,
  onConfirm,
}: RecurrenceScopeModalProps) {
  const [scope, setScope] = useState<EditScope>("single");
  const copy = LABELS[mode];

  useEffect(() => {
    if (open) setScope("single");
  }, [open]);

  return (
    <Modal
      open={open}
      onClose={busy ? () => undefined : onCancel}
      title={title ?? copy.heading}
      description={description ?? copy.desc}
      width="sm"
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={mode === "delete" ? "danger" : "primary"}
            onClick={() => onConfirm(scope)}
            disabled={busy}
          >
            {busy ? "Working…" : copy.action}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {(
          [
            ["single", copy.single],
            ["following", copy.following],
            ["all", copy.all],
          ] as const
        ).map(([value, label]) => {
          const checked = scope === value;
          return (
            <label
              key={value}
              className={clsx(
                "flex cursor-pointer items-center gap-2.5 rounded-sm border px-3 py-2 text-[13px] transition-colors",
                checked
                  ? "border-accent bg-accent-soft/50 font-medium text-ink"
                  : "border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink",
              )}
            >
              <input
                type="radio"
                name="recurrence-scope"
                value={value}
                checked={checked}
                onChange={() => setScope(value)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={clsx(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-pill border transition-colors",
                  checked ? "border-accent bg-accent" : "border-line-strong bg-surface",
                )}
              >
                {checked ? <span className="h-1.5 w-1.5 rounded-pill bg-white" /> : null}
              </span>
              <span>{label}</span>
            </label>
          );
        })}
      </div>
    </Modal>
  );
}
