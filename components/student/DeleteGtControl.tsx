'use client';

import {useState} from 'react';
import dynamic from 'next/dynamic';
import {useRouter} from 'next/navigation';
import {deleteGtAction} from '../../app/student-actions';
import {markDataChanged} from '../../lib/data-freshness';
import {createResilient} from '../../lib/resilient-action';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';
import {plural} from './format';

const Sheet = dynamic(() => import('../ui/Sheet').then((m) => m.Sheet), {ssr: false});
const deleteGtResilient = createResilient(deleteGtAction, {onSuccess: markDataChanged});

export function DeleteGtControl({
  gtId,
  gtName,
  traps,
  redirectTo,
  preview = false,
  compact = false,
}: {
  gtId: string;
  gtName: string;
  traps: number;
  redirectTo?: string;
  preview?: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = preview
      ? await new Promise<{ok: true; data: true}>((resolve) => setTimeout(() => resolve({ok: true, data: true}), 350))
      : await deleteGtResilient(gtId);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      announceAssertive(r.message);
      return;
    }
    setOpen(false);
    announcePolite(`Deleted ${gtName}.`);
    if (redirectTo) {
      router.push(redirectTo);
      router.refresh();
    } else {
      router.refresh();
    }
  }

  return (
    <>
      <Button
        variant="danger-ghost"
        size={compact ? 'md' : 'lg'}
        className={compact ? 'mt2-row-delete' : undefined}
        aria-label={compact ? `Delete test ${gtName}` : undefined}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Delete test
      </Button>

      {open ? (
        <Sheet
          open
          onClose={() => {
            if (!busy) setOpen(false);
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
                  else setOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button variant="danger-ghost" loading={busy} onClick={() => void confirmDelete()}>
                Delete test
              </Button>
            </div>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}
