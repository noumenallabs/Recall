'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Lock, Printer } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../components/recall/UiPrimitives';

/**
 * Swarm-validated UX differentiator: "Skim as 20th Notebook" (Last-48-Hours Cram Sheet).
 * Directly fixes the #1 reason NEET PG / INI-CET students quit Anki in the final 10 days:
 * inability to linearly skim volatile mistakes like a concise 20th notebook without altering FSRS state.
 */
export default function NotebookPage() {
  const { data, loading } = useRecall();
  const [filter, setFilter] = useState<'active' | 'sure_wrong' | 'all_missed'>('active');

  const items = useMemo(() => {
    if (!data) return [];
    const byUnit = new Map(data.concepts.map((c) => [c.unitId, c]));
    return data.mistakes
      .filter((m) => {
        if (m.arm === 'CONTROL' && !data.profile.pilotTestCompleted) return false;
        if (filter === 'sure_wrong') return m.sureWrongCount > 0;
        if (filter === 'active') return m.status !== 'stable';
        return true;
      })
      .map((m) => ({
        mistake: m,
        concept: byUnit.get(m.unitId),
      }))
      .filter((x) => Boolean(x.concept));
  }, [data, filter]);

  const heldBackCount = useMemo(() => {
    if (!data || data.profile.pilotTestCompleted) return 0;
    return data.mistakes.filter((m) => m.arm === 'CONTROL').length;
  }, [data]);

  if (loading || !data) {
    return (
      <AppShell activeNav="mistakes">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav="mistakes">
      <div className="rc-stack" style={{ gap: 16 }}>
        <div className="rc-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <p className="rc-eyebrow">Last-48-Hours Cram View · Does not alter FSRS</p>
            <h1 className="rc-h1">20th Notebook (Skim Mode)</h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
              Linear, distraction-free skim of your fragile concepts, key distinctions, and exam traps. Mastered (&ldquo;Stable&rdquo;) topics auto-graduate out so this stays short.
            </p>
          </div>
          <button
            type="button"
            className="rc-btn rc-btn-sm"
            onClick={() => window.print()}
          >
            <Printer size={15} /> Print / Save PDF
          </button>
        </div>

        <div className="rc-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={filter === 'active'}
            onClick={() => setFilter('active')}
          >
            Needs work ({data.mistakes.filter((m) => m.status !== 'stable' && (m.arm !== 'CONTROL' || data.profile.pilotTestCompleted)).length})
          </button>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={filter === 'sure_wrong'}
            onClick={() => setFilter('sure_wrong')}
          >
            Sure-but-wrong only
          </button>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={filter === 'all_missed'}
            onClick={() => setFilter('all_missed')}
          >
            All missed (incl. Stable)
          </button>
        </div>

        {heldBackCount > 0 && (
          <div className="rc-card-muted rc-row" style={{ gap: 8 }}>
            <Lock size={15} color="var(--text-3)" />
            <span style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
              {heldBackCount} pilot CONTROL concepts are held back until{' '}
              <strong>{formatShortDate(data.profile.pilotReleaseDate)}</strong> and excluded from this cram sheet.
            </span>
          </div>
        )}

        {items.length === 0 ? (
          <section className="rc-card-lg rc-stack" style={{ gap: 8 }}>
            <div className="rc-row" style={{ gap: 8 }}>
              <BookOpen size={16} />
              <strong>Your 20th notebook is clear</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
              No active fragile concepts match this filter. Log external GT misses or run a practice session to populate it.
            </p>
          </section>
        ) : (
          <div className="rc-stack" style={{ gap: 12 }}>
            {items.map(({ mistake, concept }) => {
              if (!concept) return null;
              return (
                <article key={concept.unitId} className="rc-card rc-stack" style={{ gap: 10 }}>
                  <div className="rc-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div className="rc-row" style={{ gap: 8 }}>
                      <span className="rc-mono" style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--text-3)' }}>
                        {concept.unitId}
                      </span>
                      <Link href={`/concept/${concept.slug}`} style={{ fontWeight: 700, fontSize: '1.02rem' }}>
                        {concept.title}
                      </Link>
                    </div>
                    <div className="rc-row" style={{ gap: 6 }}>
                      <span className="rc-chip">{concept.subject}</span>
                      <span className="rc-chip">×{mistake.missCount}</span>
                      {mistake.sureWrongCount > 0 && (
                        <span className="rc-chip rc-chip-danger">sure-wrong</span>
                      )}
                    </div>
                  </div>

                  <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.55 }}>{concept.coreIdea}</p>

                  {concept.keyDistinctions.length > 0 && (
                    <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.88rem', color: 'var(--text-2)', lineHeight: 1.5 }}>
                      {concept.keyDistinctions.slice(0, 3).map((d, i) => (
                        <li key={i}>{d}</li>
                      ))}
                    </ul>
                  )}

                  {concept.examTrap && (
                    <div className="rc-card-muted" style={{ fontSize: '0.85rem', borderColor: 'var(--warning)' }}>
                      <strong>Exam trap:</strong> {concept.examTrap}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
