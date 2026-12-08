'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Plus, Search, X } from 'lucide-react';
import type { MissReason, RecallConceptNote } from '../../lib/recall/types';
import { useRecall } from './RecallProvider';

const REASONS: Array<{ value: MissReason; label: string }> = [
  { value: 'didnt_know', label: "Didn't know" },
  { value: 'confused', label: 'Confused with something' },
  { value: 'misread', label: 'Misread' },
  { value: 'forgot', label: 'Forgot' },
  { value: 'guessed', label: 'Guessed' },
];

export function LogMissSheet() {
  const {
    data,
    logMissOpen,
    closeLogMiss,
    prefillUnitId,
    logExternalMiss,
    notify,
  } = useRecall();

  const [query, setQuery] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState<string | null>(null);
  const [customTopic, setCustomTopic] = useState('');
  const [useCustomTopic, setUseCustomTopic] = useState(false);
  const [sourceLabel, setSourceLabel] = useState('Marrow');
  const [sessionTag, setSessionTag] = useState('');
  const [reason, setReason] = useState<MissReason | undefined>(undefined);
  const [confusedWithUnitId, setConfusedWithUnitId] = useState<string>('');
  const [privateNote, setPrivateNote] = useState('');
  const [showNote, setShowNote] = useState(false);
  const [batchCount, setBatchCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const openedAtRef = useRef<number>(Date.now());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!logMissOpen) {
      setBatchCount(0);
      return;
    }
    openedAtRef.current = Date.now();
    setElapsedSec(0);
    if (prefillUnitId) {
      setSelectedUnitId(prefillUnitId);
      setUseCustomTopic(false);
    } else {
      setSelectedUnitId(null);
      setQuery('');
      setUseCustomTopic(false);
    }
    if (data?.profile.resourcesUsed?.[0]) {
      setSourceLabel((prev) => prev || data.profile.resourcesUsed[0]);
    }
    const timer = setInterval(() => {
      setElapsedSec(Math.round(((Date.now() - openedAtRef.current) / 1000) * 10) / 10);
    }, 200);
    setTimeout(() => searchInputRef.current?.focus(), 40);
    return () => clearInterval(timer);
  }, [logMissOpen, prefillUnitId, data?.profile.resourcesUsed]);

  const concepts = data?.concepts ?? [];

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Suggest recent misses + today's concepts before typing
      const priorityIds = new Set<string>([
        ...(data?.todayPlan.items.slice(0, 4).map((i) => i.unitId) ?? []),
        ...(data?.mistakes.slice(0, 4).map((m) => m.unitId) ?? []),
      ]);
      const suggested = concepts.filter((c) => priorityIds.has(c.unitId));
      return (suggested.length > 0 ? suggested : concepts).slice(0, 6);
    }
    const scored: Array<{ c: RecallConceptNote; s: number }> = [];
    for (const c of concepts) {
      const t = c.title.toLowerCase();
      const id = c.unitId.toLowerCase();
      let s = 0;
      if (id === q || t === q) s = 100;
      else if (c.synonyms.some((syn) => syn.toLowerCase() === q)) s = 95;
      else if (t.startsWith(q) || id.startsWith(q)) s = 85;
      else if (c.synonyms.some((syn) => syn.toLowerCase().startsWith(q))) s = 80;
      else if (t.includes(q)) s = 70;
      else if (c.synonyms.some((syn) => syn.toLowerCase().includes(q))) s = 65;
      else if (c.subject.toLowerCase().includes(q)) s = 40;
      if (s > 0) scored.push({ c, s });
    }
    scored.sort((a, b) => b.s - a.s || a.c.unitId.localeCompare(b.c.unitId));
    return scored.slice(0, 6).map((x) => x.c);
  }, [query, concepts, data?.todayPlan.items, data?.mistakes]);

  if (!logMissOpen) return null;

  const selectedConcept = selectedUnitId
    ? concepts.find((c) => c.unitId === selectedUnitId) ?? null
    : null;

  const todayIso = new Date().toISOString().slice(0, 10);
  const alreadyLoggedToday = Boolean(
    selectedUnitId &&
      data?.externalMisses.some(
        (m) => m.unitId === selectedUnitId && m.createdAt.slice(0, 10) === todayIso
      )
  );

  const sources = Array.from(
    new Set([...(data?.profile.resourcesUsed ?? []), 'Marrow', 'PrepLadder', 'Cerebellum', 'Anki', 'Textbooks'])
  );

  const canSave = Boolean(selectedUnitId || (useCustomTopic && customTopic.trim()));

  const handleSave = async (keepOpen: boolean) => {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const secondsToSave = Math.round(((Date.now() - openedAtRef.current) / 1000) * 10) / 10;
      const res = await logExternalMiss({
        unitId: useCustomTopic ? null : selectedUnitId,
        customTopic: useCustomTopic ? customTopic.trim() : undefined,
        sourceLabel,
        sessionTag: sessionTag.trim() || undefined,
        reason,
        confusedWithUnitId: reason === 'confused' && confusedWithUnitId ? confusedWithUnitId : undefined,
        privateNote: privateNote.trim() || undefined,
        secondsToSave,
      });
      notify(res.statusMessage);
      if (keepOpen) {
        setBatchCount((c) => c + 1);
        setSelectedUnitId(null);
        setUseCustomTopic(false);
        setCustomTopic('');
        setQuery('');
        setReason(undefined);
        setConfusedWithUnitId('');
        setPrivateNote('');
        setShowNote(false);
        openedAtRef.current = Date.now();
        setElapsedSec(0);
        setTimeout(() => searchInputRef.current?.focus(), 30);
      } else {
        closeLogMiss();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="rc-backdrop"
      onClick={closeLogMiss}
      role="dialog"
      aria-modal="true"
      aria-label="Log a miss"
    >
      <div className="rc-sheet rc-stack" onClick={(e) => e.stopPropagation()}>
        <div className="rc-between">
          <div>
            <div className="rc-row" style={{ gap: 8 }}>
              <h2 className="rc-h2">Log a miss</h2>
              <span
                className="rc-mono"
                style={{
                  fontSize: '0.76rem',
                  color: elapsedSec <= 10 ? 'var(--accent-text)' : 'var(--text-3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Clock size={12} /> {elapsedSec.toFixed(1)}s
              </span>
              {batchCount > 0 && (
                <span className="rc-chip rc-chip-success">{batchCount} logged this batch</span>
              )}
            </div>
          </div>
          <button
            type="button"
            className="rc-btn rc-btn-ghost rc-btn-sm"
            onClick={closeLogMiss}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* 1. Search First */}
        {!selectedConcept && !useCustomTopic ? (
          <div className="rc-stack" style={{ gap: 8 }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-3)',
                }}
              />
              <input
                ref={searchInputRef}
                className="rc-input"
                style={{ paddingLeft: 38 }}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="What was it about? (e.g. WPW, Starling, MAP, LAD, tamponade)"
                aria-label="Search concept"
              />
            </div>

            <div className="rc-stack" style={{ gap: 6 }}>
              {matches.map((c) => (
                <button
                  key={c.unitId}
                  type="button"
                  className="rc-card-muted rc-between"
                  style={{
                    padding: '10px 12px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    width: '100%',
                  }}
                  onClick={() => setSelectedUnitId(c.unitId)}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{c.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                      <span className="rc-mono">{c.unitId}</span> · {c.subject}
                    </div>
                  </div>
                  <Plus size={16} style={{ color: 'var(--accent)' }} />
                </button>
              ))}

              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                style={{ justifyContent: 'flex-start', color: 'var(--text-2)' }}
                onClick={() => {
                  setUseCustomTopic(true);
                  setCustomTopic(query);
                }}
              >
                Not listed in cardiovascular pilot? Save as private note →
              </button>
            </div>
          </div>
        ) : useCustomTopic ? (
          <div className="rc-card-muted rc-stack" style={{ gap: 8 }}>
            <div className="rc-between">
              <span className="rc-eyebrow">Other topic (not scheduled in pilot)</span>
              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                onClick={() => setUseCustomTopic(false)}
              >
                Change
              </button>
            </div>
            <input
              className="rc-input"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="Topic name (saved privately & logged as content demand)"
            />
          </div>
        ) : (
          <div className="rc-card-muted rc-between" style={{ borderColor: 'var(--accent)' }}>
            <div>
              <div style={{ fontWeight: 600 }}>{selectedConcept?.title}</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                <span className="rc-mono">{selectedConcept?.unitId}</span> · {selectedConcept?.subject}
              </div>
            </div>
            <button
              type="button"
              className="rc-btn rc-btn-ghost rc-btn-sm"
              onClick={() => {
                setSelectedUnitId(null);
                setTimeout(() => searchInputRef.current?.focus(), 30);
              }}
            >
              Change
            </button>
          </div>
        )}

        {alreadyLoggedToday && (
          <div
            className="rc-card-muted"
            style={{
              padding: '8px 12px',
              background: 'var(--warning-soft)',
              color: 'var(--warning)',
              fontSize: '0.84rem',
              fontWeight: 500,
            }}
          >
            Already logged today. Add another miss?
          </div>
        )}

        {/* 2. Source Chips */}
        <div className="rc-stack" style={{ gap: 6 }}>
          <span className="rc-eyebrow">Source</span>
          <div className="rc-row" style={{ gap: 6 }}>
            {sources.map((src) => (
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

        {/* 3. Optional sticky session tag */}
        <label className="rc-stack" style={{ gap: 4 }}>
          <span className="rc-eyebrow">Session tag (optional · kept across batch)</span>
          <input
            className="rc-input"
            value={sessionTag}
            onChange={(e) => setSessionTag(e.target.value)}
            placeholder="e.g. Marrow GT 12, PrepLadder Cardio Mini Test"
          />
        </label>

        {/* 4. Optional Reason Chips */}
        <div className="rc-stack" style={{ gap: 6 }}>
          <span className="rc-eyebrow">Why did you miss it? (optional)</span>
          <div className="rc-row" style={{ gap: 6 }}>
            {REASONS.map((r) => (
              <button
                key={r.value}
                type="button"
                className="rc-toggle-chip"
                data-selected={reason === r.value}
                onClick={() => setReason((prev) => (prev === r.value ? undefined : r.value))}
              >
                {r.label}
              </button>
            ))}
          </div>
          {reason === 'confused' && (
            <select
              className="rc-select"
              value={confusedWithUnitId}
              onChange={(e) => setConfusedWithUnitId(e.target.value)}
              aria-label="Confused with which concept"
            >
              <option value="">Confused with which concept? (optional)</option>
              {concepts
                .filter((c) => c.unitId !== selectedUnitId)
                .map((c) => (
                  <option key={c.unitId} value={c.unitId}>
                    {c.unitId} · {c.title}
                  </option>
                ))}
            </select>
          )}
        </div>

        {/* 5. Collapsed Private Note */}
        <div>
          <button
            type="button"
            className="rc-btn rc-btn-ghost rc-btn-sm"
            onClick={() => setShowNote((v) => !v)}
            style={{ paddingLeft: 0 }}
          >
            {showNote ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            Private note (only you can see this)
          </button>
          {showNote && (
            <textarea
              className="rc-textarea"
              style={{ marginTop: 6 }}
              value={privateNote}
              onChange={(e) => setPrivateNote(e.target.value)}
              placeholder="Write the distinction you want to remember—never paste copyrighted QBank stems."
            />
          )}
        </div>

        {/* 6. Save & Batch Actions */}
        <div className="rc-row" style={{ justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
          <button
            type="button"
            className="rc-btn"
            disabled={!canSave || saving}
            onClick={() => void handleSave(true)}
          >
            Save &amp; log another
          </button>
          <button
            type="button"
            className="rc-btn rc-btn-primary"
            disabled={!canSave || saving}
            onClick={() => void handleSave(false)}
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}
