'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronRight, Lock, Plus } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import {
  EmptyState,
  formatShortDate,
  SkeletonCard,
  StatusChip,
  SUBJECT_COLORS,
} from '../../components/recall/UiPrimitives';

export default function MistakesPage() {
  const { data, loading, openLogMiss } = useRecall();
  const [sourceFilter, setSourceFilter] = useState('All');
  const [showFixed, setShowFixed] = useState(false);

  const sources = useMemo(() => {
    if (!data) return ['All'];
    const set = new Set<string>();
    data.mistakes.forEach((m) => m.sources.forEach((s) => set.add(s)));
    return ['All', ...Array.from(set)];
  }, [data]);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.mistakes.filter((m) => {
      if (sourceFilter !== 'All' && !m.sources.includes(sourceFilter)) return false;
      return true;
    });
  }, [data, sourceFilter]);

  if (loading || !data) {
    return (
      <AppShell activeNav="mistakes">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const needsWork = filtered.filter((m) => m.status !== 'stable');
  const fixed = filtered.filter((m) => m.status === 'stable');

  return (
    <AppShell activeNav="mistakes">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">Sorted by sure-but-wrong, repeats, and recency</p>
            <h1 className="rc-h1">Mistakes</h1>
          </div>
          <button
            type="button"
            className="rc-btn rc-btn-primary rc-btn-sm"
            onClick={() => openLogMiss()}
          >
            <Plus size={15} /> Log miss
          </button>
        </div>

        {/* Source Filters */}
        <div className="rc-row" style={{ gap: 6 }}>
          {sources.map((src) => (
            <button
              key={src}
              type="button"
              className="rc-toggle-chip"
              data-selected={sourceFilter === src}
              onClick={() => setSourceFilter(src)}
            >
              {src}
            </button>
          ))}
        </div>

        {/* Confusion Pattern Card (F7) */}
        {data.progress.confusionPairs.length > 0 && (
          <div className="rc-card-muted rc-stack" style={{ gap: 8, borderColor: 'var(--border-strong)' }}>
            <p className="rc-eyebrow">Recurring confusion pairs</p>
            <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-1)' }}>
              You logged{' '}
              <span className="rc-mono" style={{ fontWeight: 600 }}>
                {data.progress.confusionPairs.reduce((s, p) => s + p.count, 0)}
              </span>{' '}
              concept-confusion misses out of{' '}
              <span className="rc-mono">{data.progress.totalReasonedMisses}</span> reasoned misses:
            </p>
            <div className="rc-stack" style={{ gap: 6 }}>
              {data.progress.confusionPairs.slice(0, 3).map((pair) => (
                <div key={`${pair.unitIdA}-${pair.unitIdB}`} className="rc-between" style={{ fontSize: '0.86rem' }}>
                  <span>
                    <strong>{pair.titleA}</strong> ↔ <strong>{pair.titleB}</strong>
                  </span>
                  <span className="rc-chip rc-mono">×{pair.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* NEEDS WORK */}
        {needsWork.length === 0 ? (
          <EmptyState
            title="No open mistakes in this filter"
            description="Log a miss after your next QBank test or switch the source filter."
            action={
              <button type="button" className="rc-btn rc-btn-primary" onClick={() => openLogMiss()}>
                Log a miss
              </button>
            }
          />
        ) : (
          <section className="rc-stack" style={{ gap: 8 }}>
            <p className="rc-eyebrow">Needs work ({needsWork.length})</p>
            {needsWork.map((row) => (
              <div key={row.unitId} className="rc-card rc-between" style={{ padding: '12px 14px' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="rc-row" style={{ gap: 8 }}>
                    <Link
                      href={`/mistakes/${row.unitId}`}
                      style={{ fontWeight: 600, fontSize: '0.95rem' }}
                    >
                      {row.title}
                    </Link>
                    <span className="rc-chip rc-mono">×{row.missCount}</span>
                    {row.sureWrongCount > 0 && (
                      <span className="rc-chip rc-chip-danger">sure-wrong</span>
                    )}
                  </div>
                  <div className="rc-row" style={{ gap: 8, marginTop: 6, fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    <span className={SUBJECT_COLORS[row.subject]}>{row.subject}</span>
                    <span>{row.sources.join(' · ')}</span>
                    <span>Last: {formatShortDate(row.lastMissedAt)}</span>
                  </div>
                </div>
                <div className="rc-row" style={{ gap: 8 }}>
                  {row.arm === 'CONTROL' ? (
                    <span className="rc-chip">
                      <Lock size={11} /> until {row.releaseDate}
                    </span>
                  ) : (
                    <StatusChip status={row.status} interactive />
                  )}
                </div>
              </div>
            ))}
          </section>
        )}

        {/* Collapsible FIXED section (F7) */}
        {fixed.length > 0 && (
          <section className="rc-stack" style={{ gap: 8 }}>
            <button
              type="button"
              className="rc-btn rc-btn-ghost"
              style={{ justifyContent: 'flex-start', paddingLeft: 0 }}
              onClick={() => setShowFixed((v) => !v)}
              aria-expanded={showFixed}
            >
              {showFixed ? <ChevronDown size={17} /> : <ChevronRight size={17} />}
              Fixed ({fixed.length}) — stable across ≥7 days
            </button>
            {showFixed &&
              fixed.map((row) => (
                <Link
                  key={row.unitId}
                  href={`/mistakes/${row.unitId}`}
                  className="rc-card-muted rc-between"
                  style={{ padding: '10px 14px' }}
                >
                  <div>
                    <strong style={{ fontSize: '0.92rem' }}>{row.title}</strong>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                      {row.sources.join(' · ')} · ×{row.missCount} prior misses
                    </div>
                  </div>
                  <StatusChip status="stable" />
                </Link>
              ))}
          </section>
        )}
      </div>
    </AppShell>
  );
}
