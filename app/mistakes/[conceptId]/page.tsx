'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { useRecall } from '../../../components/recall/RecallProvider';
import {
  EmptyState,
  formatShortDate,
  HeldBackBanner,
  SkeletonCard,
  StatusChip,
} from '../../../components/recall/UiPrimitives';
import type { MissReason } from '../../../lib/recall/types';

const REASONS: Array<{ value: MissReason; label: string }> = [
  { value: 'didnt_know', label: "Didn't know" },
  { value: 'confused', label: 'Confused' },
  { value: 'misread', label: 'Misread' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'guessed', label: 'Guessed' },
];

export default function MistakeDetailPage() {
  const params = useParams<{ conceptId: string }>();
  const { data, loading, updateAttemptReason, openLogMiss } = useRecall();

  if (loading || !data) {
    return (
      <AppShell activeNav="mistakes">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const unitId = (params?.conceptId ?? '').toUpperCase();
  const concept = data.concepts.find((c) => c.unitId === unitId);
  if (!concept) {
    return (
      <AppShell activeNav="mistakes">
        <EmptyState
          title="Concept not found"
          description="Return to the mistakes ledger."
          action={
            <Link href="/mistakes" className="rc-btn rc-btn-primary">
              Back to Mistakes
            </Link>
          }
        />
      </AppShell>
    );
  }

  const isHeldBack = !data.profile.pilotTestCompleted && data.arms[unitId] === 'CONTROL';
  const status = data.srs[unitId]?.status ?? 'unseen';

  const timeline = [
    ...data.attempts
      .filter((a) => a.unitId === unitId)
      .map((a) => ({ kind: 'attempt' as const, createdAt: a.createdAt, item: a })),
    ...data.externalMisses
      .filter((m) => m.unitId === unitId)
      .map((m) => ({ kind: 'miss' as const, createdAt: m.createdAt, item: m })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <AppShell activeNav="mistakes">
      <div className="rc-stack" style={{ gap: 16 }}>
        <Link href="/mistakes" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ width: 'fit-content', paddingLeft: 0 }}>
          <ArrowLeft size={16} /> Back to Mistakes
        </Link>

        <div className="rc-between">
          <div>
            <div className="rc-row" style={{ gap: 8 }}>
              <span className="rc-chip rc-mono">{concept.unitId}</span>
              <StatusChip status={isHeldBack ? 'held_back' : status} interactive={!isHeldBack} />
            </div>
            <h1 className="rc-h1" style={{ marginTop: 6 }}>
              {concept.title}
            </h1>
          </div>
          <div className="rc-row" style={{ gap: 8 }}>
            <button type="button" className="rc-btn rc-btn-sm" onClick={() => openLogMiss(unitId)}>
              <Plus size={14} /> Log miss
            </button>
            {!isHeldBack && (
              <Link href={`/session/${unitId}`} className="rc-btn rc-btn-primary rc-btn-sm">
                Practice <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>

        {isHeldBack && <HeldBackBanner releaseDate={data.profile.pilotReleaseDate} />}

        <section className="rc-stack" style={{ gap: 10 }}>
          <p className="rc-eyebrow">Concept timeline ({timeline.length} events)</p>
          {timeline.map((entry, i) =>
            entry.kind === 'attempt' ? (
              <div key={entry.item.id || i} className="rc-card rc-stack" style={{ gap: 8 }}>
                <div className="rc-between">
                  <div className="rc-row" style={{ gap: 8 }}>
                    <span
                      className={
                        entry.item.correct
                          ? 'rc-chip rc-chip-success'
                          : 'rc-chip rc-chip-danger'
                      }
                    >
                      {entry.item.correct ? 'Correct' : 'Wrong'} · {entry.item.confidence}
                    </span>
                    <span className="rc-chip">{entry.item.mode}</span>
                    <span className="rc-mono" style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                      {entry.item.questionId}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    {formatShortDate(entry.createdAt)}
                  </span>
                </div>
                {!entry.item.correct && (
                  <div className="rc-row" style={{ gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>Reason:</span>
                    {REASONS.map((r) => (
                      <button
                        key={r.value}
                        type="button"
                        className="rc-toggle-chip"
                        style={{ minHeight: 30, fontSize: '0.78rem', padding: '0 10px' }}
                        data-selected={entry.item.reason === r.value}
                        onClick={() =>
                          void updateAttemptReason(
                            entry.item.id,
                            r.value,
                            entry.item.confusedWithUnitId
                          )
                        }
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div key={entry.item.id || i} className="rc-card-muted rc-stack" style={{ gap: 6 }}>
                <div className="rc-between">
                  <div className="rc-row" style={{ gap: 8 }}>
                    <span className="rc-chip rc-chip-accent">{entry.item.sourceLabel}</span>
                    {entry.item.sessionTag && <span className="rc-chip">{entry.item.sessionTag}</span>}
                    {entry.item.reason && <span className="rc-chip">{entry.item.reason}</span>}
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    {formatShortDate(entry.createdAt)}
                  </span>
                </div>
                {entry.item.privateNote && (
                  <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
                    {entry.item.privateNote}
                  </p>
                )}
              </div>
            )
          )}
        </section>
      </div>
    </AppShell>
  );
}
