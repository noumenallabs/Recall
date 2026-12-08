'use client';

import React, { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, ArrowLeft, Check, ExternalLink, FileWarning } from 'lucide-react';
import { AppShell } from '../../../../components/recall/AppShell';
import { useRecall } from '../../../../components/recall/RecallProvider';
import { SkeletonCard } from '../../../../components/recall/UiPrimitives';
import type { RecallQuestion } from '../../../../lib/recall/types';

const CHECKLIST_FIELDS = [
  { key: 'key', label: 'Key correct?', options: ['Yes', 'No', 'Ambiguous'] },
  { key: 'distractors', label: 'Distractors clearly wrong?', options: ['All wrong', 'Issue', 'Ambiguous'] },
  { key: 'stem', label: 'Stem clinically clear & realistic?', options: ['Clear', 'Needs edit', 'Flawed'] },
  { key: 'explanation', label: 'Rationales accurate & concise?', options: ['Accurate', 'Incomplete', 'Wrong'] },
  { key: 'anchors', label: 'Every claim anchored?', options: ['Anchored', 'Missing', 'Wrong source'] },
  { key: 'currency', label: 'Current guideline / exam convention?', options: ['Current', 'Outdated', 'Needs Then-vs-Now'] },
  { key: 'tier', label: 'Risk tier appropriate?', options: ['Right tier', 'Escalate', 'Lower'] },
  { key: 'relevance', label: 'NEET PG / INI-CET relevant?', options: ['High yield', 'Medium', 'Low'] },
] as const;

const LETTERS = ['A', 'B', 'C', 'D'] as const;

