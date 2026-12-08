'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, CheckCircle2, ShieldAlert, Zap } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { SkeletonCard } from '../../components/recall/UiPrimitives';

/**
 * Swarm-validated UX differentiator: "15-Min Pre-GT Warm-Up"
 * Based on PrepLadder's 200+ topper study & r/indianmedschool ranker AMAs:
 * Toppers spend 15-20 min before a Grand Test priming their misread triggers,
 * confusion pairs, and sure-but-wrong traps — zero passive chapter re-reading.
 */
const MISREAD_RULES = [
  'Underline EXCEPT / NOT / FALSE / LEAST before reading options.',
  'Pause 3 seconds on every "Sure" answer — verify you answered the written stem, not the expected stem.',
  'Inferior MI (II, III, aVF)? Check for RV involvement before picking nitrates.',
  'Never switch an initial answer unless you find a concrete missed clue in the stem.',
];

export default function WarmupPage() {
  const { data, loading } = useRecall();
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  const sureWrong = useMemo(() => {
    if (!data) return [];
    return data.mistakes
      .filter((m) => m.sureWrongCount > 0 && (m.arm !== 'CONTROL' || data.profile.pilotTestCompleted))
      .slice(0, 6);
  }, [data]);

  const misreadCount = useMemo(() => {
    if (!data) return 0;
    const fromAttempts = data.attempts.filter((a) => !a.correct && a.reason === 'misread').length;
    const fromExt = data.externalMisses.filter((e) => e.reason === 'misread').length;
    return fromAttempts + fromExt;
  }, [data]);

  if (loading || !data) {
    return (
      <AppShell activeNav="today">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav="today">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div>
          <p className="rc-eyebrow">15-minute pre-exam priming · Zero new content</p>
          <h1 className="rc-h1">Pre-GT Warm-Up</h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Run this 10–15 minute checklist right before a Marrow, PrepLadder, or Cerebellum Grand Test to stop repeat misreads and 50/50 traps.
          </p>
        </div>

        {/* 1. Misread / Exam-Technique Trigger Checklist */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <div className="rc-between">
            <div className="rc-row" style={{ gap: 8 }}>
              <CheckCircle2 size={18} color="var(--accent-text)" />
              <h2 className="rc-h3" style={{ margin: 0 }}>
                1. Misread &amp; Exam-Technique Guardrails
              </h2>
            </div>
            <span className="rc-chip">{misreadCount} misreads logged</span>
          </div>
          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-2)' }}>
            Misreads don&rsquo;t need chapter re-reading — they need a pre-test trigger check:
          </p>
          <div className="rc-stack" style={{ gap: 8 }}>
            {MISREAD_RULES.map((rule, idx) => (
              <label
                key={idx}
                className="rc-card-muted rc-row"
                style={{ gap: 10, cursor: 'pointer', alignItems: 'flex-start' }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(checked[idx])}
                  onChange={(e) => setChecked((prev) => ({ ...prev, [idx]: e.target.checked }))}
                  style={{ marginTop: 3 }}
                />
                <span style={{ fontSize: '0.88rem', lineHeight: 1.45 }}>{rule}</span>
              </label>
            ))}
          </div>
        </section>

        {/* 2. Top Confusion Pairs (50/50 Traps) */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <AlertTriangle size={18} color="var(--warning)" />
            <h2 className="rc-h3" style={{ margin: 0 }}>
              2. Your 50/50 Confusion Pairs ({data.progress.confusionPairs.length})
            </h2>
          </div>
          {data.progress.confusionPairs.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
              No confusion pairs recorded yet. When you miss a question because you mixed up two concepts, tap &ldquo;Confused with something&rdquo;.
            </p>
          ) : (
            <div className="rc-stack" style={{ gap: 8 }}>
              {data.progress.confusionPairs.map((pair) => (
                <div key={`${pair.unitIdA}-${pair.unitIdB}`} className="rc-card-muted rc-between">
                  <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                    {pair.titleA} <span style={{ color: 'var(--text-3)' }}>vs</span> {pair.titleB}
                  </span>
                  <span className="rc-chip rc-chip-warning">×{pair.count}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Sure-but-Wrong Dangerous Misconceptions */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <ShieldAlert size={18} color="var(--danger)" />
            <h2 className="rc-h3" style={{ margin: 0 }}>
              3. High-Confidence Traps (Sure-but-Wrong)
            </h2>
          </div>
          {sureWrong.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
              No active sure-but-wrong misconceptions right now.
            </p>
          ) : (
            <div className="rc-stack" style={{ gap: 8 }}>
              {sureWrong.map((m) => (
                <Link
                  key={m.unitId}
                  href={`/concept/${m.slug}`}
                  className="rc-card-muted rc-between"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{m.title}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                      {m.subject} · missed ×{m.missCount} ({m.sureWrongCount} sure-wrong)
                    </div>
                  </div>
                  <span className="rc-chip rc-chip-danger">Review trap →</span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <div className="rc-row" style={{ gap: 10, flexWrap: 'wrap' }}>
          <Link href="/notebook" className="rc-btn rc-btn-primary">
            <Zap size={15} /> Open 20th Notebook Skim
          </Link>
          <Link href="/today" className="rc-btn">
            Back to Today
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
