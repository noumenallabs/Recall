'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Lock } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { QuestionPlayer } from '../../components/recall/QuestionPlayer';
import { useRecall } from '../../components/recall/RecallProvider';
import { SkeletonCard } from '../../components/recall/UiPrimitives';
import type { RecallQuestion } from '../../lib/recall/types';

export default function DiagnosticPage() {
  const { data, completeDiagnostic } = useRecall();
  const [questions, setQuestions] = useState<RecallQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [setBreak, setSetBreak] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/recall/questions?mode=diagnostic', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json: { questions: RecallQuestion[] }) => {
        if (active) {
          setQuestions(json.questions);
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleNext = async () => {
    const nextIdx = index + 1;
    if (nextIdx >= questions.length) {
      await completeDiagnostic();
      setFinished(true);
      return;
    }
    setIndex(nextIdx);
    if (nextIdx % 10 === 0) {
      setSetBreak(true);
    }
  };

  if (loading) {
    return (
      <AppShell activeNav="today">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  if (finished && data) {
    const systemCount = Object.values(data.arms).filter((a) => a === 'SYSTEM').length;
    const controlCount = Object.values(data.arms).filter((a) => a === 'CONTROL').length;
    return (
      <AppShell activeNav="today">
        <div className="rc-card-lg rc-stack" style={{ gap: 16 }}>
          <div className="rc-row" style={{ color: 'var(--success)' }}>
            <CheckCircle2 size={22} />
            <h1 className="rc-h2">Cardiovascular diagnostic complete</h1>
          </div>
          <p style={{ margin: 0, color: 'var(--text-2)', lineHeight: 1.6 }}>
            You missed <strong className="rc-mono">{systemCount + controlCount}</strong> of 50 topics.{' '}
            <strong className="rc-mono">{systemCount}</strong> are now in your daily Recall plan.{' '}
            <strong className="rc-mono">{controlCount}</strong> are held back until{' '}
            <strong>{data.profile.pilotReleaseDate}</strong> so the pilot can measure what Recall adds.
          </p>
          <div className="rc-card-muted rc-row" style={{ gap: 8, fontSize: '0.88rem' }}>
            <Lock size={15} />
            <span>Held-back topics unlock automatically after your Day-30 test.</span>
          </div>
          <Link href="/today" className="rc-btn rc-btn-primary" style={{ width: 'fit-content' }}>
            Open Today&apos;s plan <ArrowRight size={16} />
          </Link>
        </div>
      </AppShell>
    );
  }

  if (setBreak) {
    const completedSet = Math.floor(index / 10);
    return (
      <AppShell activeNav="today">
        <div className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <p className="rc-eyebrow">Diagnostic checkpoint</p>
          <h1 className="rc-h2">Set {completedSet} of 5 done</h1>
          <p style={{ margin: 0, color: 'var(--text-2)' }}>
            Your progress is saved. Take a break or continue with set {completedSet + 1}.
          </p>
          <div className="rc-row">
            <button
              type="button"
              className="rc-btn rc-btn-primary"
              onClick={() => setSetBreak(false)}
            >
              Continue to set {completedSet + 1} <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="rc-btn"
              onClick={async () => {
                await completeDiagnostic();
                setFinished(true);
              }}
            >
              Finish early &amp; build plan
            </button>
          </div>
        </div>
      </AppShell>
    );
  }

  const current = questions[index];
  if (!current) return null;

  return (
    <AppShell activeNav="today">
      <div className="rc-stack">
        <div className="rc-between">
          <span className="rc-eyebrow">
            Cardiovascular Diagnostic · Set {Math.floor(index / 10) + 1} of 5
          </span>
          <button
            type="button"
            className="rc-btn rc-btn-ghost rc-btn-sm"
            onClick={async () => {
              await completeDiagnostic();
              setFinished(true);
            }}
          >
            Finish &amp; randomize now
          </button>
        </div>
        <QuestionPlayer
          question={current}
          index={index}
          total={questions.length}
          mode="diagnostic"
          minimalFeedback
          onNext={() => void handleNext()}
        />
      </div>
    </AppShell>
  );
}
