'use client';

import React, { useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Bookmark, ExternalLink, Plus } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { useRecall } from '../../../components/recall/RecallProvider';
import {
  EmptyState,
  HeldBackBanner,
  ReportSheet,
  SkeletonCard,
  StatusChip,
  SUBJECT_COLORS,
  TrustStrip,
} from '../../../components/recall/UiPrimitives';
import { ClinicalVisual } from '../../../components/recall/ClinicalVisuals';

export default function ConceptNotePage() {
  const params = useParams<{ slug: string }>();
  const { data, loading, toggleBookmark, submitReport, openLogMiss } = useRecall();
  const [reportOpen, setReportOpen] = useState(false);

  if (loading || !data) {
    return (
      <AppShell activeNav="practice">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const allConcepts = [...data.concepts, ...(data.expansionConcepts ?? [])];
  const concept = allConcepts.find(
    (c) => c.slug === params?.slug || c.unitId.toLowerCase() === params?.slug?.toLowerCase()
  );

  if (!concept) {
    return (
      <AppShell activeNav="practice">
        <EmptyState
          title="Concept not found"
          description="This concept was not found in the active Recall bank."
          action={
            <Link href="/practice" className="rc-btn rc-btn-primary">
              Browse concepts
            </Link>
          }
        />
      </AppShell>
    );
  }

  const isHeldBack =
    !data.profile.pilotTestCompleted && data.arms[concept.unitId] === 'CONTROL';
  const status = data.srs[concept.unitId]?.status ?? 'unseen';
  const isBookmarked = data.profile.bookmarks.includes(concept.id);

  const prereqConcepts = concept.prerequisites
    .map((id) => data.concepts.find((c) => c.unitId === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const relatedConcepts = concept.related
    .map((id) => data.concepts.find((c) => c.unitId === id))
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return (
    <AppShell activeNav="practice">
      <div className="rc-stack rc-prose" style={{ gap: 18 }}>
        <div className="rc-between">
          <Link href="/practice" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={16} /> Back to concepts
          </Link>
          <div className="rc-row" style={{ gap: 8 }}>
            <button
              type="button"
              className="rc-btn rc-btn-ghost rc-btn-sm"
              onClick={() => void toggleBookmark(concept.id)}
            >
              <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
              {isBookmarked ? 'Saved' : 'Save'}
            </button>
            <button
              type="button"
              className="rc-btn rc-btn-sm"
              onClick={() => openLogMiss(concept.unitId)}
            >
              <Plus size={14} /> Log miss
            </button>
          </div>
        </div>

        <header className="rc-stack" style={{ gap: 8 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <span className="rc-chip rc-mono">{concept.unitId}</span>
            <span className={SUBJECT_COLORS[concept.subject]}>{concept.subject}</span>
            <span className="rc-chip">Tier {concept.tier}</span>
            <StatusChip status={isHeldBack ? 'held_back' : status} interactive={!isHeldBack} />
          </div>
          <h1 className="rc-h1">{concept.title}</h1>
        </header>

        {/* Strict pilot leakage prevention: CONTROL concepts show only lock banner */}
        {isHeldBack ? (
          <HeldBackBanner releaseDate={data.profile.pilotReleaseDate} />
        ) : (
          <>
            <section className="rc-card-lg rc-stack" style={{ gap: 16 }}>
              <div>
                <p className="rc-eyebrow" style={{ marginBottom: 6 }}>
                  Core idea
                </p>
                <p style={{ margin: 0, fontSize: '1.02rem', lineHeight: 1.62 }}>
                  {concept.coreIdea}
                </p>
              </div>

              {concept.keyDistinctions.length > 0 && (
                <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                  <p className="rc-eyebrow" style={{ marginBottom: 8 }}>
                    Key distinctions
                  </p>
                  <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 8 }}>
                    {concept.keyDistinctions.map((line, i) => (
                      <li key={i} style={{ fontSize: '0.96rem', color: 'var(--text-1)' }}>
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {concept.examTrap && (
                <div
                  className="rc-card-muted"
                  style={{
                    borderLeft: '3px solid var(--warning)',
                    background: 'var(--warning-soft)',
                  }}
                >
                  <p className="rc-eyebrow" style={{ color: 'var(--warning)', marginBottom: 4 }}>
                    Exam trap
                  </p>
                  <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--text-1)' }}>
                    {concept.examTrap}
                  </p>
                </div>
              )}

              {concept.thenVsNow && (
                <div
                  className="rc-card-muted"
                  style={{
                    borderLeft: '3px solid var(--accent)',
                  }}
                >
                  <p className="rc-eyebrow" style={{ color: 'var(--accent-text)', marginBottom: 4 }}>
                    Then vs Now · {concept.thenVsNow.dated}
                  </p>
                  <p style={{ margin: '0 0 6px', fontSize: '0.9rem', color: 'var(--text-2)' }}>
                    <strong>Older textbook / exam convention:</strong> {concept.thenVsNow.examConvention}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-1)' }}>
                    <strong>Current guidance:</strong> {concept.thenVsNow.currentGuidance}
                  </p>
                </div>
              )}
            </section>

            <ClinicalVisual unitId={concept.unitId} />

            {/* Connections */}
            {(prereqConcepts.length > 0 || relatedConcepts.length > 0) && (
              <section className="rc-card rc-stack" style={{ gap: 10 }}>
                <p className="rc-eyebrow">Connections</p>
                {prereqConcepts.length > 0 && (
                  <div className="rc-row" style={{ gap: 6 }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>Builds on:</span>
                    {prereqConcepts.map((p) => (
                      <Link key={p.unitId} href={`/concept/${p.slug}`} className="rc-chip">
                        {p.unitId} · {p.title}
                      </Link>
                    ))}
                  </div>
                )}
                {relatedConcepts.length > 0 && (
                  <div className="rc-row" style={{ gap: 6 }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>Leads to:</span>
                    {relatedConcepts.map((r) => (
                      <Link key={r.unitId} href={`/concept/${r.slug}`} className="rc-chip rc-chip-accent">
                        {r.unitId} · {r.title}
                      </Link>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Test yourself (approved non-holdout practice) */}
            <div className="rc-card rc-between">
              <div>
                <h2 className="rc-h3">Test yourself on {concept.unitId}</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--text-2)' }}>
                  Practice on original non-holdout questions with confidence calibration.
                </p>
              </div>
              <Link href={`/session/${concept.unitId}`} className="rc-btn rc-btn-primary">
                Practice <ArrowRight size={16} />
              </Link>
            </div>

            <TrustStrip
              reviewers={concept.reviewers}
              version={concept.version}
              reviewedAt={concept.reviewedAt}
              anchors={concept.anchors}
              onReport={() => setReportOpen(true)}
            />

            {/* Full Sources Section (F6) */}
            <section className="rc-card rc-stack" style={{ gap: 10 }}>
              <p className="rc-eyebrow">Sources ({concept.anchors.length})</p>
              {concept.anchors.map((a, idx) => (
                <div key={idx} className="rc-between" style={{ fontSize: '0.86rem' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{a.label}</div>
                    <div style={{ color: 'var(--text-2)' }}>
                      {a.locator} · checked {a.checkedOn}
                    </div>
                  </div>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rc-btn rc-btn-ghost rc-btn-sm"
                  >
                    Open <ExternalLink size={14} />
                  </a>
                </div>
              ))}
            </section>
          </>
        )}

        <ReportSheet
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          itemId={concept.id}
          unitId={concept.unitId}
          onSubmit={submitReport}
        />
      </div>
    </AppShell>
  );
}
