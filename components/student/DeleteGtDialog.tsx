"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "../ui/Button";
import { Sheet } from "../ui/Sheet";
import { useAnnouncer } from "../ui/LiveRegion";
import { useStudentActions } from "./actions-context";
import { plural } from "./format";

export type DeleteGtDialogProps = {
  gtId: string;
  gtName: string;
  traps: number;
  redirectTo?: string;
  onClose: () => void;
};

export function DeleteGtDialog({
  gtId,
  gtName,
  traps,
  redirectTo,
  onClose,
}: DeleteGtDialogProps) {
  const { actions: act } = useStudentActions();
  const router = useRouter();
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await act.deleteGtAction(gtId);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      announceAssertive(r.message);
      return;
    }
    onClose();
    announcePolite(`Deleted ${gtName}.`);
    if (redirectTo) {
      router.push(redirectTo);
      router.refresh();
    } else {
      router.refresh();
    }
  }

  return (
    <Sheet
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      title={`Delete ${gtName}?`}
    >
      <div className="rd-confirm-body">
        <p className="ui-small student-muted">
          {traps === 0
            ? "This removes the empty test from your history."
            : `This permanently deletes this test and its ${plural(traps, "logged trap", "logged traps")}, and updates your trap counts.`}
        </p>
        {error ? (
          <p className="student-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="rd-confirm-actions">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={(e) => {
              const dialog = e.currentTarget.closest("dialog");
              if (dialog?.open) dialog.close();
              else onClose();
            }}
          >
            Cancel
          </Button>
          <Button
            variant="danger-ghost"
            loading={busy}
            onClick={() => void confirmDelete()}
          >
            Delete test
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
