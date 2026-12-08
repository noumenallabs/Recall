'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Clock,
  Lock,
  Plus,
  Sparkles,
} from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import {
  EmptyState,
  SkeletonCard,
  SUBJECT_COLORS,
} from '../../components/recall/UiPrimitives';

const PLAN_OPTIONS: Array<10 | 20 | 30 | 45> = [10, 20, 30, 45];

export default function TodayPage() {
  const { data, loading, error, refresh, openLogMiss, updateProfile } = useRecall();

  const rightPanel = data ? (
    <div className="rc-stack">
      <div className="rc-card rc-stack" style={{ gap: 10 }}>
        <p className="rc-eyebrow">Cardiovascular Pilot</p>
        <div className="rc-between">
          <span style={{ fontSize: '0.88rem', color: 'var(--text-2)' }}>Daily cap</span>
          <span className="rc-mono" style={{ fontWeight: 600 }}>
            {data.profile.dailyMinutes} min
          </span>
        </div>
        <div className="rc-between">
          <span style={{ fontSize: '0.88rem', color: 'var(--text-2)' }}>Concepts fixed</span>
          <span className="rc-mono" style={{ fontWeight: 600 }}>
            {data.progress.conceptsFixed} / {data.progress.totalMissedConcepts}
          </span>
        </div>
        {data.todayPlan.heldBackCount > 0 && (
          <div className="rc-between">
            <span className="rc-row" style={{ gap: 6, fontSize: '0.86rem', color: 'var(--text-2)' }}>
              <Lock size={13} /> Held back
            </span>
            <span className="rc-mono" style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
              {data.todayPlan.heldBackCount} until {data.profile.pilotReleaseDate}
            </span>
          </div>
        )}
        <Link href="/pilot" className="rc-btn rc-btn-sm" style={{ width: '100%' }}>
          About the pilot →
        </Link>
      </div>

      <div className="rc-card-muted rc-stack" style={{ gap: 8 }}>
        <p className="rc-eyebrow">Keyboard shortcuts</p>
        <div className="rc-between" style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
          <span>Log a miss anywhere</span>
          <span className="rc-keycap">L</span>
        </div>
        <div className="rc-between" style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
          <span>Pick option A–D</span>
          <span className="rc-mono">A–D / 1–4</span>
        </div>
        <div className="rc-between" style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
          <span>Submit confidence</span>
          <span className="rc-mono">S · U · G</span>
        </div>
      </div>
    </div>
  ) : undefined;

  if (loading) {
    return (
      <AppShell activeNav="today">
        <div className="rc-stack">
          <SkeletonCard lines={4} />
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
        </div>
      </AppShell>
    );
  }

  if (error || !data) {
    return (
      <AppShell activeNav="today">
        <EmptyState
          title="Couldn't load today's plan"
          description={error ?? 'Check your local connection and try again.'}
          action={
            <button type="button" className="rc-btn rc-btn-primary" onClick={() => void refresh()}>
              Retry
            </button>
          }
        />
      </AppShell>
    );
  }

  const { todayPlan, profile } = data;
  const dueItems = todayPlan.items.filter((i) => i.group === 'due');
  const newMissItems = todayPlan.items.filter((i) => i.group === 'new_miss');
  const sureWrongItems = todayPlan.items.filter((i) => i.group === 'sure_wrong');

  const renderGroup = (title: string, items: typeof todayPlan.items) => {
    if (items.length === 0) return null;
    return (
      <section className="rc-stack" style={{ gap: 8 }}>
        <div className="rc-between">
          <p className="rc-eyebrow">
            {title} ({items.length})
          </p>
        </div>
        <div className="rc-stack" style={{ gap: 8 }}>
          {items.map((item) => (
            <Link
              key={item.unitId}
              href={`/concept/${item.conceptSlug}`}
              className="rc-card rc-between"
              style={{ padding: '12px 14px' }}
            >
              <div style={{ minWidth: 0 }}>
                <div className="rc-row" style={{ gap: 8 }}>
                  <strong style={{ fontSize: '0.95rem' }}>{item.conceptTitle}</strong>
                  <span className={SUBJECT_COLORS[item.subject]}>{item.subject}</span>
                  {item.provisional && (
                    <span className="rc-chip rc-chip-warning">Provisional guess</span>
                  )}
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-2)', marginTop: 3 }}>
                  {item.reasonText}
                </div>
              </div>
              <div className="rc-mono" style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
                ~{Math.round(item.estimatedMinutes)}m
              </div>
            </Link>
          ))}
        </div>
      </section>
    );
  };

  return (
    <AppShell activeNav="today" rightPanel={rightPanel}>
      <div className="rc-stack" style={{ gap: 18 }}>
        {/* Header + Plan Length Switcher */}
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">{todayPlan.dateLabel} · Cardiovascular Pilot</p>
            <h1 className="rc-h1" style={{ marginTop: 2 }}>
              Today
            </h1>
          </div>
          <label className="rc-row" style={{ gap: 6 }}>
            <Clock size={15} style={{ color: 'var(--text-3)' }} />
            <select
              className="rc-select"
              style={{ width: 'auto', minHeight: 38, padding: '6px 10px', fontSize: '0.86rem' }}
              value={profile.dailyMinutes}
              onChange={(e) =>
                void updateProfile({
                  dailyMinutes: Number(e.target.value) as 10 | 20 | 30 | 45,
                })
              }
              aria-label="Daily revision plan length"
            >
              {PLAN_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} min plan
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* First-day / incomplete diagnostic card */}
        {!profile.diagnosticCompleted ? (
          <div className="rc-card-lg rc-stack" style={{ borderColor: 'var(--accent)' }}>
            <div className="rc-between">
              <div>
                <p className="rc-eyebrow">Step 1 · Baseline</p>
                <h2 className="rc-h2" style={{ marginTop: 4 }}>
                  Finish your cardiovascular diagnostic
                </h2>
                <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--text-2)' }}>
                  50 original questions in sets of 10. Pause anytime—your missed topics immediately seed your daily recall plan.
                </p>
              </div>
            </div>
            <div className="rc-row">
              <Link href="/diagnostic" className="rc-btn rc-btn-primary">
                Start diagnostic <ArrowRight size={16} />
              </Link>
              {!profile.onboardingCompleted && (
                <Link href="/onboarding" className="rc-btn">
                  Complete setup
                </Link>
              )}
            </div>
          </div>
        ) : todayPlan.items.length > 0 ? (
          /* Primary Thumb-Reachable Action Card (F3) */
          <div className="rc-card-lg rc-stack" style={{ borderColor: 'var(--accent)', gap: 12 }}>
            <div className="rc-between">
              <div>
                <p className="rc-eyebrow">Scheduled from your misses</p>
                <h2 className="rc-h2" style={{ marginTop: 4 }}>
                  {todayPlan.items.length} items · ~{todayPlan.estimatedMinutes} min
                  {todayPlan.isEstimateDefault ? ' (estimate)' : ''}
                </h2>
              </div>
              <span className="rc-chip rc-chip-accent">FSRS v6</span>
            </div>
            <Link
              href="/session/today"
              className="rc-btn rc-btn-primary"
              style={{ width: '100%', minHeight: 48 }}
            >
              Start revision <ArrowRight size={17} />
            </Link>
            {todayPlan.overflowCount > 0 && (
              <div className="rc-between" style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
                <span>
                  {todayPlan.overflowCount} more due. We picked the most urgent within your{' '}
                  {profile.dailyMinutes} min cap.
                </span>
                <button
                  type="button"
                  className="rc-btn rc-btn-ghost rc-btn-sm"
                  onClick={() =>
                    void updateProfile({
                      dailyMinutes: profile.dailyMinutes < 45 ? 45 : 30,
                    })
                  }
                >
                  Expand cap
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Empty State (F3) */
          <EmptyState
            title={`Nothing due. Next recall: ${todayPlan.nextRecallLabel}.`}
            description="Every scheduled cardiovascular concept is caught up. Log misses from a QBank test or drill a weak topic."
            action={
              <div className="rc-row">
                <Link href="/practice" className="rc-btn rc-btn-primary">
                  Browse concepts
                </Link>
                <Link href="/mistakes" className="rc-btn">
                  Review mistakes
                </Link>
              </div>
            }
          />
        )}

        {/* Secondary Wedge Card: Took a test today? */}
        <button
          type="button"
          className="rc-card rc-between"
          style={{ width: '100%', textAlign: 'left', cursor: 'pointer' }}
          onClick={() => openLogMiss()}
        >
          <div className="rc-row" style={{ gap: 12 }}>
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 8,
                background: 'var(--accent-soft)',
                color: 'var(--accent-text)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Plus size={19} />
            </span>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                Took a test on Marrow, PrepLadder, or Anki?
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
                Log your misses in under 10 seconds — batch mode supported.
              </div>
            </div>
          </div>
          <span className="rc-chip">Log +</span>
        </button>

        {/* Swarm-Validated Sidecar Rituals: Pre-GT Warm-Up & 20th Notebook Skim */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          <Link href="/warmup" className="rc-card rc-between" style={{ padding: '12px 14px', textDecoration: 'none', color: 'inherit' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>15-min Pre-GT Warm-Up</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-2)', marginTop: 2 }}>
                Misread guardrails, 50/50 pairs &amp; sure-wrong traps
              </div>
            </div>
            <ArrowRight size={15} style={{ color: 'var(--text-3)' }} />
          </Link>
          <Link href="/notebook" className="rc-card rc-between" style={{ padding: '12px 14px', textDecoration: 'none', color: 'inherit' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>20th Notebook (Skim)</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-2)', marginTop: 2 }}>
                Linear Last-48-Hours cram sheet · print/PDF ready
              </div>
            </div>
            <ArrowRight size={15} style={{ color: 'var(--text-3)' }} />
          </Link>
        </div>

        {/* Reasoned Breakdown Groups */}
        {renderGroup('Due for recall', dueItems)}
        {renderGroup('New misses', newMissItems)}
        {renderGroup('Sure but wrong', sureWrongItems)}

        {todayPlan.heldBackCount > 0 && (
          <div
            className="rc-card-muted rc-between"
            style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}
          >
            <span className="rc-row" style={{ gap: 8 }}>
              <Lock size={15} />
              <span>
                {todayPlan.heldBackCount} missed concepts are held back until{' '}
                {profile.pilotReleaseDate} for the Day-30 comparison.
              </span>
            </span>
            <Link href="/pilot/test" className="rc-btn rc-btn-ghost rc-btn-sm">
              <Sparkles size={14} /> Day-30 test
            </Link>
          </div>
        )}
      </div>
    </AppShell>
  );
}
