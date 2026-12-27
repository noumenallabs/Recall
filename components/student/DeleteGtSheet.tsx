'use client';

import {Button} from '../ui/Button';
import {Sheet} from '../ui/Sheet';
import {plural} from './format';

export default function DeleteGtSheet({
  gtName,
  traps,
  busy,
  error,
  onClose,
  onConfirm,
}: {
  gtName: string;
  traps: number;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: () => void;
}) {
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
            ? 'This removes the empty test from your history.'
            : `This permanently deletes this test and its ${plural(traps, 'logged trap', 'logged traps')}, and updates your trap counts.`}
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
              const dialog = e.currentTarget.closest('dialog');
              if (dialog?.open) dialog.close();
              else onClose();
            }}
          >
            Cancel
          </Button>
          <Button variant="danger-ghost" loading={busy} onClick={onConfirm}>
            Delete test
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
