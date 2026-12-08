'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Shield,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../components/recall/UiPrimitives';

type Tab = 'releases' | 'quarantine' | 'adjudication' | 'planted' | 'reviewers';

export default function LeadConsolePage() {
  const {
    data,
    loading,
    toggleQuarantine,
    activateRelease,
    rollbackRelease,
  } = useRecall();

  const [tab, setTab] = useState<Tab>('releases');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [quarantineInput, setQuarantineInput] = useState('');

  if (loading || !data) {
    return (
      <AppShell activeNav="lead" wide>
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav="lead" wide>
      <div className="rc-stack" style={{ gap: 18 }}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">Medical Lead Authority · DB Gate Enforced</p>
            <h1 className="rc-h1">Lead Console</h1>
          </div>
          <span className="rc-chip rc-chip-accent">
            <Shield size={13} /> Dr. K. Subramanian (MD Cardiology)
          </span>
        </div>

        {/* Navigation Tabs */}
        <div className="rc-row" style={{ gap: 6 }}>
          {(
            [
              ['releases', 'Releases & Rollback'],
              ['quarantine', `Quarantine (${data.quarantinedItemIds.length})`],
              ['adjudication', `Adjudication (${data.reviews.length})`],
              ['planted', `Planted Errors (${data.plantedItemIds.length})`],
              ['reviewers', 'Reviewers'],
            ] as Array<[Tab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="rc-toggle-chip"
              data-selected={tab === id}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* RELEASES */}
        {tab === 'releases' && (
          <div className="rc-stack" style={{ gap: 14 }}>
            <div className="rc-card-lg rc-stack" style={{ gap: 12 }}>
              <h2 className="rc-h3">Publish new release candidate</h2>
              <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
                Manifest binds exact immutable version hashes, verified reviewer approvals, and excludes quarantined, retired, planted, and holdout rows from normal student delivery.
              </p>
              <div className="rc-row">
                <input
                  className="rc-input"
                  style={{ flex: 1 }}
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  placeholder="Release notes (e.g. Resolved CV08-Q2 resting-rate qualifier)..."
                />
                <button
                  type="button"
                  className="rc-btn rc-btn-primary"
                  onClick={async () => {
                    await activateRelease(
                      releaseNotes.trim() || 'Routine cardiovascular pilot release.'
                    );
                    setReleaseNotes('');
                  }}
                >
                  <CheckCircle2 size={16} /> Approve &amp; Activate
                </button>
              </div>
            </div>

            <div className="rc-table-wrap">
              <table className="rc-table">
                <thead>
                  <tr>
                    <th>Version</th>
                    <th>Status</th>
                    <th>Items</th>
                    <th>Approved by</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {data.releases.map((r) => (
                    <tr key={r.id}>
                      <td className="rc-mono" style={{ fontWeight: 600 }}>{r.version}</td>
                      <td>
                        <span
                          className={
                            r.status === 'active' ? 'rc-chip rc-chip-success' : 'rc-chip'
                          }
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="rc-mono">
                        {r.noteCount}N · {r.questionCount}Q
                      </td>
                      <td>{r.approvedBy}</td>
                      <td>{formatShortDate(r.createdAt)}</td>
                      <td>
                        {r.status !== 'active' && (
                          <button
                            type="button"
                            className="rc-btn rc-btn-sm"
                            onClick={() => void rollbackRelease(r.id)}
                          >
                            <RotateCcw size={13} /> Rollback
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* QUARANTINE */}
        {tab === 'quarantine' && (
          <div className="rc-stack" style={{ gap: 14 }}>
            <div className="rc-card rc-row">
              <input
                className="rc-input"
                style={{ flex: 1 }}
                value={quarantineInput}
                onChange={(e) => setQuarantineInput(e.target.value)}
                placeholder="Item ID to quarantine immediately (e.g. CV17-Q4)"
              />
              <button
                type="button"
                className="rc-btn rc-btn-danger"
                disabled={!quarantineInput.trim()}
                onClick={async () => {
                  await toggleQuarantine(quarantineInput.trim().toUpperCase(), true);
                  setQuarantineInput('');
                }}
              >
                <ShieldAlert size={15} /> Quarantine item
              </button>
            </div>

            <div className="rc-stack" style={{ gap: 8 }}>
              <p className="rc-eyebrow">Active quarantine ({data.quarantinedItemIds.length})</p>
              {data.quarantinedItemIds.length === 0 ? (
                <div className="rc-card-muted">No items currently quarantined.</div>
              ) : (
                data.quarantinedItemIds.map((id) => (
                  <div key={id} className="rc-card rc-between">
                    <div className="rc-row" style={{ gap: 8 }}>
                      <span className="rc-chip rc-chip-danger">Quarantined</span>
                      <span className="rc-mono" style={{ fontWeight: 600 }}>{id}</span>
                      <span style={{ fontSize: '0.84rem', color: 'var(--text-2)' }}>
                        Excluded from all student payloads immediately.
                      </span>
                    </div>
                    <button
                      type="button"
                      className="rc-btn rc-btn-sm"
                      onClick={() => void toggleQuarantine(id, false)}
                    >
                      Clear quarantine
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ADJUDICATION */}
        {tab === 'adjudication' && (
          <div className="rc-table-wrap">
            <table className="rc-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Reviewer</th>
                  <th>Decision</th>
                  <th>Time</th>
                  <th>Comment</th>
                </tr>
              </thead>
              <tbody>
                {data.reviews.map((rev) => (
                  <tr key={rev.id}>
                    <td className="rc-mono" style={{ fontWeight: 600 }}>{rev.itemId}</td>
                    <td>{rev.reviewerName}</td>
                    <td>
                      <span
                        className={
                          rev.decision === 'approve'
                            ? 'rc-chip rc-chip-success'
                            : rev.decision === 'reject'
                            ? 'rc-chip rc-chip-danger'
                            : 'rc-chip rc-chip-warning'
                        }
                      >
                        {rev.decision}
                      </span>
                    </td>
                    <td className="rc-mono">{Math.round(rev.secondsSpent / 60)}m {rev.secondsSpent % 60}s</td>
                    <td style={{ color: 'var(--text-2)' }}>{rev.comment ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* PLANTED ERRORS */}
        {tab === 'planted' && (
          <div className="rc-card-lg rc-stack" style={{ gap: 12 }}>
            <h2 className="rc-h3">Blind Planted-Error Verification</h2>
            <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-2)' }}>
              Planted items are isolated by database triggers so they can never enter a student release. Target catch rate: ≥14/15 per reviewer pair before R1 sign-off.
            </p>
            <div className="rc-row" style={{ gap: 8 }}>
              {data.plantedItemIds.map((id) => (
                <span key={id} className="rc-chip rc-chip-warning rc-mono">
                  Planted · {id}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* REVIEWERS */}
        {tab === 'reviewers' && (
          <div className="rc-table-wrap">
            <table className="rc-table">
              <thead>
                <tr>
                  <th>Reviewer</th>
                  <th>Specialty</th>
                  <th>Credential</th>
                  <th>Median Time</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600 }}>Dr. A. Menon</td>
                  <td>MD Physiology</td>
                  <td className="rc-mono">KMC-VERIFIED</td>
                  <td className="rc-mono">4m 42s</td>
                  <td><span className="rc-chip rc-chip-success">Verified</span></td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Dr. R. Kulkarni</td>
                  <td>MD Internal Medicine</td>
                  <td className="rc-mono">MMC-VERIFIED</td>
                  <td className="rc-mono">5m 18s</td>
                  <td><span className="rc-chip rc-chip-success">Verified</span></td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>Dr. S. Iyer</td>
                  <td>DM Cardiology</td>
                  <td className="rc-mono">TNMC-VERIFIED</td>
                  <td className="rc-mono">4m 15s</td>
                  <td><span className="rc-chip rc-chip-success">Verified</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
