'use client';

import React, { useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Flag,
  HelpCircle,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ConceptStatus,
  ReportType,
  SourceAnchor,
  SubjectArea,
} from '../../lib/recall/types';

export function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export const SUBJECT_COLORS: Record<SubjectArea, string> = {
  Anatomy: 'rc-chip',
  Physiology: 'rc-chip rc-chip-accent',
  Pathology: 'rc-chip rc-chip-warning',
  Pharmacology: 'rc-chip',
  Medicine: 'rc-chip rc-chip-accent',
};

export function StatusChip({
  status,
  interactive = false,
}: {
  status: ConceptStatus | 'held_back';
  interactive?: boolean;
}) {
  const [open, setOpen] = useState(false);

  const labelMap: Record<ConceptStatus | 'held_back', { text: string; cls: string }> = {
    learning: { text: 'Learning', cls: 'rc-chip rc-chip-danger' },
    recovering: { text: 'Recovering', cls: 'rc-chip rc-chip-warning' },
    stable: { text: 'Stable', cls: 'rc-chip rc-chip-success' },
    unseen: { text: 'Unseen', cls: 'rc-chip' },
    held_back: { text: 'Held back', cls: 'rc-chip' },
  };
  const cfg = labelMap[status];

  if (!interactive) {
    return (
      <span className={cfg.cls}>
        {status === 'held_back' && <Lock size={12} aria-hidden="true" />}
        {cfg.text}
      </span>
    );
  }

  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <button
        type="button"
        className={cfg.cls}
        onClick={() => setOpen((v) => !v)}
        style={{ cursor: 'pointer' }}
        aria-expanded={open}
        title="How status is calculated"
      >
        {cfg.text}
        <HelpCircle size={12} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="rc-backdrop"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-label="How concept status works"
        >
          <div className="rc-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="rc-between" style={{ marginBottom: 12 }}>
              <h3 className="rc-h2">How concept status works</h3>
              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                onClick={() => setOpen(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>
            <div className="rc-stack">
              <div className="rc-card-muted">
                <span className="rc-chip rc-chip-danger">Learning</span>
                <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--text-2)' }}>
                  Your last attempt was wrong, or you logged a fresh external miss. Scheduled for rapid recall.
                </p>
              </div>
              <div className="rc-card-muted">
                <span className="rc-chip rc-chip-warning">Recovering</span>
                <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--text-2)' }}>
                  Your last attempt was correct, or a provisional guess that still needs verification.
                </p>
              </div>
              <div className="rc-card-muted">
                <span className="rc-chip rc-chip-success">Stable</span>
                <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--text-2)' }}>
                  Two consecutive correct-and-sure recalls at least 7 days apart. Lucky guesses never count as stable.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </span>
  );
}

