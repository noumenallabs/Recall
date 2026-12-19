'use client';

import {useState, type ReactNode} from 'react';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import type {ActivityDay, ReadinessBand, SubjectReadinessRow} from '../../lib/traps';
import {subjectPracticeHref} from '../../lib/bank-links';
import {ActivityCalendar} from './ActivityCalendar';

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
      <div className="student-tabs" role="tablist" aria-label="Mark sheet views">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'subjects'}
          aria-current={tab === 'subjects' ? 'page' : undefined}
          className="student-tab"
          onClick={() => setTab('subjects')}
        >
          Subjects
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'calendar'}
          aria-current={tab === 'calendar' ? 'page' : undefined}
          className="student-tab"
          onClick={() => setTab('calendar')}
        >
          Calendar
        </button>
      </div>

      {tab === 'subjects' ? (
        <div className="student-section">
          {readiness && readiness.length > 0 ? (
            <div className="student-section">
              <div className="ms2-section__head">
                <h2 id="readiness-h" className="ms2-h2">Exam-day readiness</h2>
                <span className="ms2-meta">weakest first · min 10 studied</span>
              </div>
              <ul className="student-list" aria-labelledby="readiness-h">
                {readiness.map((row) => {
                  const href = subjectPracticeHref(row.subject, {
                    hasDue: row.dueNow > 0,
                    hasWrong: row.band === 'weak' || row.band === 'close',
                    includeUnseen: row.band === 'insufficient',
                  });
                  return (
                    <li key={row.subject}>
                      <Link
                        href={href}
                        className="student-row student-row--link"
                        aria-label={`Practise ${row.subject} (${BAND_LABEL[row.band]}${row.dueNow > 0 ? `, ${row.dueNow} due` : ''})`}
                      >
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
                          <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
                        </div>
                      </Link>
                    </li>
                  );
                })}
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
