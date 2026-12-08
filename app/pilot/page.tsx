'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, FlaskConical, Lock, ShieldCheck } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { SkeletonCard } from '../../components/recall/UiPrimitives';

export default function PilotInfoPage() {
  const { data, loading } = useRecall();

  if (loading || !data) {
    return (
      <AppShell activeNav="pilot">
        <SkeletonCard lines={5} />
      </AppShell>
    );
  }

  const systemCount = Object.values(data.arms).filter((a) => a === 'SYSTEM').length;
  const controlCount = Object.values(data.arms).filter((a) => a === 'CONTROL').length;

  return (
    <AppShell activeNav="pilot">
      <div className="rc-stack rc-prose" style={{ gap: 18 }}>
        <div className="rc-row" style={{ gap: 8 }}>
          <FlaskConical size={20} style={{ color: 'var(--accent)' }} />
          <p className="rc-eyebrow">30-Day Cardiovascular Pilot</p>
        </div>
        <h1 className="rc-h1">How we test whether Recall actually works</h1>

        <div className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <p style={{ margin: 0, color: 'var(--text-2)' }}>
            Instead of showing vanity readiness scores, this pilot tests one question: when you log a mistake, does Recall&apos;s spaced retrieval beat your usual revision on a genuinely unseen question 30 days later?
          </p>
          <div className="rc-grid-2">
            <div className="rc-card-muted">
              <p className="rc-eyebrow">SYSTEM arm (scheduled)</p>
              <div className="rc-mono" style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 4 }}>
                {systemCount} concepts
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
                Active in your Today queue, FSRS v6 intervals, and practice bank.
              </p>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">CONTROL arm (held back)</p>
              <div className="rc-mono" style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 4 }}>
                {controlCount} concepts
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
                Locked until {data.profile.pilotReleaseDate}; revise them with your usual notes/QBank.
              </p>
            </div>
          </div>
        </div>

        <div className="rc-card rc-stack" style={{ gap: 10 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <ShieldCheck size={17} style={{ color: 'var(--accent)' }} />
            <strong style={{ fontSize: '0.94rem' }}>Holdout isolation guarantee</strong>
          </div>
          <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Every concept has one reserved transfer question (<code>slot = holdout</code>) excluded from Today, Practice, and Concept Notes. It appears only in the Day-30 test.
          </p>
        </div>

        <div className="rc-card-lg rc-between" style={{ borderColor: 'var(--accent)' }}>
          <div>
            <div className="rc-row" style={{ gap: 6 }}>
              <Lock size={15} style={{ color: 'var(--accent)' }} />
              <strong style={{ fontSize: '0.98rem' }}>
                {data.profile.pilotTestCompleted
                  ? 'Day-30 test completed · all concepts unlocked'
                  : `Day-30 Holdout Test · unlocks ${data.profile.pilotReleaseDate}`}
              </strong>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-2)' }}>
              Untimed, shuffled, no mid-test feedback. Reveals SYSTEM vs CONTROL lift after the exit survey.
            </p>
          </div>
          <Link href="/pilot/test" className="rc-btn rc-btn-primary">
            {data.profile.pilotTestCompleted ? 'Review test' : 'Start Day-30 test'}{' '}
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
