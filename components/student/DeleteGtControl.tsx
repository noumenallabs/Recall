'use client';

import {lazy, Suspense, useState} from 'react';
import {useRouter} from 'next/navigation';
import {deleteGtAction} from '../../app/student-actions';
import {markDataChanged} from '../../lib/data-freshness';
import {createResilient} from '../../lib/resilient-action';
import {Button} from '../ui/Button';
import {useAnnouncer} from '../ui/LiveRegion';

const DeleteGtSheet = lazy(() => import('./DeleteGtSheet'));

const resilientDeleteGt = createResilient(deleteGtAction, {onSuccess: markDataChanged});
const previewDeleteGt = async (): Promise<{ok: true; data: boolean}> => ({ok: true, data: true});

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
    const r = preview ? await previewDeleteGt() : await resilientDeleteGt(gtId);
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
          if (busy) return;
          setError(null);
          setOpen(true);
        }}
      >
        Delete test
      </Button>

      {open ? (
        <Suspense fallback={null}>
          <DeleteGtSheet
            gtName={gtName}
            traps={traps}
            busy={busy}
            error={error}
            onClose={() => setOpen(false)}
            onConfirm={() => void confirmDelete()}
          />
        </Suspense>
      ) : null}
    </>
  );
}
