'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../components/recall/UiPrimitives';
import type { TextScale, ThemeMode } from '../../lib/recall/types';

export default function SettingsPage() {
  const { data, loading, updateProfile, resetDemoData, notify } = useRecall();
  const [deleteText, setDeleteText] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (loading || !data) {
    return (
      <AppShell activeNav="settings">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const { profile, reports } = data;

  return (
    <AppShell activeNav="settings">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div className="rc-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <p className="rc-eyebrow">Preferences, data control &amp; reports</p>
            <h1 className="rc-h1">Settings</h1>
          </div>
          <div className="rc-row" style={{ gap: 8 }}>
            <Link href="/settings/data" className="rc-btn rc-btn-sm">
              Data &amp; Consents
            </Link>
            <Link href="/settings/reports" className="rc-btn rc-btn-sm">
              My Reports ({reports.length})
            </Link>
          </div>
        </div>

        {/* Appearance & Reading */}
        <section className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <h2 className="rc-h3">Appearance &amp; legibility</h2>
          <div className="rc-between">
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Theme</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
                Dark uses low-glare near-black surfaces for night study.
              </div>
            </div>
            <div className="rc-row" style={{ gap: 6 }}>
              {(['system', 'light', 'dark'] as ThemeMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={profile.theme === t}
                  onClick={() => void updateProfile({ theme: t })}
                >
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="rc-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Text size</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
                Respects browser zoom and WCAG 2.2 AA reflow.
              </div>
            </div>
            <div className="rc-row" style={{ gap: 6 }}>
              {(
                [
                  ['sm', 'S'],
                  ['md', 'M'],
                  ['lg', 'L'],
                ] as Array<[TextScale, string]>
              ).map(([scale, label]) => (
                <button
                  key={scale}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={profile.textScale === scale}
                  onClick={() => void updateProfile({ textScale: scale })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* My Reports (F9 loop closure) */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <h2 className="rc-h3">My content reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
              No reports submitted yet. Flag any question or note using Report ⚑.
            </p>
          ) : (
            <div className="rc-stack" style={{ gap: 8 }}>
              {reports.map((r) => (
                <div key={r.id} className="rc-card-muted rc-stack" style={{ gap: 6 }}>
                  <div className="rc-between">
                    <div className="rc-row" style={{ gap: 8 }}>
                      <span className="rc-mono" style={{ fontWeight: 600, fontSize: '0.84rem' }}>
                        {r.itemId}
                      </span>
                      <span
                        className={
                          r.status === 'fixed'
                            ? 'rc-chip rc-chip-success'
                            : r.status === 'under_review'
                            ? 'rc-chip rc-chip-warning'
                            : 'rc-chip'
                        }
                      >
                        {r.status.replace('_', ' ')}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
                      {formatShortDate(r.createdAt)}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.86rem' }}>{r.text}</p>
                  {r.resolutionNote && (
                    <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--accent-text)' }}>
                      Reviewer note: {r.resolutionNote}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Data Export & Demo Reset */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <h2 className="rc-h3">Your data</h2>
          <div className="rc-row" style={{ gap: 10 }}>
            <a href="/api/recall/export?format=json" className="rc-btn rc-btn-sm">
              <Download size={15} /> Export JSON
            </a>
            <a href="/api/recall/export?format=csv" className="rc-btn rc-btn-sm">
              <Download size={15} /> Export CSV
            </a>
            <button
              type="button"
              className="rc-btn rc-btn-sm"
              onClick={() => void resetDemoData('seeded')}
            >
              <RefreshCw size={15} /> Restore pilot demo
            </button>
            <button
              type="button"
              className="rc-btn rc-btn-sm"
              onClick={() => void resetDemoData('fresh')}
            >
              Start fresh onboarding
            </button>
          </div>

          <div style={{ paddingTop: 12, borderTop: '1px solid var(--border)' }}>
            {!deleteOpen ? (
              <button
                type="button"
                className="rc-btn rc-btn-ghost rc-btn-sm"
                style={{ color: 'var(--danger)', paddingLeft: 0 }}
                onClick={() => setDeleteOpen(true)}
              >
                <Trash2 size={15} /> Delete account &amp; personal data
              </button>
            ) : (
              <div className="rc-card-muted rc-stack" style={{ gap: 10, borderColor: 'var(--danger)' }}>
                <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
                  Deleting removes your profile, attempts, external misses, and private notes after a 7-day grace window (cancelable). Anonymous item-level statistics are kept. Type <strong>DELETE</strong> to confirm.
                </p>
                <div className="rc-row">
                  <input
                    className="rc-input"
                    style={{ maxWidth: 200 }}
                    value={deleteText}
                    onChange={(e) => setDeleteText(e.target.value)}
                    placeholder="Type DELETE"
                  />
                  <button
                    type="button"
                    className="rc-btn rc-btn-danger rc-btn-sm"
                    disabled={deleteText !== 'DELETE'}
                    onClick={async () => {
                      await resetDemoData('fresh');
                      setDeleteOpen(false);
                      setDeleteText('');
                      notify('Account deletion scheduled (7-day grace period).');
                    }}
                  >
                    Confirm delete
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
