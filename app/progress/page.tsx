'use client';

import React from 'react';
import { AppShell } from '../../components/recall/AppShell';
import { useRecall } from '../../components/recall/RecallProvider';
import { SkeletonCard, StatTile } from '../../components/recall/UiPrimitives';

export default function ProgressPage() {
  const { data, loading } = useRecall();

  if (loading || !data) {
    return (
      <AppShell activeNav="progress">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  const { progress } = data;
  const maxBar = Math.max(
    data.profile.dailyMinutes,
    ...progress.dailyTimeSeries.map((d) => d.doneMinutes),
    10
  );

  return (
    <AppShell activeNav="progress">
      <div className="rc-stack" style={{ gap: 18 }}>
        <div>
          <p className="rc-eyebrow">Honest metrics · every figure shows its denominator</p>
          <h1 className="rc-h1">Progress</h1>
        </div>

        {/* Top Honest Stat Tiles (F8) */}
        <div className="rc-grid-2">
          <StatTile
            label="Concepts fixed"
            value={`${progress.conceptsFixed}`}
            denominator={`of ${progress.totalMissedConcepts} missed`}
            helper="Stable = 2 consecutive correct-and-sure recalls ≥7 days apart."
          />

          <StatTile
            label="Delayed recall (14 days)"
            value={
              progress.delayedRecallAccuracy !== null
                ? `${progress.delayedRecallAccuracy}%`
                : undefined
            }
            denominator={
              progress.delayedRecallAccuracy !== null
                ? `(n = ${progress.delayedRecallN})`
                : undefined
            }
            insufficientText={
              progress.delayedRecallAccuracy === null
                ? `Not enough data yet (${progress.delayedRecallN} of 20 delayed recalls recorded).`
                : undefined
            }
          />

          <StatTile
            label="Repeat misses"
            value={`${progress.repeatMissesThisWeek}`}
            denominator={`this week vs ${progress.repeatMissesLastWeek} last week`}
            helper="Lower week-over-week repeat misses indicates durable transfer."
          />

          <StatTile
            label="Total attempts logged"
            value={`${progress.calibration.totalN}`}
            denominator={`+ ${data.externalMisses.length} external misses`}
            helper="No predicted rank or readiness percentage is shown."
          />
        </div>

        {/* Confidence Calibration 3-bar chart (F8) */}
        <section className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <div className="rc-between">
            <div>
              <p className="rc-eyebrow">Confidence calibration</p>
              <h2 className="rc-h2" style={{ marginTop: 2 }}>
                Are you accurate when you feel sure?
              </h2>
            </div>
            <span className="rc-mono" style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
              n = {progress.calibration.totalN}
            </span>
          </div>

          {!progress.calibration.ready ? (
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '0.9rem' }}>
              Not enough data yet (needs 30 rated attempts; currently {progress.calibration.totalN}).
            </p>
          ) : (
            <div className="rc-stack" style={{ gap: 12 }}>
              {(
                [
                  { label: 'When sure', data: progress.calibration.sure, color: 'var(--accent)' },
                  { label: 'When unsure', data: progress.calibration.unsure, color: 'var(--warning)' },
                  { label: 'When guessing', data: progress.calibration.guess, color: 'var(--text-3)' },
                ] as const
              ).map((row) => (
                <div key={row.label} className="rc-stack" style={{ gap: 4 }}>
                  <div className="rc-between" style={{ fontSize: '0.88rem' }}>
                    <span style={{ fontWeight: 600 }}>{row.label}</span>
                    <span className="rc-mono" style={{ color: 'var(--text-2)' }}>
                      {row.data.accuracy}% correct (n = {row.data.n})
                    </span>
                  </div>
                  <div
                    style={{
                      height: 10,
                      width: '100%',
                      background: 'var(--surface-2)',
                      borderRadius: 999,
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${row.data.accuracy}%`,
                        background: row.color,
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 14-day Time vs Plan Chart (F8) */}
        <section className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <div className="rc-between">
            <div>
              <p className="rc-eyebrow">14-day study rhythm</p>
              <h2 className="rc-h2" style={{ marginTop: 2 }}>
                Time done vs {data.profile.dailyMinutes} min daily plan
              </h2>
            </div>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-3)' }}>
              No streak penalties
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(14, 1fr)',
              gap: 6,
              alignItems: 'end',
              height: 132,
              paddingTop: 12,
              position: 'relative',
            }}
          >
            {progress.dailyTimeSeries.map((day) => {
              const hPct = Math.min(100, Math.round((day.doneMinutes / maxBar) * 100));
              const metPlan = day.doneMinutes >= day.plannedMinutes;
              return (
                <div
                  key={day.date}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    height: '100%',
                    justifyContent: 'flex-end',
                  }}
                  title={`${day.label}: ${day.doneMinutes} min (plan ${day.plannedMinutes} min)`}
                >
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 26,
                      height: `${Math.max(4, hPct)}%`,
                      borderRadius: 4,
                      background:
                        day.doneMinutes === 0
                          ? 'var(--surface-2)'
                          : metPlan
                          ? 'var(--accent)'
                          : 'var(--border-strong)',
                    }}
                  />
                  <span
                    className="rc-mono"
                    style={{ fontSize: '0.66rem', color: 'var(--text-3)' }}
                  >
                    {day.label.split(' ')[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
