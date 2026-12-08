'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Plus, Search } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../components/recall/UiPrimitives';
import type { MissReason } from '../../lib/recall/types';

const REASONS: Array<{ value: MissReason; label: string }> = [
  { value: 'didnt_know', label: "Didn't know" },
  { value: 'confused', label: 'Confused with something' },
  { value: 'misread', label: 'Misread' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'guessed', label: 'Guessed' },
];

export default function LogMissPage() {
  const router = useRouter();
  const { data, loading, logExternalMiss } = useRecall();
  const [query, setQuery] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [customTopic, setCustomTopic] = useState('');
  const [sourceLabel, setSourceLabel] = useState<string>('Marrow');
  const [sessionTag, setSessionTag] = useState('');
  const [reason, setReason] = useState<MissReason | undefined>(undefined);
  const [privateNote, setPrivateNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [batchCount, setBatchCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (loading || !data) {
    return (
      <AppShell activeNav="today">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const resources = data.profile.resourcesUsed.length
    ? data.profile.resourcesUsed
    : ['Marrow', 'PrepLadder', 'Cerebellum', 'DAMS', 'Anki', 'Textbooks', 'Other'];

  const q = query.trim().toLowerCase();
  const matches = q
    ? data.concepts
        .filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.unitId.toLowerCase().includes(q) ||
            c.synonyms.some((s) => s.toLowerCase().includes(q)) ||
            c.subject.toLowerCase().includes(q)
        )
        .slice(0, 8)
    : data.concepts.slice(0, 6);

  const selectedConcept = data.concepts.find((c) => c.unitId === selectedUnitId) ?? null;

  async function handleSave(keepOpen: boolean) {
    if (!selectedUnitId && !customTopic.trim()) return;
    setSubmitting(true);
    try {
      const res = await logExternalMiss({
        unitId: selectedUnitId,
        customTopic: selectedUnitId ? undefined : customTopic.trim(),
        sourceLabel,
        sessionTag: sessionTag.trim() || undefined,
        reason,
        privateNote: privateNote.trim() || undefined,
      });
      setBatchCount((n) => n + 1);
      setStatusMessage(res.statusMessage);
      if (keepOpen) {
        setQuery('');
        setSelectedUnitId(null);
        setCustomTopic('');
        setReason(undefined);
        setPrivateNote('');
        setShowNote(false);
      } else {
        router.push('/today');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell activeNav="today">
      <div className="rc-stack" style={{ gap: 16 }}>
        <div className="rc-between">
          <button type="button" className="rc-btn rc-btn-ghost rc-btn-sm" onClick={() => router.back()}>
            <ArrowLeft size={15} /> Back
          </button>
          {batchCount > 0 && (
            <span className="rc-chip rc-chip-accent">{batchCount} logged this batch</span>
          )}
        </div>

        <div>
          <p className="rc-eyebrow">Fast capture · median ≤10s</p>
          <h1 className="rc-h1">Log a miss</h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Capture misses from Marrow, PrepLadder, Cerebellum, or Anki. External question text is never stored in shared tables.
          </p>
        </div>

        {statusMessage && (
          <div className="rc-card-muted rc-row" role="status" style={{ gap: 8, borderColor: 'var(--success)' }}>
            <Check size={16} color="var(--success)" />
            <span style={{ fontSize: '0.88rem', fontWeight: 500 }}>{statusMessage}</span>
          </div>
        )}

        <section className="rc-card-lg rc-stack" style={{ gap: 16 }}>
          <div className="rc-stack" style={{ gap: 8 }}>
            <label htmlFor="log-concept-search" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              What was it about?
            </label>
            <div className="rc-row" style={{ gap: 8 }}>
              <Search size={16} color="var(--text-3)" />
              <input
                id="log-concept-search"
                className="rc-input"
                autoFocus
                placeholder="Search concept or synonym (WPW, Starling, digoxin, MS murmur)..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  if (selectedUnitId) setSelectedUnitId(null);
                }}
              />
            </div>

            {selectedConcept ? (
              <div className="rc-card-muted rc-between">
                <div>
                  <div style={{ fontWeight: 600 }}>{selectedConcept.title}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    {selectedConcept.unitId} · {selectedConcept.subject}
                  </div>
                </div>
                <button
                  type="button"
                  className="rc-btn rc-btn-ghost rc-btn-sm"
                  onClick={() => setSelectedUnitId(null)}
                >
                  Change
                </button>
              </div>
            ) : (
              <div className="rc-stack" style={{ gap: 6 }}>
                {matches.map((c) => {
                  const isControl =
                    data.arms[c.unitId] === 'CONTROL' && !data.profile.pilotTestCompleted;
                  return (
                    <button
                      key={c.unitId}
                      type="button"
                      className="rc-card-muted rc-between"
                      style={{ textAlign: 'left', cursor: 'pointer' }}
                      onClick={() => {
                        setSelectedUnitId(c.unitId);
                        setCustomTopic('');
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{c.title}</span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}> · {c.subject}</span>
                      </div>
                      {isControl ? (
                        <span className="rc-chip">
                          Held until {formatShortDate(data.profile.pilotReleaseDate)}
                        </span>
                      ) : (
                        <span className="rc-chip">{c.unitId}</span>
                      )}
                    </button>
                  );
                })}
                {q && matches.length === 0 && (
                  <div className="rc-card-muted rc-stack" style={{ gap: 8 }}>
                    <span style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
                      Not in pilot yet (Cardiovascular only). Save as an unscheduled note so we track the content gap:
                    </span>
                    <button
                      type="button"
                      className="rc-btn rc-btn-sm"
                      onClick={() => setCustomTopic(query.trim())}
                    >
                      <Plus size={14} /> Save &ldquo;{query.trim()}&rdquo; under Other topic
                    </button>
                  </div>
                )}
              </div>
            )}

            {customTopic && (
              <div className="rc-card-muted rc-between">
                <div>
                  <div style={{ fontWeight: 600 }}>Other topic: {customTopic}</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    Saved privately · counted as a content signal
                  </div>
                </div>
                <button
                  type="button"
                  className="rc-btn rc-btn-ghost rc-btn-sm"
                  onClick={() => setCustomTopic('')}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          <div className="rc-stack" style={{ gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>Source</span>
            <div className="rc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {resources.map((src) => (
                <button
                  key={src}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={sourceLabel === src}
                  onClick={() => setSourceLabel(src)}
                >
                  {src}
                </button>
              ))}
            </div>
          </div>

          <div className="rc-stack" style={{ gap: 6 }}>
            <label htmlFor="log-session-tag" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              Session tag <span style={{ fontWeight: 400, color: 'var(--text-3)' }}>(optional, kept for batch)</span>
            </label>
            <input
              id="log-session-tag"
              className="rc-input"
              placeholder="e.g., Marrow GT 12"
              value={sessionTag}
              onChange={(e) => setSessionTag(e.target.value)}
            />
          </div>

          <div className="rc-stack" style={{ gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>
              Why did you miss it? <span style={{ fontWeight: 400, color: 'var(--text-3)' }}>(optional)</span>
            </span>
            <div className="rc-row" style={{ flexWrap: 'wrap', gap: 6 }}>
              {REASONS.map((r) => (
                <button
                  key={r.value}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={reason === r.value}
                  onClick={() => setReason(reason === r.value ? undefined : r.value)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            {!showNote ? (
              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                style={{ paddingLeft: 0 }}
                onClick={() => setShowNote(true)}
              >
                + Private note (only you can see this)
              </button>
            ) : (
              <div className="rc-stack" style={{ gap: 6 }}>
                <label htmlFor="log-private-note" style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                  Private note
                </label>
                <textarea
                  id="log-private-note"
                  rows={3}
                  className="rc-input"
                  placeholder="Your own memory hook or confusion note..."
                  value={privateNote}
                  onChange={(e) => setPrivateNote(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="rc-row" style={{ gap: 10 }}>
            <button
              type="button"
              className="rc-btn rc-btn-primary"
              disabled={submitting || (!selectedUnitId && !customTopic.trim())}
              onClick={() => void handleSave(false)}
            >
              Save
            </button>
            <button
              type="button"
              className="rc-btn"
              disabled={submitting || (!selectedUnitId && !customTopic.trim())}
              onClick={() => void handleSave(true)}
            >
              Save &amp; log another
            </button>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
