'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Layers, Lock, Search } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import {
  SkeletonCard,
  StatusChip,
  SUBJECT_COLORS,
} from '../../components/recall/UiPrimitives';
import type { SubjectArea } from '../../lib/recall/types';

const SUBJECTS: Array<'All' | SubjectArea> = [
  'All',
  'Anatomy',
  'Physiology',
  'Pathology',
  'Pharmacology',
  'Medicine',
];

interface GroupedTrack {
  key: string;
  label: string;
  packCount: number;
  conceptCount: number;
  questionCount: number;
  attemptedCount: number;
}

export default function PracticePage() {
  const { data, loading, openLogMiss } = useRecall();
  const [scope, setScope] = useState<'all' | 'core' | 'packs'>('all');
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState<'All' | SubjectArea>('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'weak' | 'stable' | 'held_back'>('all');

  const allConcepts = useMemo(() => {
    if (!data) return [];
    if (scope === 'core') return data.concepts;
    return [...data.concepts, ...(data.expansionConcepts ?? [])];
  }, [data, scope]);

  const groupedTracks = useMemo<GroupedTrack[]>(() => {
    const mods = data?.expansionSummary?.modules ?? [];
    const map = new Map<string, GroupedTrack>();
    for (const m of mods) {
      const swarmMatch = m.key.match(/^(swarm-[a-z-]+)-part\d+$/);
      const groupKey = swarmMatch ? swarmMatch[1] : m.key;
      const groupLabel = swarmMatch
        ? m.label.replace(/\s*\(Part \d+\)$/, '')
        : m.label;
      const existing = map.get(groupKey);
      if (existing) {
        existing.packCount += 1;
        existing.conceptCount += m.conceptCount;
        existing.questionCount += m.questionCount;
        existing.attemptedCount += m.attemptedCount ?? 0;
      } else {
        map.set(groupKey, {
          key: groupKey,
          label: groupLabel,
          packCount: 1,
          conceptCount: m.conceptCount,
          questionCount: m.questionCount,
          attemptedCount: m.attemptedCount ?? 0,
        });
      }
    }
    return Array.from(map.values());
  }, [data?.expansionSummary]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return allConcepts.filter((c) => {
      if (subject !== 'All' && c.subject !== subject) return false;
      const isHeldBack =
        !data.profile.pilotTestCompleted && data.arms[c.unitId] === 'CONTROL';
      const status = data.srs[c.unitId]?.status ?? 'unseen';
      if (statusFilter === 'held_back' && !isHeldBack) return false;
      if (statusFilter === 'stable' && status !== 'stable') return false;
      if (statusFilter === 'weak' && (isHeldBack || (status !== 'learning' && status !== 'recovering')))
        return false;

      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.unitId.toLowerCase().includes(q) ||
        (c.moduleLabel?.toLowerCase().includes(q) ?? false) ||
        c.synonyms.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [data, allConcepts, query, subject, statusFilter]);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return groupedTracks;
    return groupedTracks.filter(
      (t) => t.label.toLowerCase().includes(q) || t.key.toLowerCase().includes(q)
    );
  }, [groupedTracks, query]);

  if (loading || !data) {
    return (
      <AppShell activeNav="practice">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const totalConcepts = data.concepts.length + (data.expansionSummary?.totalConcepts ?? 0);
  const totalQuestions = 250 + (data.expansionSummary?.totalQuestions ?? 0);

  return (
    <AppShell activeNav="practice">
      <div className="rc-stack" style={{ gap: 16 }}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">
              {totalConcepts} concepts · {totalQuestions.toLocaleString()} MCQs
            </p>
            <h1 className="rc-h1">Practice &amp; Concept Browser</h1>
          </div>
          <div className="rc-row" style={{ gap: 8 }}>
            <Link
              href={subject !== 'All' ? `/session/subject:${encodeURIComponent(subject)}` : '/session/weak'}
              className="rc-btn rc-btn-primary rc-btn-sm"
            >
              {subject !== 'All' ? `Drill ${subject} (25)` : 'Drill weak topics'}{' '}
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>

        {/* Scope switcher */}
        <div className="rc-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={scope === 'all'}
            onClick={() => setScope('all')}
          >
            All concepts ({totalConcepts})
          </button>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={scope === 'packs'}
            onClick={() => setScope('packs')}
          >
            <Layers size={13} style={{ marginRight: 4 }} />
            MCQ Packs ({data.expansionSummary?.totalQuestions.toLocaleString() ?? 0} expansion)
          </button>
          <button
            type="button"
            className="rc-toggle-chip"
            data-selected={scope === 'core'}
            onClick={() => setScope('core')}
          >
            Core CV Pilot (50)
          </button>
        </div>

        {scope !== 'core' && data.expansionSummary && (
          <div
            className="rc-card-muted"
            style={{
              padding: '10px 14px',
              borderLeft: `3px solid ${/LLM-APPROVED/i.test(data.expansionSummary.state) ? 'var(--accent)' : 'var(--warning)'}`,
              fontSize: '0.84rem',
              color: 'var(--text-2)',
            }}
          >
            <strong style={{ color: 'var(--text-1)' }}>
              {data.expansionSummary.state}
            </strong>{' '}
            · {data.expansionSummary.moduleCount} expansion packs (
            {data.expansionSummary.totalQuestions.toLocaleString()} MCQs,{' '}
            {data.expansionSummary.humanClinicianClearances} human clinician clearances).
          </div>
        )}

        {/* Search */}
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
            className="rc-input"
            style={{ paddingLeft: 38 }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              scope === 'packs'
                ? 'Search expansion MCQ packs (e.g. Physiology, Surgery, Pharmacology, OBG)...'
                : `Search ${totalConcepts} concepts or synonyms (e.g. WPW, RTA, sepsis, shock)...`
            }
          />
        </div>

        {/* Subject Filters */}
        {scope !== 'packs' && (
          <div className="rc-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {SUBJECTS.map((s) => (
              <button
                key={s}
                type="button"
                className="rc-toggle-chip"
                data-selected={subject === s}
                onClick={() => setSubject(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {/* Status Filter */}
        {scope !== 'packs' && (
          <div className="rc-row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['all', 'All statuses'],
                ['weak', 'Needs work'],
                ['stable', 'Stable'],
                ['held_back', 'Held back (pilot)'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className="rc-btn rc-btn-sm"
                style={{
                  borderColor: statusFilter === val ? 'var(--accent)' : undefined,
                  color: statusFilter === val ? 'var(--accent-text)' : 'var(--text-2)',
                }}
                onClick={() => setStatusFilter(val)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Expansion MCQ Tracks View */}
        {scope === 'packs' ? (
          <div className="rc-stack" style={{ gap: 8 }}>
            {filteredTracks.map((t) => (
              <div key={t.key} className="rc-card rc-between" style={{ padding: '12px 14px' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>{t.label}</div>
                  <div className="rc-row" style={{ gap: 6, marginTop: 6 }}>
                    <span className="rc-chip">{t.questionCount} MCQs</span>
                    {t.attemptedCount > 0 && (
                      <span className="rc-chip rc-chip-accent">
                        {t.attemptedCount} / {t.questionCount} done
                      </span>
                    )}
                    {t.conceptCount > 0 && (
                      <span className="rc-chip">{t.conceptCount} concepts</span>
                    )}
                    {t.packCount > 1 && (
                      <span className="rc-chip">{t.packCount} parts</span>
                    )}
                  </div>
                </div>
                <Link
                  href={`/session/pack:${encodeURIComponent(t.key)}`}
                  className="rc-btn rc-btn-primary rc-btn-sm"
                >
                  {t.attemptedCount > 0 ? 'Next 25 unseen' : 'Practice 25'} <ArrowRight size={14} />
                </Link>
              </div>
            ))}
          </div>
        ) : (
          /* Concept List (capped at 100 rendered rows for snappy DOM performance; search narrows further) */
          <div className="rc-stack" style={{ gap: 8 }}>
            {filtered.slice(0, 100).map((c) => {
              const isHeldBack =
                !data.profile.pilotTestCompleted && data.arms[c.unitId] === 'CONTROL';
              const status = data.srs[c.unitId]?.status ?? 'unseen';
              return (
                <div key={c.unitId} className="rc-card rc-between" style={{ padding: '12px 14px' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="rc-row" style={{ gap: 8 }}>
                      <span className="rc-mono" style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                        {c.unitId}
                      </span>
                      <Link
                        href={`/concept/${c.slug}`}
                        style={{ fontWeight: 600, fontSize: '0.95rem' }}
                      >
                        {c.title}
                      </Link>
                    </div>
                    <div className="rc-row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      <span className={SUBJECT_COLORS[c.subject]}>{c.subject}</span>
                      <span className="rc-chip">Tier {c.tier}</span>
                      {c.reviewState && (
                        <span className="rc-chip">
                          {/LLM-APPROVED/i.test(c.reviewState) ? 'AI-Approved' : 'Draft'}
                        </span>
                      )}
                      {isHeldBack ? (
                        <span className="rc-chip">
                          <Lock size={11} /> Held back until {data.profile.pilotReleaseDate}
                        </span>
                      ) : (
                        <StatusChip status={status} />
                      )}
                    </div>
                  </div>
                  <div className="rc-row" style={{ gap: 6 }}>
                    {!isHeldBack && (
                      <Link href={`/session/${c.unitId}`} className="rc-btn rc-btn-sm">
                        Practice
                      </Link>
                    )}
                    <Link href={`/concept/${c.slug}`} className="rc-btn rc-btn-ghost rc-btn-sm">
                      Note
                    </Link>
                  </div>
                </div>
              );
            })}
            {filtered.length > 100 && (
              <div className="rc-card-muted" style={{ fontSize: '0.86rem', color: 'var(--text-2)' }}>
                Showing first 100 of {filtered.length} matching concepts — type in search or filter by subject to narrow.
              </div>
            )}
            {filtered.length === 0 && (
              <div className="rc-card-muted rc-between">
                <span style={{ fontSize: '0.9rem', color: 'var(--text-2)' }}>
                  No matching concepts found.
                </span>
                <button
                  type="button"
                  className="rc-btn rc-btn-sm"
                  onClick={() => openLogMiss()}
                >
                  Save as private note
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}
