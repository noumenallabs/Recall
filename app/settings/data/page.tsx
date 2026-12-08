'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, ShieldCheck, Trash2 } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { useRecall } from '../../../components/recall/RecallProvider';
import { formatShortDate, SkeletonCard } from '../../../components/recall/UiPrimitives';

export default function SettingsDataPage() {
  const { data, loading, updateProfile, resetDemoData, notify } = useRecall();
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteRequested, setDeleteRequested] = useState(false);

  if (loading || !data) {
    return (
      <AppShell activeNav="settings">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const { profile } = data;

  return (
    <AppShell activeNav="settings">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div>
          <Link href="/settings" className="rc-btn rc-btn-ghost rc-btn-sm" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={15} /> Back to Settings
          </Link>
          <h1 className="rc-h1" style={{ marginTop: 6 }}>
            Data, exports &amp; consents
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: '0.88rem', color: 'var(--text-2)' }}>
            Export your complete history anytime or manage DPDP consent toggles and account deletion.
          </p>
        </div>

        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <h2 className="rc-h3">Export your data</h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
            Download your profile, FSRS schedules, attempts, and external misses in portable formats.
          </p>
          <div className="rc-row" style={{ gap: 10 }}>
            <a href="/api/recall/export?format=json" className="rc-btn rc-btn-primary rc-btn-sm">
              <Download size={15} /> Export JSON
            </a>
            <a href="/api/recall/export?format=csv" className="rc-btn rc-btn-sm">
              <Download size={15} /> Export Mistakes CSV
            </a>
          </div>
        </section>

        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <div className="rc-row" style={{ gap: 8 }}>
            <ShieldCheck size={18} />
            <h2 className="rc-h3" style={{ margin: 0 }}>
              Consent ledger
            </h2>
          </div>
          <div className="rc-between">
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Core learning data</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                Required to store attempts and FSRS schedules
              </div>
            </div>
            <span className="rc-chip rc-chip-success">Active</span>
          </div>
          <div className="rc-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Pilot research consent</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                Within-student SYSTEM vs CONTROL Day-30 evaluation
              </div>
            </div>
            <span className="rc-chip rc-chip-success">
              {profile.consents.pilotResearch ? 'Active' : 'Off'}
            </span>
          </div>
          <div className="rc-between" style={{ paddingTop: 10, borderTop: '1px solid var(--border)' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>AI processing</div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
                Off by default; never shares private notes
              </div>
            </div>
            <button
              type="button"
              className="rc-btn rc-btn-sm"
              onClick={() =>
                void updateProfile({
                  consents: {
                    ...profile.consents,
                    aiProcessing: !profile.consents.aiProcessing,
                    updatedAt: new Date().toISOString(),
                  },
                })
              }
            >
              {profile.consents.aiProcessing ? 'Turn off' : 'Turn on'}
            </button>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-3)' }}>
            Last updated: {formatShortDate(profile.consents.updatedAt)}
          </div>
        </section>

        <section className="rc-card-lg rc-stack" style={{ gap: 12, borderColor: 'var(--danger)' }}>
          <div className="rc-row" style={{ gap: 8, color: 'var(--danger)' }}>
            <Trash2 size={18} />
            <h2 className="rc-h3" style={{ margin: 0 }}>
              Delete account &amp; personal data
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
            Deletes your profile, attempts, external misses, private notes, and FSRS state after a 7-day grace period. Anonymous aggregate item statistics remain intact.
          </p>
          {deleteRequested ? (
            <div className="rc-card-muted rc-between">
              <span style={{ fontSize: '0.86rem' }}>
                Deletion scheduled (7-day grace window).
              </span>
              <button
                type="button"
                className="rc-btn rc-btn-sm"
                onClick={() => {
                  setDeleteRequested(false);
                  setDeleteConfirm('');
                }}
              >
                Cancel deletion
              </button>
            </div>
          ) : (
            <div className="rc-row" style={{ gap: 10 }}>
              <input
                className="rc-input"
                style={{ maxWidth: 200 }}
                placeholder="Type DELETE"
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
              />
              <button
                type="button"
                className="rc-btn rc-btn-danger rc-btn-sm"
                disabled={deleteConfirm !== 'DELETE'}
                onClick={async () => {
                  await resetDemoData('fresh');
                  setDeleteRequested(true);
                  notify('Account deletion scheduled (7-day grace window).');
                }}
              >
                Schedule deletion
              </button>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