export function AnchorSheet({
  open,
  onClose,
  anchors,
  title = 'Evidence & source anchors',
}: {
  open: boolean;
  onClose: () => void;
  anchors: SourceAnchor[];
  title?: string;
}) {
  if (!open) return null;
  return (
    <div className="rc-backdrop" onClick={onClose} role="dialog" aria-label={title}>
      <div className="rc-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="rc-between" style={{ marginBottom: 14 }}>
          <div className="rc-row">
            <BookOpen size={18} style={{ color: 'var(--accent)' }} />
            <h3 className="rc-h2">{title}</h3>
          </div>
          <button
            type="button"
            className="rc-btn rc-btn-ghost rc-btn-sm"
            onClick={onClose}
            aria-label="Close sources"
          >
            <X size={18} />
          </button>
        </div>
        <div className="rc-stack">
          {anchors.map((a, i) => (
            <div key={i} className="rc-card-muted">
              <div className="rc-between">
                <strong style={{ fontSize: '0.92rem' }}>{a.label}</strong>
                <span className="rc-mono" style={{ fontSize: '0.75rem', color: 'var(--text-3)' }}>
                  Checked {a.checkedOn}
                </span>
              </div>
              <p style={{ margin: '6px 0 10px', fontSize: '0.86rem', color: 'var(--text-2)' }}>
                Locator: {a.locator}
              </p>
              <a
                href={a.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rc-btn rc-btn-sm"
                style={{ width: 'fit-content' }}
              >
                Open source <ExternalLink size={14} />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TrustStrip({
  reviewers,
  version,
  reviewedAt,
  anchors,
  onReport,
}: {
  reviewers: string[];
  version: string;
  reviewedAt: string;
  anchors: SourceAnchor[];
  onReport?: () => void;
}) {
  const [showSources, setShowSources] = useState(false);

  return (
    <>
      <div
        className="rc-card-muted rc-between"
        style={{ padding: '10px 14px', fontSize: '0.82rem', color: 'var(--text-2)' }}
      >
        <div className="rc-row" style={{ gap: 8 }}>
          <ShieldCheck size={16} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span>
            Reviewed by {reviewers.length > 0 ? reviewers.join(' & ') : '2 doctors'} ·{' '}
            <span className="rc-mono">{version}</span> · {reviewedAt}
          </span>
        </div>
        <div className="rc-row" style={{ gap: 8 }}>
          <button
            type="button"
            className="rc-btn rc-btn-sm"
            onClick={() => setShowSources(true)}
          >
            Sources ({anchors.length})
          </button>
          {onReport && (
            <button
              type="button"
              className="rc-btn rc-btn-ghost rc-btn-sm"
              onClick={onReport}
              aria-label="Report an issue"
            >
              <Flag size={14} /> Report
            </button>
          )}
        </div>
      </div>
      <AnchorSheet
        open={showSources}
        onClose={() => setShowSources(false)}
        anchors={anchors}
      />
    </>
  );
}

export function ReportSheet({
  open,
  onClose,
  itemId,
  unitId,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  itemId: string;
  unitId: string;
  onSubmit: (payload: {
    itemId: string;
    unitId: string;
    type: ReportType;
    text: string;
    suggestedSource?: string;
  }) => Promise<void>;
}) {
  const [type, setType] = useState<ReportType>('answer_wrong');
  const [text, setText] = useState('');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const options: Array<{ value: ReportType; label: string }> = [
    { value: 'answer_wrong', label: 'Answer seems wrong' },
    { value: 'explanation_unclear', label: 'Explanation unclear' },
    { value: 'outdated', label: 'Outdated' },
    { value: 'typo', label: 'Typo' },
    { value: 'other', label: 'Other' },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await onSubmit({
        itemId,
        unitId,
        type,
        text: text.trim() || options.find((o) => o.value === type)?.label || 'Issue reported',
        suggestedSource: source.trim() || undefined,
      });
      setText('');
      setSource('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rc-backdrop" onClick={onClose} role="dialog" aria-label="Report an issue">
      <form className="rc-sheet rc-stack" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">Content accuracy</p>
            <h3 className="rc-h2">Report an issue ({itemId})</h3>
          </div>
          <button type="button" className="rc-btn rc-btn-ghost rc-btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="rc-row">
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="rc-toggle-chip"
              data-selected={type === o.value}
              onClick={() => setType(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>

        <label className="rc-stack" style={{ gap: 6 }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 500, color: 'var(--text-2)' }}>
            What looks wrong? (optional)
          </span>
          <textarea
            className="rc-textarea"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Describe the discrepancy or ambiguity..."
          />
        </label>

        <label className="rc-stack" style={{ gap: 6 }}>
          <span style={{ fontSize: '0.84rem', fontWeight: 500, color: 'var(--text-2)' }}>
            Source you think is right (optional)
          </span>
          <input
            className="rc-input"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="e.g. Guyton 14e Ch. 9, Harrison 21e..."
          />
        </label>

        <div className="rc-between">
          <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
            A doctor will review this within 48 hours.
          </span>
          <button type="submit" className="rc-btn rc-btn-primary" disabled={busy}>
            {busy ? 'Sending...' : 'Submit report'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function HeldBackBanner({ releaseDate }: { releaseDate: string }) {
  return (
    <div
      className="rc-card-muted rc-row"
      style={{ alignItems: 'flex-start', borderColor: 'var(--border-strong)' }}
    >
      <Lock size={18} style={{ color: 'var(--text-2)', marginTop: 2, flexShrink: 0 }} />
      <div>
        <strong style={{ fontSize: '0.92rem' }}>Held back until {releaseDate} (pilot)</strong>
        <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-2)' }}>
          This concept is in your control arm so the 30-day pilot can measure what Recall adds over your usual revision. Notes and practice items unlock immediately after your Day-30 test.
        </p>
      </div>
    </div>
  );
}

export function StatTile({
  label,
  value,
  denominator,
  helper,
  insufficientText,
}: {
  label: string;
  value?: string;
  denominator?: string;
  helper?: string;
  insufficientText?: string;
}) {
  return (
    <div className="rc-card rc-stack" style={{ gap: 6 }}>
      <p className="rc-eyebrow">{label}</p>
      {insufficientText ? (
        <p style={{ margin: 0, fontSize: '0.9rem', color: 'var(--text-2)' }}>
          {insufficientText}
        </p>
      ) : (
        <>
          <div className="rc-row" style={{ alignItems: 'baseline', gap: 8 }}>
            <span className="rc-mono" style={{ fontSize: '1.6rem', fontWeight: 600 }}>
              {value}
            </span>
            {denominator && (
              <span className="rc-mono" style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
                {denominator}
              </span>
            )}
          </div>
          {helper && (
            <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-2)' }}>
              {helper}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div className="rc-card rc-stack" aria-busy="true">
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="rc-skeleton"
          style={{ width: i === 0 ? '42%' : i === lines - 1 ? '68%' : '100%' }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rc-card-lg rc-stack" style={{ alignItems: 'flex-start' }}>
      <h2 className="rc-h2">{title}</h2>
      <p style={{ margin: 0, color: 'var(--text-2)', maxWidth: '52ch' }}>{description}</p>
      {action}
    </div>
  );
}
