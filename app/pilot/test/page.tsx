'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Unlock } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { QuestionPlayer } from '../../../components/recall/QuestionPlayer';
import { useRecall } from '../../../components/recall/RecallProvider';
import { SkeletonCard } from '../../../components/recall/UiPrimitives';
import type { RecallQuestion } from '../../../lib/recall/types';

export default function PilotTestPage() {
  const { completePilotTest } = useRecall();
  const [questions, setQuestions] = useState<RecallQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [phase, setPhase] = useState<'test' | 'survey' | 'results'>('test');
  const [index, setIndex] = useState(0);
  const [susAnswers, setSusAnswers] = useState<number[]>([4, 2, 4, 2, 4, 2, 4, 2, 4, 2]);
  const [results, setResults] = useState<{ systemAccuracy: number; controlAccuracy: number } | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetch('/api/recall/questions?mode=holdout', { cache: 'no-store' })
      .then((r) => r.json())
      .then((json: { questions: RecallQuestion[] }) => {
        if (active) {
          // Limit to 10 shuffled holdout items for smooth completion
          setQuestions(json.questions.slice(0, 10));
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const handleNext = () => {
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
    } else {
      setPhase('survey');
    }
  };

  const submitSurvey = async () => {
    // Standard SUS scoring (0–100)
    const raw = susAnswers.reduce(
      (sum, val, i) => sum + (i % 2 === 0 ? val - 1 : 5 - val),
      0
    );
    const susScore = Math.round(raw * 2.5);
    const res = await completePilotTest(susScore);
    setResults(res);
    setPhase('results');
  };

  if (loading) {
    return (
      <AppShell activeNav="pilot">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  if (phase === 'survey') {
    const prompts = [
      'I would use Recall frequently alongside my main prep app.',
      'I found Recall unnecessarily complex.',
      'Logging a miss was easy and fast.',
      'I needed technical support to use Recall.',
      'The revision queue and mistake ledger fit together well.',
      'There was too much inconsistency in the app.',
      'Most NEET PG aspirants would learn Recall quickly.',
      'I found the workflow cumbersome to use on my phone.',
      'I felt confident interpreting the source anchors and status chips.',
      'I had to learn too many things before getting value.',
    ];
    return (
      <AppShell activeNav="pilot">
        <div className="rc-card-lg rc-stack" style={{ gap: 16 }}>
          <div>
            <p className="rc-eyebrow">Step 2 of 2 · Exit survey (before results)</p>
            <h1 className="rc-h2" style={{ marginTop: 4 }}>
              System Usability Scale (1 = Strongly disagree, 5 = Strongly agree)
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
              We collect usability feedback before showing your SYSTEM vs CONTROL score so results don&apos;t bias your answers.
            </p>
          </div>
          <div className="rc-stack" style={{ gap: 10 }}>
            {prompts.map((text, i) => (
              <div key={i} className="rc-card-muted rc-between" style={{ gap: 10 }}>
                <span style={{ fontSize: '0.86rem', flex: 1 }}>
                  {i + 1}. {text}
                </span>
                <div className="rc-row" style={{ gap: 4 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="rc-btn rc-btn-sm"
                      style={{
                        minWidth: 34,
                        padding: 0,
                        borderColor: susAnswers[i] === n ? 'var(--accent)' : undefined,
                        background: susAnswers[i] === n ? 'var(--accent-soft)' : undefined,
                      }}
                      onClick={() =>
                        setSusAnswers((prev) => prev.map((v, idx) => (idx === i ? n : v)))
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <button type="button" className="rc-btn rc-btn-primary" onClick={() => void submitSurvey()}>
            Submit survey &amp; unlock held-back topics <ArrowRight size={16} />
          </button>
        </div>
      </AppShell>
    );
  }

  if (phase === 'results' && results) {
    const lift = results.systemAccuracy - results.controlAccuracy;
    return (
      <AppShell activeNav="pilot">
        <div className="rc-card-lg rc-stack" style={{ gap: 16 }}>
          <div className="rc-row" style={{ color: 'var(--success)' }}>
            <CheckCircle2 size={22} />
            <h1 className="rc-h2">Day-30 holdout comparison</h1>
          </div>
          <div className="rc-grid-3">
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Topics Recall scheduled</p>
              <div className="rc-mono" style={{ fontSize: '1.6rem', fontWeight: 600, marginTop: 4 }}>
                {results.systemAccuracy}%
              </div>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Held-back topics</p>
              <div className="rc-mono" style={{ fontSize: '1.6rem', fontWeight: 600, marginTop: 4 }}>
                {results.controlAccuracy}%
              </div>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Difference</p>
              <div className="rc-mono" style={{ fontSize: '1.6rem', fontWeight: 600, marginTop: 4 }}>
                {lift >= 0 ? `+${lift}` : lift} pp
              </div>
            </div>
          </div>
          <div className="rc-card-muted rc-row" style={{ gap: 8 }}>
            <Unlock size={16} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '0.9rem' }}>
              All previously held-back concepts are now unlocked in your Today plan and Practice browser.
            </span>
          </div>
          <Link href="/today" className="rc-btn rc-btn-primary" style={{ width: 'fit-content' }}>
            Return to Today <ArrowRight size={16} />
          </Link>
        </div>
      </AppShell>
    );
  }

  const current = questions[index];
  if (!current) return null;

  return (
    <AppShell activeNav="pilot">
      <div className="rc-stack">
        <p className="rc-eyebrow">
          Day-30 Unseen Holdout Test · Untimed · Feedback shown after completion
        </p>
        <QuestionPlayer
          question={current}
          index={index}
          total={questions.length}
          mode="holdout"
          hideFeedbackUntilEnd
          onNext={handleNext}
        />
      </div>
    </AppShell>
  );
}
