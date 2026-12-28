'use client';

import {useState, type SyntheticEvent} from 'react';
import dynamic from 'next/dynamic';
import type {BankSourceCounts, BankSubject, MockProfileId} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';

const loadSetBuilder = () => import('./SetBuilder').then((mod) => mod.SetBuilder);

const LazySetBuilder = dynamic(loadSetBuilder, {
  ssr: false,
  loading: () => (
    <div className="student-more__body">
      <p className="ui-small student-muted">Loading custom set builder…</p>
    </div>
  ),
});

function preloadSetBuilder() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  void loadSetBuilder().catch(() => {
    // Offline or transient prefetch failure; user can retry on open.
  });
}

export function SetBuilderDisclosure({
  subjects,
  initialCounts,
  initialSetSize,
  defaultProfile = 'neet-pg',
  preview = false,
}: {
  subjects: ReadonlyArray<BankSubject>;
  initialCounts: BankSourceCounts | null;
  initialSetSize?: SetSize;
  defaultProfile?: MockProfileId;
  preview?: boolean;
}) {
  const [hasOpened, setHasOpened] = useState(false);

  function handleToggle(e: SyntheticEvent<HTMLDetailsElement>) {
    if (e.currentTarget.open && !hasOpened) {
      setHasOpened(true);
    }
  }

  return (
    <details className="student-more rd-bank-builder__details" onToggle={handleToggle}>
      <summary onPointerEnter={preloadSetBuilder} onFocus={preloadSetBuilder}>
        Build a custom set
      </summary>
      {hasOpened ? (
        <LazySetBuilder
          embedded
          subjects={subjects}
          initialCounts={initialCounts}
          initialSetSize={initialSetSize}
          defaultProfile={defaultProfile}
          preview={preview}
        />
      ) : null}
    </details>
  );
}
