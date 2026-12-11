'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { RegisterRow } from '../../lib/traps';
import {
  projectSubjectMemory,
  type MemoryStatus,
  type SubjectMemoryProjection,
} from '../../lib/fsrs';

type HorizonMode = 'today' | 'exam';

export interface MemoryMapProps {
  rows: RegisterRow[];
  daysUntilExam?: number;
}

const STATUS_META: Record<
  MemoryStatus,
  { label: string; color: string; symbol: string }
> = {
  strong: { label: 'Strong', color: 'var(--ok, #15803d)', symbol: '●' },
  watch: { label: 'Watch', color: 'var(--accent, #2563eb)', symbol: '▲' },
  risk: { label: 'At risk', color: 'var(--pen, #dc2626)', symbol: '◆' },
  unstarted: { label: 'Unstarted', color: 'var(--muted, #64748b)', symbol: '○' },
};

export function MemoryMap({ rows, daysUntilExam = 30 }: MemoryMapProps) {
  const safeDays = Math.max(0, Math.round(daysUntilExam));
  const [horizon, setHorizon] = useState<HorizonMode>('exam');
  const [expandedSubject, setExpandedSubject] = useState<string | null>(null);

  const projections = useMemo<SubjectMemoryProjection[]>(
    () => projectSubjectMemory(rows, safeDays),
    [rows, safeDays],
  );

  const summary = useMemo(() => {
    const active = projections.filter((p) => p.status !== 'unstarted');
    const getPct = (item: SubjectMemoryProjection) =>
      horizon === 'today' ? item.recallTodayPct : item.recallExamDayPct;
    const getStatus = (item: SubjectMemoryProjection) =>
      horizon === 'today' ? item.statusToday : item.status;

    const avgRecall =
      active.length > 0
        ? Math.round(
            active.reduce((acc, item) => acc + getPct(item), 0) / active.length,
          )
        : 0;

    let strong = 0;
    let watch = 0;
    let risk = 0;
    for (const item of projections) {
      const st = getStatus(item);
      if (st === 'strong') strong += 1;
      else if (st === 'watch') watch += 1;
      else if (st === 'risk') risk += 1;
    }

    return { avgRecall, strong, watch, risk, startedCount: active.length };
  }, [projections, horizon]);

  const toggleSubject = (subject: string) => {
    setExpandedSubject((prev) => (prev === subject ? null : subject));
  };

  if (projections.length === 0) {
    return (
      <section className="home-paper student-stack" aria-label="Subject Memory Map">
        <h2 className="home-h2">Memory map</h2>
        <p className="home-muted">
          No subject data available yet. Practise questions in the bank to populate your memory map.
        </p>
      </section>
    );
  }

  return (
    <section
      className="home-paper student-stack"
      aria-label="Subject Memory Map"
    >
      <div className="home-row" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="home-h2">
            Memory map ({projections.length} subjects)
          </h2>
          <p className="home-muted" style={{ marginTop: 4 }}>
            Predicted recall across {summary.startedCount} active subjects:{' '}
            <strong>{summary.avgRecall}%</strong> ({summary.strong} strong,{' '}
            {summary.watch} watch, {summary.risk} at risk)
          </p>
        </div>

        <div className="platform-chips" role="group" aria-label="Projection horizon">
          <button
            type="button"
            className="platform-chip"
            aria-pressed={horizon === 'today'}
            data-selected={horizon === 'today' ? 'true' : 'false'}
            onClick={() => setHorizon('today')}
          >
            Today
          </button>
          <button
            type="button"
            className="platform-chip"
            aria-pressed={horizon === 'exam'}
            data-selected={horizon === 'exam' ? 'true' : 'false'}
            onClick={() => setHorizon('exam')}
          >
            Exam day (+{safeDays}d)
          </button>
        </div>
      </div>

      <div
        aria-label="Status legend"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '14px',
          fontSize: '0.8rem',
          color: 'var(--muted, #64748b)',
        }}
      >
        <span>
          <span style={{ color: STATUS_META.strong.color }} aria-hidden="true">
            {STATUS_META.strong.symbol}
          </span>{' '}
          Strong (≥75%)
        </span>
        <span>
          <span style={{ color: STATUS_META.watch.color }} aria-hidden="true">
            {STATUS_META.watch.symbol}
          </span>{' '}
          Watch (45–74%)
        </span>
        <span>
          <span style={{ color: STATUS_META.risk.color }} aria-hidden="true">
            {STATUS_META.risk.symbol}
          </span>{' '}
          At risk (&lt;45%)
        </span>
        <span>
          <span style={{ color: STATUS_META.unstarted.color }} aria-hidden="true">
            {STATUS_META.unstarted.symbol}
          </span>{' '}
          Unstarted
        </span>
      </div>

      <ul
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: '10px',
        }}
      >
        {projections.map((item) => {
          const pct =
            horizon === 'today' ? item.recallTodayPct : item.recallExamDayPct;
          const status =
            horizon === 'today' ? item.statusToday : item.status;
          const meta = STATUS_META[status];
          const isExpanded = expandedSubject === item.subject;
          const panelId = `memory-map-panel-${item.subject
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')}`;
          const delta = item.recallExamDayPct - item.recallTodayPct;

          return (
            <li
              key={item.subject}
              style={{
                border: '1px solid var(--border, #e2e8f0)',
                borderRadius: '10px',
                overflow: 'hidden',
                background: 'var(--surface, #ffffff)',
              }}
            >
              <button
                type="button"
                aria-expanded={isExpanded}
                aria-controls={panelId}
                onClick={() => toggleSubject(item.subject)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: '12px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: '8px',
                    width: '100%',
                  }}
                >
                  <span
                    style={{
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: 'var(--ink, #0f172a)',
                    }}
                  >
                    {item.subject}
                  </span>
                  <span
                    className="ui-num"
                    style={{
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      color: meta.color,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span aria-hidden="true">{meta.symbol}</span>{' '}
                    {status === 'unstarted' ? meta.label : `${pct}%`}
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label={`${item.subject} predicted recall`}
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  style={{
                    width: '100%',
                    height: '8px',
                    borderRadius: '999px',
                    background: 'var(--border, #e2e8f0)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pct}%`,
                      height: '100%',
                      borderRadius: '999px',
                      background: meta.color,
                      transition: 'width 180ms ease-out',
                    }}
                  />
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.75rem',
                    color: 'var(--muted, #64748b)',
                  }}
                >
                  <span>{meta.label}</span>
                  <span>
                    {horizon === 'exam' && status !== 'unstarted' && delta < 0
                      ? `${delta}% by exam day`
                      : `${item.total} items`}
                  </span>
                </div>
              </button>

              {isExpanded ? (
                <div
                  id={panelId}
                  style={{
                    padding: '10px 12px 12px',
                    borderTop: '1px solid var(--border, #e2e8f0)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    fontSize: '0.8125rem',
                  }}
                >
                  <dl
                    style={{
                      margin: 0,
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: '6px 12px',
                    }}
                  >
                    <div>
                      <dt className="home-muted" style={{ fontSize: '0.75rem' }}>
                        Solid
                      </dt>
                      <dd className="ui-num" style={{ margin: 0, fontWeight: 600 }}>
                        {item.solid}
                      </dd>
                    </div>
                    <div>
                      <dt className="home-muted" style={{ fontSize: '0.75rem' }}>
                        Holding
                      </dt>
                      <dd className="ui-num" style={{ margin: 0, fontWeight: 600 }}>
                        {item.holding}
                      </dd>
                    </div>
                    <div>
                      <dt className="home-muted" style={{ fontSize: '0.75rem' }}>
                        Due within 7 days
                      </dt>
                      <dd className="ui-num" style={{ margin: 0, fontWeight: 600 }}>
                        {item.dueWithin7Days}
                      </dd>
                    </div>
                    <div>
                      <dt className="home-muted" style={{ fontSize: '0.75rem' }}>
                        Unseen
                      </dt>
                      <dd className="ui-num" style={{ margin: 0, fontWeight: 600 }}>
                        {item.unseen}
                      </dd>
                    </div>
                  </dl>

                  <Link
                    href={`/bank?subject=${encodeURIComponent(item.subject)}`}
                    className="ui-btn ui-btn--secondary"
                    style={{ textAlign: 'center', fontSize: '0.8rem', padding: '6px 10px' }}
                  >
                    Practise {item.subject}
                  </Link>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default MemoryMap;
