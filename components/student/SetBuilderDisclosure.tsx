'use client';

import {useState, type SyntheticEvent} from 'react';
import dynamic from 'next/dynamic';
import type {BankSourceCounts, BankSubject, MockProfileId} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';

const loadSetBuilder = () => import('./SetBuilder').then((mod) => mod.SetBuilder);

const SetBuilderLoading = () => (
  <div className="student-more__body">
    <p className="ui-small student-muted">Loading custom set builder…</p>
  </div>
);

const LazySetBuilder = dynamic(loadSetBuilder, {ssr: false, loading: SetBuilderLoading});

const preloadSetBuilder = () => preloadWhenOnline(loadSetBuilder);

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
  const [Builder, setBuilder] = useState(() => LazySetBuilder);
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
        <LazyPanelBoundary
          label="Custom set builder"
          onRetry={() => setBuilder(() => dynamic(loadSetBuilder, {ssr: false, loading: SetBuilderLoading}))}
        >
          <Builder
            embedded
            subjects={subjects}
            initialCounts={initialCounts}
            initialSetSize={initialSetSize}
            defaultProfile={defaultProfile}
            preview={preview}
          />
        </LazyPanelBoundary>
      ) : null}
    </details>
  );
}
