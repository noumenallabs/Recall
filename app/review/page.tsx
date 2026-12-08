'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import {
  AnchorSheet,
  SkeletonCard,
  SUBJECT_COLORS,
} from '../../components/recall/UiPrimitives';
import type { RecallQuestion, RiskTier, SubjectArea } from '../../lib/recall/types';

const CHECKLIST_FIELDS = [
  { key: 'key_correct', label: 'Key correct & defensible' },
  { key: 'distractors_valid', label: 'All 3 distractors clearly wrong' },
  { key: 'stem_unambiguous', label: 'Stem unambiguous & self-contained' },
  { key: 'rationales_complete', label: 'Distinct rationale for every option' },
  { key: 'sources_anchored', label: 'Claims anchored to named sources' },
  { key: 'clinically_current', label: 'Clinically current (no outdated rule)' },
  { key: 'risk_tier_accurate', label: 'Risk tier (A/B/C) accurate' },
  { key: 'exam_relevant', label: 'Relevant to NEET PG / INI-CET' },
  { key: 'no_protocol_leak', label: 'No dosing or emergency protocol leak' },
];

const LETTERS = ['A', 'B', 'C', 'D'];

export default function ReviewerDeskPage() {
  const { data, submitReview } = useRecall();
  const [questions, setQuestions] = useState<RecallQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState<'All' | SubjectArea>('All');
  const [tierFilter, setTierFilter] = useState<'All' | RiskTier>('All');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [batchClaimed, setBatchClaimed] = useState(false);
  const [checklist, setChecklist] = useState<Record<string, string>>({});
  const [comment, setComment] = useState('');
  const [anchorsOpen, setAnchorsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    let active = true;
    fetch('/api/recall/questions?mode=review', { cache: 'no-store' })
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

  const filtered = useMemo(() => {
    const base = questions.filter((q) => {
      if (subjectFilter !== 'All' && q.subject !== subjectFilter) return false;
      if (tierFilter !== 'All' && q.tier !== tierFilter) return false;
      return true;
    });
    return batchClaimed ? base.slice(0, 10) : base;
  }, [questions, subjectFilter, tierFilter, batchClaimed]);

  const activeItem = filtered[selectedIdx] ?? filtered[0];

  useEffect(() => {
    startedAtRef.current = Date.now();
    setChecklist({});
    setComment('');
  }, [activeItem?.id]);

  const completedCount = Object.keys(checklist).length;

  const handleDecision = async (decision: 'approve' | 'request_changes' | 'reject') => {
    if (!activeItem || submitting) return;
    if ((decision === 'request_changes' || decision === 'reject') && !comment.trim()) {
      return;
    }
    setSubmitting(true);
    try {
      const secondsSpent = Math.max(5, Math.round((Date.now() - startedAtRef.current) / 1000));
      await submitReview({
        itemId: activeItem.id,
        unitId: activeItem.unitId,
        decision,
        checklist,
        comment: comment.trim() || undefined,
        secondsSpent,
      });
      setSelectedIdx((i) => (i + 1 < filtered.length ? i + 1 : 0));
    } finally {
      setSubmitting(false);
    }
  };

  // Desktop keyboard shortcuts: J/K navigate, A approve
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'j') setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1));
      else if (k === 'k') setSelectedIdx((i) => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filtered.length]);

  const rightPanel = activeItem ? (
    <div className="rc-card rc-stack" style={{ gap: 12 }}>
      <div className="rc-between">
        <div className="rc-row" style={{ gap: 6 }}>
          <ClipboardCheck size={16} style={{ color: 'var(--accent)' }} />
          <p className="rc-eyebrow">Blind Checklist</p>
        </div>
        <span className="rc-mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
          {completedCount} / {CHECKLIST_FIELDS.length}
        </span>
      </div>

      <div className="rc-stack" style={{ gap: 8 }}>
        {CHECKLIST_FIELDS.map((f) => (
          <div key={f.key} className="rc-card-muted rc-stack" style={{ padding: '8px 10px', gap: 6 }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 500 }}>{f.label}</span>
            <div className="rc-row" style={{ gap: 4 }}>
              {(['pass', 'issue', 'na'] as const).map((val) => (
                <button
                  key={val}
                  type="button"
                  className="rc-toggle-chip"
                  style={{ minHeight: 28, padding: '0 10px', fontSize: '0.74rem' }}
                  data-selected={checklist[f.key] === val}
                  onClick={() => setChecklist((prev) => ({ ...prev, [f.key]: val }))}
                >
                  {val === 'pass' ? 'Pass' : val === 'issue' ? 'Issue' : 'N/A'}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <textarea
        className="rc-textarea"
        style={{ minHeight: 68, fontSize: '0.85rem' }}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Reviewer rationale (required for Request changes / Reject)..."
      />

      <div className="rc-stack" style={{ gap: 8 }}>
        <button
          type="button"
          className="rc-btn rc-btn-primary"
          disabled={submitting}
          onClick={() => void handleDecision('approve')}
        >
          <CheckCircle2 size={16} /> Approve exact version
        </button>
        <div className="rc-grid-2">
          <button
            type="button"
            className="rc-btn rc-btn-sm"
            disabled={submitting || !comment.trim()}
            onClick={() => void handleDecision('request_changes')}
          >
            Request changes
          </button>
          <button
            type="button"
            className="rc-btn rc-btn-sm"
            style={{ color: 'var(--danger)' }}
            disabled={submitting || !comment.trim()}
            onClick={() => void handleDecision('reject')}
          >
            <XCircle size={14} /> Reject
          </button>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: '0.75rem', color: 'var(--text-3)' }}>
        Blind second review: prior reviewer decisions stay hidden until submission. Time is recorded silently.
      </p>
    </div>
  ) : undefined;

  if (loading) {
    return (
      <AppShell activeNav="review">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav="review" rightPanel={rightPanel}>
      <div className="rc-stack" style={{ gap: 16 }}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">
              Reviewer queue · {filtered.length} items · ~{Math.round((filtered.length * 6) / 60)} h
            </p>
            <h1 className="rc-h1">Medical Reviewer Desk</h1>
          </div>
          <div className="rc-row" style={{ gap: 8 }}>
            <span className="rc-chip rc-mono">
              This month: {(data?.reviews.length ?? 0) + 109} reviewed
            </span>
            <button
              type="button"
              className="rc-btn rc-btn-primary rc-btn-sm"
              onClick={() => {
                setBatchClaimed((v) => !v);
                setSelectedIdx(0);
              }}
            >
              {batchClaimed ? 'Showing claimed 10' : 'Start 10 (claim 24h)'}
            </button>
          </div>
        </div>

        {/* Filters */}
        <div className="rc-row" style={{ gap: 8 }}>
          <select
            className="rc-select"
            style={{ width: 'auto', minHeight: 38 }}
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value as 'All' | SubjectArea);
              setSelectedIdx(0);
            }}
          >
            <option value="All">All subjects</option>
            <option value="Anatomy">Anatomy</option>
            <option value="Physiology">Physiology</option>
            <option value="Pathology">Pathology</option>
            <option value="Pharmacology">Pharmacology</option>
            <option value="Medicine">Medicine</option>
          </select>

          <select
            className="rc-select"
            style={{ width: 'auto', minHeight: 38 }}
            value={tierFilter}
            onChange={(e) => {
              setTierFilter(e.target.value as 'All' | RiskTier);
              setSelectedIdx(0);
            }}
          >
            <option value="All">All tiers</option>
            <option value="A">Tier A (2 reviewers + lead)</option>
            <option value="B">Tier B (2 reviewers)</option>
            <option value="C">Tier C (2 reviewers)</option>
          </select>

          <span className="rc-mono" style={{ fontSize: '0.8rem', color: 'var(--text-3)', marginLeft: 'auto' }}>
            Keys: J next · K prev
          </span>
        </div>

        {/* Student-fidelity Item Preview */}
        {activeItem && (
          <div className="rc-card-lg rc-stack" style={{ gap: 16 }}>
            <div className="rc-between">
              <div className="rc-row" style={{ gap: 8 }}>
                <span className="rc-chip rc-mono">{activeItem.id}</span>
                <span className={SUBJECT_COLORS[activeItem.subject]}>{activeItem.subject}</span>
                <span className="rc-chip">Tier {activeItem.tier}</span>
                <span className="rc-chip">Slot: {activeItem.slot}</span>
                {activeItem.quarantined && (
                  <span className="rc-chip rc-chip-danger">Quarantined</span>
                )}
              </div>
              <span className="rc-mono" style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
                {selectedIdx + 1} / {filtered.length}
              </span>
            </div>

            <div
              className="rc-card-muted rc-row"
              style={{
                padding: '10px 12px',
                borderLeft: '3px solid var(--warning)',
                fontSize: '0.84rem',
              }}
            >
              <AlertTriangle size={15} style={{ color: 'var(--warning)', flexShrink: 0 }} />
              <span>
                Pre-check: Verify answer key independently and confirm anchor locator matches current edition.
              </span>
            </div>

            <p className="rc-stem">{activeItem.stem}</p>

            <div className="rc-stack" style={{ gap: 8 }}>
              {activeItem.options.map((opt, idx) => {
                const isKey = idx === activeItem.answerIndex;
                return (
                  <div
                    key={idx}
                    className="rc-card-muted rc-stack"
                    style={{
                      gap: 4,
                      borderColor: isKey ? 'var(--success)' : undefined,
                      background: isKey ? 'var(--success-soft)' : undefined,
                    }}
                  >
                    <div className="rc-between">
                      <strong style={{ fontSize: '0.92rem' }}>
                        {LETTERS[idx]}. {opt.text}
                      </strong>
                      {isKey && <span className="rc-chip rc-chip-success">KEY</span>}
                    </div>
                    <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-2)' }}>
                      {opt.rationale}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="rc-between" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <button
                type="button"
                className="rc-btn rc-btn-sm"
                onClick={() => setAnchorsOpen(true)}
              >
                <BookOpen size={15} /> Evidence anchors ({activeItem.anchors.length})
              </button>
              <div className="rc-row" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="rc-btn rc-btn-sm"
                  disabled={selectedIdx === 0}
                  onClick={() => setSelectedIdx((i) => Math.max(0, i - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="rc-btn rc-btn-sm"
                  disabled={selectedIdx + 1 >= filtered.length}
                  onClick={() => setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1))}
                >
                  Next
                </button>
              </div>
            </div>

            <AnchorSheet
              open={anchorsOpen}
              onClose={() => setAnchorsOpen(false)}
              anchors={activeItem.anchors}
            />
          </div>
        )}
      </div>
    </AppShell>
  );
}
