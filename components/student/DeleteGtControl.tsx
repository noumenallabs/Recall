'use client';

import {useState} from 'react';
import dynamic from 'next/dynamic';
import {Button} from '../ui/Button';

const DeleteGtDialog = dynamic(
  () => import('./DeleteGtDialog').then((mod) => mod.DeleteGtDialog),
  {ssr: false},
);

export function DeleteGtControl({
  gtId,
  gtName,
  traps,
  redirectTo,
  compact = false,
}: {
  gtId: string;
  gtName: string;
  traps: number;
  redirectTo?: string;
  preview?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="danger-ghost"
        size={compact ? 'md' : 'lg'}
        className={compact ? 'mt2-row-delete ui-print-hide' : 'ui-print-hide'}
        aria-label={compact ? `Delete test ${gtName}` : undefined}
        onClick={() => setOpen(true)}
      >
        Delete test
      </Button>

      {open ? (
        <DeleteGtDialog
          gtId={gtId}
          gtName={gtName}
          traps={traps}
          redirectTo={redirectTo}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
