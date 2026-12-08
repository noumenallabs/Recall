'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Flag } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { useRecall } from '../../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../../components/recall/UiPrimitives';

const STATUS_LABEL: Record<string, string> = {
  received: 'Received',
  under_review: 'Under review',
  fixed: 'Fixed',
  no_change: 'No change',
};

export default function SettingsReportsPage() {
  const { data, loading } = useRecall();

  if (loading || !data) {
    return (
      <AppShell activeNav="settings">
        <SkeletonCard lines={5} />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav="settings">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div>
          <Link href="/settings" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={15} /> Back to Settings
          </Link>
          <h1 className="rc-h1" style={{ marginTop: 6 }}>
            My content reports
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Every flagged item is reviewed by a doctor within 48 hours. You always see the outcome and the reviewer&rsquo;s one-line reason.
          </p>
        </div>

        {data.reports.length === 0 ? (
          <section className="rc-card-lg rc-stack" style={{ gap: 8 }}>
            <div className="rc-row" style={{ gap: 8 }}>
              <Flag size={16} />
              <strong>No reports submitted yet</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
              If an answer key, rationale, or guideline looks outdated during practice, tap <strong>Report ⚑</strong> on that item.
            </p>
          </section>
        ) : (
          <div className="rc-stack" style={{ gap: 12 }}>
            {data.reports.map((rep) => (
              <section key={rep.id} className="rc-card rc-stack" style={{ gap: 8 }}>
                <div className="rc-between">
                  <div className="rc-row" style={{ gap: 8 }}>
                    <span className="rc-mono" style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                      {rep.itemId}
                    </span>
                    <span className="rc-chip">{rep.type.replace(/_/g, ' ')}</span>
                  </div>
                  <span
                    className={
                      rep.status === 'fixed'
                        ? 'rc-chip rc-chip-success'
                        : rep.status === 'under_review'
                          ? 'rc-chip rc-chip-warning'
                          : 'rc-chip'
                    }
                  >
                    {STATUS_LABEL[rep.status] ?? rep.status}
                  </span>
                </div>
                {rep.text && <p style={{ margin: 0, fontSize: '0.9rem' }}>{rep.text}</p>}
                {rep.suggestedSource && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                    Suggested source: {rep.suggestedSource}
                  </div>
                )}
                {rep.resolutionNote ? (
                  <div className="rc-card-muted" style={{ fontSize: '0.85rem', color: 'var(--accent-text)' }}>
                    <strong>Doctor response:</strong> {rep.resolutionNote}
                  </div>
                ) : (
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                    Submitted {formatShortDate(rep.createdAt)} · SLA: 48 hours
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
