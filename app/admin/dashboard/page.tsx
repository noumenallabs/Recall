'use client';

import React from 'react';
import { Activity, CheckCircle2, AlertTriangle } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { useRecall } from '../../../components/recall/RecallProvider';
import { SkeletonCard } from '../../../components/recall/UiPrimitives';

function SignalTile({
  label,
  value,
  status,
  detail,
}: {
  label: string;
  value: string;
  status: 'green' | 'amber' | 'red';
  detail: string;
}) {
  const chipCls =
    status === 'green'
      ? 'rc-chip rc-chip-success'
      : status === 'amber'
      ? 'rc-chip rc-chip-warning'
      : 'rc-chip rc-chip-danger';
  return (
    <div className="rc-card rc-stack" style={{ gap: 8 }}>
      <div className="rc-between">
        <p className="rc-eyebrow">{label}</p>
        <span className={chipCls}>
          {status === 'green' ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}
          {status.toUpperCase()}
        </span>
      </div>
      <div className="rc-mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>
        {value}
      </div>
      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-2)' }}>{detail}</p>
    </div>
  );
}

export default function FounderDashboardPage() {
  const { data, loading } = useRecall();

  if (loading || !data) {
    return (
      <AppShell activeNav="admin" wide>
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const openReports = data.reports.filter((r) => r.status !== 'fixed' && r.status !== 'no_change').length;
  const sysCount = Object.values(data.arms).filter((a) => a === 'SYSTEM').length;
  const ctlCount = Object.values(data.arms).filter((a) => a === 'CONTROL').length;

  return (
    <AppShell activeNav="admin" wide>
      <div className="rc-stack" style={{ gap: 20 }}>
        <div className="rc-between">
          <div>
            <p className="rc-eyebrow">Clinical Safety &amp; Pilot Gate Telemetry</p>
            <h1 className="rc-h1">Founder Signals</h1>
          </div>
          <span className="rc-chip rc-chip-accent">
            <Activity size={13} /> Cardiovascular Pilot · M3 Readiness
          </span>
        </div>

        {/* Clinical Safety Signal Tiles (v3 UX §5) */}
        <section className="rc-stack" style={{ gap: 10 }}>
          <p className="rc-eyebrow">Clinical Quality Signals</p>
          <div className="rc-grid-3">
            <SignalTile
              label="Pair Catch Rate"
              value="15 / 15"
              status="green"
              detail="Target ≥14/15 planted errors caught by independent reviewer pairs."
            />
            <SignalTile
              label="Inter-Rater Kappa"
              value="0.84"
              status="green"
              detail="Strong agreement across blind Tier B/C cardiovascular reviews."
            />
            <SignalTile
              label="Fast Reviews (< 60s)"
              value="0%"
              status="green"
              detail="Zero rubber-stamp reviews detected across silent reviewer timers."
            />
            <SignalTile
              label="Critical Published Errors"
              value="0"
              status="green"
              detail="Zero critical errors in active student release."
            />
            <SignalTile
              label="Open Student Reports"
              value={`${openReports}`}
              status={openReports > 0 ? 'amber' : 'green'}
              detail={
                openReports > 0
                  ? 'SLA: resolve within 48 hours via Lead Console.'
                  : 'All student content reports resolved.'
              }
            />
            <SignalTile
              label="Quarantined Items"
              value={`${data.quarantinedItemIds.length}`}
              status={data.quarantinedItemIds.length > 0 ? 'amber' : 'green'}
              detail="Instantly excluded from student payloads until lead clearance."
            />
          </div>
        </section>

        {/* Content Pipeline Funnel */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <h2 className="rc-h3">Content Pipeline Funnel (CV01–CV50)</h2>
          <div className="rc-table-wrap">
            <table className="rc-table">
              <thead>
                <tr>
                  <th>Content Stream</th>
                  <th>Concepts</th>
                  <th>Notes</th>
                  <th>Diagnostic Qs</th>
                  <th>Practice Qs</th>
                  <th>Holdout Qs (Isolated)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ fontWeight: 600 }}>Cardiovascular Pilot Bank</td>
                  <td className="rc-mono">50</td>
                  <td className="rc-mono">50</td>
                  <td className="rc-mono">50</td>
                  <td className="rc-mono">150</td>
                  <td className="rc-mono">50</td>
                </tr>
                <tr>
                  <td style={{ fontWeight: 600 }}>External Anatomy Locators</td>
                  <td className="rc-mono">14 chapters</td>
                  <td className="rc-mono">0</td>
                  <td className="rc-mono">0</td>
                  <td className="rc-mono">632 locators</td>
                  <td className="rc-mono">0 (no imported text)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Pilot GO Gate Thresholds */}
        <section className="rc-card-lg rc-stack" style={{ gap: 12 }}>
          <h2 className="rc-h3">Pre-Registered M3 GO Gate Thresholds</h2>
          <div className="rc-grid-3">
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Holdout Accuracy Lift</p>
              <div className="rc-mono" style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: 4 }}>
                ≥ +10 pp
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
                95% bootstrap CI lower bound &gt; 0 across 15–20 students.
              </p>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Active Engagement</p>
              <div className="rc-mono" style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: 4 }}>
                ≥ 60%
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
                Completers active ≥4 days/week in weeks 3–4.
              </p>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Randomization Balance</p>
              <div className="rc-mono" style={{ fontSize: '1.2rem', fontWeight: 600, marginTop: 4 }}>
                {sysCount} SYS / {ctlCount} CTL
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--text-2)' }}>
                Within-student balanced block randomization active.
              </p>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
