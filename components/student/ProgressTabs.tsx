'use client';

import {useState, type ReactNode} from 'react';
import type {ActivityDay, ReadinessBand, SubjectReadinessRow} from '../../lib/traps';
import {SegmentedTabs} from '../ui';
import {ActivityCalendar} from './ActivityCalendar';

const PROGRESS_TABS = [
  {id: 'subjects', label: 'Subjects'},
  {id: 'calendar', label: 'Calendar'},
] as const;

const BAND_LABEL: Record<ReadinessBand, string> = {
  ready: 'Ready',
  close: 'Close',
  weak: 'Weak',
  insufficient: 'Not enough answers yet',
};

export function ProgressTabs({
  subjectsSlot,
  readiness,
  activityDays,
  today,
}: {
  subjectsSlot: ReactNode;
  readiness: ReadonlyArray<SubjectReadinessRow> | null;
  activityDays: ReadonlyArray<ActivityDay> | null;
  today: string;
}) {
  const [tab, setTab] = useState<'subjects' | 'calendar'>('subjects');

  return (
    <section className="ms2-section" aria-label="Subjects and calendar">
      <SegmentedTabs
        mode="tablist"
        label="Mark sheet views"
        value={tab}
        onChange={setTab}
        items={PROGRESS_TABS}
      />

      {tab === 'subjects' ? (
        <div className="student-section">
          {readiness && readiness.length > 0 ? (
            <div className="student-section">
              <div className="ms2-section__head">
                <h2 id="readiness-h" className="ms2-h2">Exam-day readiness</h2>
                <span className="ms2-meta">weakest first · min 10 studied</span>
              </div>
              <ul className="student-list" aria-labelledby="readiness-h">
                {readiness.map((row) => (
                  <li key={row.subject} className="student-row">
                    <div className="student-row__main">
                      <span className="student-row__title">{row.subject}</span>
                      <span className="ui-small student-muted ui-num">
                        {row.studied} of {row.total} studied
                        {row.dueNow > 0 ? ` · ${row.dueNow} due` : ''}
                      </span>
                    </div>
                    <div className="student-actions-row">
                      {row.projectedRecall !== null ? (
                        <span className="ui-small ui-num">{Math.round(row.projectedRecall * 100)}%</span>
                      ) : null}
                      <span className="mp-band" data-band={row.band}>
                        {BAND_LABEL[row.band]}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="ui-small student-muted">
                Ready ≥ 80%, Close 60–79%, Weak &lt; 60%, projected to your exam sitting from spaced-repetition stability.
              </p>
            </div>
          ) : null}
          {subjectsSlot}
        </div>
      ) : (
        <ActivityCalendar days={activityDays ?? []} today={today} />
      )}
    </section>
  );
}
