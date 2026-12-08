'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ConfidenceLevel,
  MissReason,
  RecallConceptNote,
  RecallQuestion,
} from '../../lib/recall/types';
import { useRecall } from './RecallProvider';
import { ReportSheet, TrustStrip } from './UiPrimitives';

const LETTERS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

const REASON_OPTIONS: Array<{ value: MissReason; label: string }> = [
  { value: 'didnt_know', label: "Didn't know" },
  { value: 'confused', label: 'Confused with something' },
  { value: 'misread', label: 'Misread' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'guessed', label: 'Guessed' },
];

export function QuestionPlayer({
  question,
  concept,
  index,
  total,
  mode,
  minimalFeedback = false,
  hideFeedbackUntilEnd = false,
  onRevealed,
  onAnswered,
  onNext,
  onExit,
}: {
  question: RecallQuestion;
  concept?: RecallConceptNote;
  index: number;
  total: number;
  mode: 'today' | 'practice' | 'diagnostic' | 'holdout';
  minimalFeedback?: boolean;
  hideFeedbackUntilEnd?: boolean;
  onRevealed?: (revealed: boolean) => void;
  onAnswered?: (res: {
    correct: boolean;
    confidence: ConfidenceLevel;
    attemptId: string;
  }) => void;
  onNext: () => void;
  onExit?: () => void;
}) {
  const {
    data,
    submitAttempt,
    updateAttemptReason,
    toggleBookmark,
    submitReport,
  } = useRecall();

  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    correct: boolean;
    confidence: ConfidenceLevel;
    outcomeMessage: string;
    attemptId: string;
  } | null>(null);
  const [expandedDistractors, setExpandedDistractors] = useState<Record<number, boolean>>({});
  const [selectedReason, setSelectedReason] = useState<MissReason | undefined>(undefined);
  const [confusedWith, setConfusedWith] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  // Reset state whenever question changes
  useEffect(() => {
    setSelectedIdx(null);
    setSubmitted(false);
    setSubmitting(false);
    setResult(null);
    setExpandedDistractors({});
    setSelectedReason(undefined);
    setConfusedWith('');
    startedAtRef.current = Date.now();
    onRevealed?.(false);
  }, [question.id, onRevealed]);

  const handleConfidenceSubmit = async (confidence: ConfidenceLevel) => {
    if (selectedIdx === null || submitted || submitting) return;
    setSubmitting(true);
    try {
      const latencyMs = Math.max(1000, Date.now() - startedAtRef.current);
      const res = await submitAttempt({
        questionId: question.id,
        unitId: question.unitId,
        chosenIndex: selectedIdx,
        confidence,
        latencyMs,
        mode,
      });

      if (hideFeedbackUntilEnd) {
        onAnswered?.({
          correct: res.correct,
          confidence,
          attemptId: res.attemptId,
        });
        onNext();
        return;
      }

      setSubmitted(true);
      setResult({
        correct: res.correct,
        confidence,
        outcomeMessage: res.outcomeMessage,
        attemptId: res.attemptId,
      });
      if (!res.correct) {
        // Expand student's chosen wrong distractor automatically (v3 UX §4 F4)
        setExpandedDistractors({ [selectedIdx]: true });
        if (confidence === 'guess') {
          setSelectedReason('guessed');
        }
      }
      onRevealed?.(true);
      onAnswered?.({
        correct: res.correct,
        confidence,
        attemptId: res.attemptId,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // Keyboard shortcuts (v3 UX §4 F4): A-D / 1-4 select, S/U/G submit, ArrowRight next
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const k = e.key.toLowerCase();
      if (!submitted) {
        if (k === 'a' || k === '1') setSelectedIdx(0);
        else if (k === 'b' || k === '2') setSelectedIdx(1);
        else if (k === 'c' || k === '3') setSelectedIdx(2);
        else if (k === 'd' || k === '4') setSelectedIdx(3);
        else if (selectedIdx !== null && k === 's') void handleConfidenceSubmit('sure');
        else if (selectedIdx !== null && k === 'u') void handleConfidenceSubmit('unsure');
        else if (selectedIdx !== null && k === 'g') void handleConfidenceSubmit('guess');
      } else if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleReasonClick = async (reason: MissReason) => {
    setSelectedReason(reason);
    if (result?.attemptId) {
      await updateAttemptReason(
        result.attemptId,
        reason,
        reason === 'confused' && confusedWith ? confusedWith : undefined
      );
    }
  };

  const isBookmarked = Boolean(data?.profile.bookmarks.includes(question.id));
  const progressPct = total > 0 ? Math.round(((index + (submitted ? 1 : 0)) / total) * 100) : 0;

  return (
    <div className="rc-stack" style={{ gap: 18 }}>
      {/* Top Progress Bar */}
      <div className="rc-stack" style={{ gap: 8 }}>
        <div className="rc-between">
          {onExit ? (
            <button
              type="button"
              className="rc-btn rc-btn-ghost rc-btn-sm"
              onClick={onExit}
              aria-label="Exit session"
            >
              <X size={16} /> Exit
            </button>
          ) : (
            <span className="rc-chip">{question.subject}</span>
          )}
          <div className="rc-row" style={{ gap: 8 }}>
            <span className="rc-chip rc-mono">{question.unitId}</span>
            <span className="rc-mono" style={{ fontSize: '0.86rem', color: 'var(--text-2)' }}>
              {index + 1} / {total}
            </span>
          </div>
        </div>
        <div
          style={{
            height: 3,
            width: '100%',
            background: 'var(--surface-2)',
            borderRadius: 999,
            overflow: 'hidden',
          }}
          aria-hidden="true"
        >
          <div
            style={{
              height: '100%',
              width: `${progressPct}%`,
              background: 'var(--accent)',
              transition: 'width 180ms ease-out',
            }}
          />
        </div>
      </div>

      {/* Stem */}
      <div className="rc-card-lg rc-stack" style={{ gap: 16 }}>
        <p className="rc-stem">{question.stem}</p>

        {/* Options Radio Group */}
        <div className="rc-stack" style={{ gap: 10 }} role="radiogroup" aria-label="Answer options">
          {question.options.map((opt, idx) => {
            let state: 'idle' | 'selected' | 'correct' | 'incorrect' = 'idle';
            if (!submitted) {
              if (selectedIdx === idx) state = 'selected';
            } else {
              if (idx === question.answerIndex) state = 'correct';
              else if (idx === selectedIdx && !result?.correct) state = 'incorrect';
            }
            return (
              <button
                key={idx}
                type="button"
                role="radio"
                aria-checked={selectedIdx === idx}
                disabled={submitted}
                className="rc-option"
                data-state={state}
                onClick={() => setSelectedIdx(idx)}
              >
                <span className="rc-keycap">{LETTERS[idx]}</span>
                <span style={{ flex: 1, fontSize: '0.96rem', lineHeight: 1.5 }}>{opt.text}</span>
              </button>
            );
          })}
        </div>

        {/* Step 2 of Two-Tap Answer: Confidence Bar */}
        {!submitted && selectedIdx !== null && (
          <div
            className="rc-card-muted rc-stack rc-mobile-action-dock"
            style={{ gap: 10, borderColor: 'var(--accent)' }}
          >
            <div className="rc-between">
              <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>
                How sure are you about {LETTERS[selectedIdx]}?
              </span>
              <span className="rc-mono rc-desktop-only" style={{ fontSize: '0.74rem', color: 'var(--text-3)' }}>
                Keys: S · U · G
              </span>
            </div>
            <div className="rc-confidence-grid">
              <button
                type="button"
                className="rc-btn rc-btn-primary"
                disabled={submitting}
                onClick={() => void handleConfidenceSubmit('sure')}
              >
                Sure <span className="rc-mono rc-desktop-only" style={{ opacity: 0.75, fontSize: '0.76rem' }}>S</span>
              </button>
              <button
                type="button"
                className="rc-btn"
                disabled={submitting}
                onClick={() => void handleConfidenceSubmit('unsure')}
              >
                Unsure <span className="rc-mono rc-desktop-only" style={{ opacity: 0.65, fontSize: '0.76rem' }}>U</span>
              </button>
              <button
                type="button"
                className="rc-btn"
                disabled={submitting}
                onClick={() => void handleConfidenceSubmit('guess')}
              >
                Guess <span className="rc-mono rc-desktop-only" style={{ opacity: 0.65, fontSize: '0.76rem' }}>G</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Post-Reveal Feedback */}
      {submitted && result && (
        <div className="rc-stack" style={{ gap: 14 }} aria-live="polite">
          {/* Verdict Banner (Icon + Text, never color alone) */}
          <div
            className="rc-card rc-stack"
            style={{
              gap: 6,
              borderColor: result.correct ? 'var(--success)' : 'var(--danger)',
              background: result.correct ? 'var(--success-soft)' : 'var(--danger-soft)',
            }}
          >
            <div
              className="rc-row"
              style={{
                color: result.correct ? 'var(--success)' : 'var(--danger)',
                fontWeight: 600,
              }}
            >
              {result.correct ? <CheckCircle2 size={18} /> : <XCircle size={18} />}
              <span>
                {result.correct
                  ? `Correct: ${question.answer}`
                  : `Your answer: ${LETTERS[selectedIdx ?? 0]} · Correct: ${question.answer}`}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-1)' }}>
              {result.outcomeMessage}
            </p>
          </div>

          {/* Correct Rationale */}
          <div className="rc-card rc-stack" style={{ gap: 10 }}>
            <div>
              <p className="rc-eyebrow" style={{ marginBottom: 4 }}>
                Why {question.answer} is right
              </p>
              <p style={{ margin: 0, fontSize: '0.95rem', lineHeight: 1.58 }}>
                {question.options[question.answerIndex]?.rationale}
              </p>
            </div>

            {/* Collapsible Distractors (unless minimalFeedback in diagnostic) */}
            {!minimalFeedback && (
              <div className="rc-stack" style={{ gap: 6, paddingTop: 6, borderTop: '1px solid var(--border)' }}>
                <p className="rc-eyebrow">Why each other option is wrong</p>
                {question.options.map((opt, idx) => {
                  if (idx === question.answerIndex) return null;
                  const open = Boolean(expandedDistractors[idx]);
                  return (
                    <div key={idx} className="rc-card-muted" style={{ padding: '8px 12px' }}>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDistractors((prev) => ({ ...prev, [idx]: !prev[idx] }))
                        }
                        style={{
                          width: '100%',
                          background: 'transparent',
                          border: 0,
                          padding: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontWeight: 500,
                          fontSize: '0.88rem',
                        }}
                        aria-expanded={open}
                      >
                        <span>
                          Option {LETTERS[idx]}: {opt.text}
                          {idx === selectedIdx && ' (your choice)'}
                        </span>
                        {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                      </button>
                      {open && (
                        <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
                          {opt.rationale}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Why did you miss it? (Only when wrong & not minimalFeedback) */}
          {!result.correct && !minimalFeedback && (
            <div className="rc-card rc-stack" style={{ gap: 8 }}>
              <p className="rc-eyebrow">Why did you miss it? (optional · 1 tap)</p>
              <div className="rc-row" style={{ gap: 6 }}>
                {REASON_OPTIONS.map((r) => (
                  <button
                    key={r.value}
                    type="button"
                    className="rc-toggle-chip"
                    data-selected={selectedReason === r.value}
                    onClick={() => void handleReasonClick(r.value)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {selectedReason === 'confused' && data && (
                <select
                  className="rc-select"
                  value={confusedWith}
                  onChange={async (e) => {
                    const val = e.target.value;
                    setConfusedWith(val);
                    if (result.attemptId) {
                      await updateAttemptReason(result.attemptId, 'confused', val || undefined);
                    }
                  }}
                >
                  <option value="">Confused with which concept? (optional)</option>
                  {data.concepts
                    .filter((c) => c.unitId !== question.unitId)
                    .map((c) => (
                      <option key={c.unitId} value={c.unitId}>
                        {c.unitId} · {c.title}
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}

          {/* Concept Link + Universal Bookmark */}
          {!minimalFeedback && (
            <div className="rc-between">
              {concept ? (
                <Link
                  href={`/concept/${concept.slug}`}
                  className="rc-chip rc-chip-accent"
                  style={{ padding: '6px 12px', fontSize: '0.84rem' }}
                >
                  Concept note: {concept.title} →
                </Link>
              ) : (
                <span className="rc-chip">
                  {question.subject} · Tier {question.tier}
                </span>
              )}
              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                onClick={() => void toggleBookmark(question.id)}
              >
                <Bookmark
                  size={15}
                  fill={isBookmarked ? 'currentColor' : 'none'}
                />
                {isBookmarked ? 'Bookmarked' : 'Bookmark'}
              </button>
            </div>
          )}

          <TrustStrip
            reviewers={question.reviewers}
            version={question.version}
            reviewedAt={question.reviewedAt}
            anchors={question.anchors}
            onReport={() => setReportOpen(true)}
          />

          <div className="rc-mobile-action-dock">
            <button
              type="button"
              className="rc-btn rc-btn-primary"
              style={{ width: '100%', minHeight: 48 }}
              onClick={onNext}
            >
              {index + 1 < total ? 'Next question' : 'Finish session'}
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      <ReportSheet
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        itemId={question.id}
        unitId={question.unitId}
        onSubmit={submitReport}
      />
    </div>
  );
}