export default function ReviewerItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data, loading, submitReview } = useRecall();
  const [question, setQuestion] = useState<RecallQuestion | null>(null);
  const [fetching, setFetching] = useState(true);
  const [checklist, setChecklist] = useState<Record<string, string>>({});
  const [focusIdx, setFocusIdx] = useState(0);
  const [comment, setComment] = useState('');
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [activeAnchorIdx, setActiveAnchorIdx] = useState<number | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch(`/api/recall/questions?mode=review&questionId=${encodeURIComponent(id)}`, {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = (await res.json()) as { questions?: RecallQuestion[] };
        if (active) setQuestion(json.questions?.[0] ?? null);
      } finally {
        if (active) setFetching(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        document.activeElement instanceof HTMLInputElement ||
        document.activeElement instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        setFocusIdx((i) => Math.min(CHECKLIST_FIELDS.length - 1, i + 1));
      } else if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.key === '1' || e.key === '2' || e.key === '3') {
        const field = CHECKLIST_FIELDS[focusIdx];
        const opt = field.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          setChecklist((prev) => ({ ...prev, [field.key]: opt }));
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [focusIdx]);

  if (loading || fetching || !data) {
    return (
      <AppShell activeNav="review">
        <SkeletonCard lines={7} />
      </AppShell>
    );
  }

  if (!question) {
    return (
      <AppShell activeNav="review">
        <div className="rc-stack" style={{ gap: 12 }}>
          <Link href="/review" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={15} /> Back to Queue
          </Link>
          <section className="rc-card-lg">
            <h1 className="rc-h3">Item not found</h1>
            <p style={{ margin: '6px 0 0', color: 'var(--text-2)' }}>
              No review item matches ID <code>{id}</code>.
            </p>
          </section>
        </div>
      </AppShell>
    );
  }

  const concept = data.concepts.find((c) => c.unitId === question.unitId) ?? null;
  const answeredCount = Object.keys(checklist).length;

  async function handleDecision(decision: 'approve' | 'request_changes' | 'reject') {
    if ((decision === 'request_changes' || decision === 'reject') && !comment.trim()) {
      setDecisionError('Add a specific reason before requesting changes or rejecting.');
      return;
    }
    setDecisionError(null);
    const secondsSpent = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
    await submitReview({
      itemId: question!.id,
      unitId: question!.unitId,
      decision,
      checklist,
      comment: comment.trim() || undefined,
      secondsSpent,
    });
    setSubmitted(`Recorded "${decision.replace('_', ' ')}" (${secondsSpent}s silent timer).`);
    setTimeout(() => router.push('/review'), 800);
  }

  return (
    <AppShell activeNav="review">
      <div className="rc-stack" style={{ gap: 16 }}>
        <div className="rc-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <Link href="/review" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ paddingLeft: 0 }}>
              <ArrowLeft size={15} /> Queue
            </Link>
            <span className="rc-mono" style={{ fontWeight: 600 }}>
              {question.id}
            </span>
            <span className="rc-chip">Tier {question.tier}</span>
            <span className="rc-chip">{question.slot}</span>
            {question.quarantined && <span className="rc-chip rc-chip-danger">Quarantined</span>}
          </div>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
            Blind second review · Silent timer · Keys: J/K move · 1–3 mark
          </span>
        </div>

        {submitted && (
          <div className="rc-card-muted rc-row" style={{ gap: 8, borderColor: 'var(--success)' }}>
            <Check size={16} color="var(--success)" />
            <span style={{ fontSize: '0.88rem', fontWeight: 500 }}>{submitted}</span>
          </div>
        )}

        {question.tier === 'A' && (
          <div className="rc-card-muted rc-row" style={{ gap: 8, borderColor: 'var(--warning)' }}>
            <AlertTriangle size={16} color="var(--warning)" />
            <span style={{ fontSize: '0.86rem' }}>
              <strong>Tier A Clinical Safety Item:</strong> Requires 2 independent verified reviewers + Lead Reviewer sign-off before publication.
            </span>
          </div>
        )}

        <section className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Student preview · {concept ? `${concept.unitId} ${concept.title}` : question.unitId}
          </div>
          <p style={{ margin: 0, fontSize: '1.05rem', lineHeight: 1.55 }}>{question.stem}</p>

          <div className="rc-stack" style={{ gap: 8 }}>
            {question.options.map((opt, idx) => {
              const letter = LETTERS[idx] ?? String(idx + 1);
              const isKey = idx === question.answerIndex;
              return (
                <div
                  key={letter}
                  className="rc-card-muted rc-stack"
                  style={{
                    gap: 4,
                    borderColor: isKey ? 'var(--success)' : 'var(--border)',
                  }}
                >
                  <div className="rc-between">
                    <strong>
                      {letter}. {opt.text}
                    </strong>
                    {isKey && <span className="rc-chip rc-chip-success">KEY</span>}
                  </div>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-2)' }}>{opt.rationale}</p>
                </div>
              );
            })}
          </div>

          <div className="rc-stack" style={{ gap: 8 }}>
            <strong style={{ fontSize: '0.86rem' }}>Evidence anchors ({question.anchors.length})</strong>
            {question.anchors.length === 0 ? (
              <div className="rc-card-muted rc-row" style={{ gap: 8, borderColor: 'var(--danger)' }}>
                <FileWarning size={15} color="var(--danger)" />
                <span style={{ fontSize: '0.84rem' }}>NEEDS_ANCHOR — no verified source locator attached.</span>
              </div>
            ) : (
              <div className="rc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                {question.anchors.map((anc, idx) => (
                  <button
                    key={`${anc.label}-${idx}`}
                    type="button"
                    className="rc-toggle-chip"
                    data-selected={activeAnchorIdx === idx}
                    onClick={() => setActiveAnchorIdx(activeAnchorIdx === idx ? null : idx)}
                  >
                    [{idx + 1}] {anc.label}
                  </button>
                ))}
              </div>
            )}
            {activeAnchorIdx !== null && question.anchors[activeAnchorIdx] && (
              <div className="rc-card-muted rc-stack" style={{ gap: 4 }}>
                <strong>{question.anchors[activeAnchorIdx].label}</strong>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-2)' }}>
                  {question.anchors[activeAnchorIdx].locator} · Checked {question.anchors[activeAnchorIdx].checkedOn}
                </span>
                {question.anchors[activeAnchorIdx].url && (
                  <a
                    href={question.anchors[activeAnchorIdx].url}
                    target="_blank"
                    rel="noreferrer"
                    className="rc-row"
                    style={{ gap: 4, fontSize: '0.84rem', color: 'var(--accent-text)' }}
                  >
                    Open source <ExternalLink size={13} />
                  </a>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <div className="rc-between">
            <h2 className="rc-h3" style={{ margin: 0 }}>
              Blind review checklist
            </h2>
            <span className="rc-chip">
              {answeredCount} / {CHECKLIST_FIELDS.length}
            </span>
          </div>

          <div className="rc-stack" style={{ gap: 10 }}>
            {CHECKLIST_FIELDS.map((field, idx) => (
              <div
                key={field.key}
                className="rc-card-muted rc-stack"
                style={{
                  gap: 6,
                  borderColor: idx === focusIdx ? 'var(--accent)' : 'var(--border)',
                }}
                onClick={() => setFocusIdx(idx)}
              >
                <span style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                  {idx + 1}. {field.label}
                </span>
                <div className="rc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {field.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      className="rc-toggle-chip"
                      data-selected={checklist[field.key] === opt}
                      onClick={() => setChecklist((prev) => ({ ...prev, [field.key]: opt }))}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="rc-stack" style={{ gap: 6 }}>
            <label htmlFor="reviewer-comment" style={{ fontWeight: 600, fontSize: '0.86rem' }}>
              Reviewer comment{' '}
              <span style={{ fontWeight: 400, color: 'var(--text-3)' }}>
                (required for Request changes / Reject)
              </span>
            </label>
            <textarea
              id="reviewer-comment"
              rows={3}
              className="rc-input"
              placeholder="Specify the field, guideline delta, or clinical correction..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>

          {decisionError && (
            <div className="rc-card-muted" style={{ borderColor: 'var(--danger)', color: 'var(--danger)', fontSize: '0.86rem' }}>
              {decisionError}
            </div>
          )}

          <div className="rc-row" style={{ gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="rc-btn rc-btn-primary" onClick={() => void handleDecision('approve')}>
              Approve
            </button>
            <button type="button" className="rc-btn" onClick={() => void handleDecision('request_changes')}>
              Request changes
            </button>
            <button type="button" className="rc-btn rc-btn-danger" onClick={() => void handleDecision('reject')}>
              Reject
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
