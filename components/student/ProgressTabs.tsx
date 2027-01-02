'use client';

import {useState, type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import {ChevronDown} from 'lucide-react';
import type {ActivityDay, ReadinessBand, SubjectReadinessRow, RecentMockRow} from '../../lib/traps';
import {Tabs, type TabItem} from '../ui/Tabs';
import {LazyPanelBoundary} from './LazyPanelBoundary';
import {LazySubjectDrilldownDrawer, useExpandedSubject} from './SubjectDrilldown';

const loadActivityCalendar = () => import('./ActivityCalendar').then((mod) => mod.ActivityCalendar);
const CalendarTabLoading = () => (
  <div className="ms2-section" role="status" aria-label="Loading activity calendar">
    <p className="ms2-meta">Loading calendar…</p>
  </div>
);
const InitialLazyActivityCalendar = dynamic(loadActivityCalendar, {
  ssr: false,
  loading: CalendarTabLoading,
});

const loadTrendsPanel = () => import('./ProgressTrendsPanel').then((mod) => mod.ProgressTrendsPanel);
const TrendsTabLoading = () => (
  <div className="ms2-section" role="status" aria-label="Loading trends">
    <p className="ms2-meta">Loading trends…</p>
  </div>
);
const InitialLazyTrendsPanel = dynamic(loadTrendsPanel, {
  ssr: false,
  loading: TrendsTabLoading,
});

const BAND_LABEL: Record<ReadinessBand, string> = {
  ready: 'Strong',
  close: 'Fair',
  weak: 'Weak',
  insufficient: 'Not enough answers yet',
};

export function ProgressTabs({
  subjectsSlot,
  pacingSlot,
  readiness,
  activityDays,
  recentMocks = null,
  today,
}: {
  subjectsSlot: ReactNode;
  pacingSlot?: ReactNode;
  readiness: ReadonlyArray<SubjectReadinessRow> | null;
  activityDays: ReadonlyArray<ActivityDay> | null;
  recentMocks?: ReadonlyArray<RecentMockRow> | null;
  today: string;
}) {
  const {expanded, toggle, panelIdFor} = useExpandedSubject();
  const [LazyActivityCalendar, setLazyActivityCalendar] = useState(() => InitialLazyActivityCalendar);
  const [LazyTrendsPanel, setLazyTrendsPanel] = useState(() => InitialLazyTrendsPanel);
  const items: ReadonlyArray<TabItem<'subjects' | 'pacing' | 'calendar' | 'trends'>> = [
    {
      id: 'subjects',
      label: 'Subjects',
      content: (
        <div className="student-section">
          {readiness && readiness.length > 0 ? (
            <div className="student-section">
              <div className="ms2-section__head">
                <h2 id="readiness-h" className="ms2-h2">Projected recall</h2>
                <span className="ms2-meta">weakest first · min 10 studied</span>
              </div>
              <ul className="student-list" aria-labelledby="readiness-h">
                {readiness.map((row) => {
                  const isOpen = expanded === row.subject;
                  const panelId = panelIdFor(row.subject);
                  return (
                    <li key={row.subject} className="ms2-recall-item" data-expanded={isOpen ? 'true' : undefined}>
                      <button
                        type="button"
                        className="student-row ms2-recall-trigger"
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => toggle(row.subject)}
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
                          <ChevronDown
                            size={18}
                            className="ms2-drill-chev"
                            data-open={isOpen ? 'true' : undefined}
                            aria-hidden="true"
                            focusable="false"
                          />
                        </div>
                      </button>
                      {isOpen ? <LazySubjectDrilldownDrawer subject={row.subject} panelId={panelId} /> : null}
                    </li>
                  );
                })}
              </ul>
              <p className="ui-small student-muted">
                Strong ≥ 80%, Fair 60–79%, Weak &lt; 60%. An estimate of what you’ll still remember at your exam sitting, from your own answers here. Not a measure of exam readiness.
              </p>
            </div>
          ) : null}
          {subjectsSlot}
        </div>
      ),
    },
    {
      id: 'pacing',
      label: 'Pacing',
      content: pacingSlot ?? (
        <section className="ms2-section" aria-labelledby="pace-h">
          <div className="ms2-section__head">
            <h2 id="pace-h" className="ms2-h2">Pace by subject</h2>
            <span className="ms2-meta">slowest first · mocks and practice</span>
          </div>
          <p className="ms2-meta">Finish a practice set or timed mock to see your pace by subject.</p>
        </section>
      ),
    },
    {
      id: 'calendar',
      label: 'Calendar',
      content: (
        <LazyPanelBoundary
          key="calendar"
          label="Activity calendar"
          onRetry={() =>
            setLazyActivityCalendar(() =>
              dynamic(loadActivityCalendar, {ssr: false, loading: CalendarTabLoading}),
            )
          }
        >
          <LazyActivityCalendar days={activityDays ?? []} today={today} />
        </LazyPanelBoundary>
      ),
    },
    {
      id: 'trends',
      label: 'Trends',
      content: (
        <LazyPanelBoundary
          key="trends"
          label="Trends"
          onRetry={() =>
            setLazyTrendsPanel(() =>
              dynamic(loadTrendsPanel, {ssr: false, loading: TrendsTabLoading}),
            )
          }
        >
          <LazyTrendsPanel
            activityDays={activityDays ?? []}
            recentMocks={recentMocks ?? []}
            today={today}
          />
        </LazyPanelBoundary>
      ),
    },
  ];

  return (
    <section className="ms2-section" aria-label="Subjects, pacing, calendar, and trends">
      <Tabs
        items={items}
        defaultValue="subjects"
        label="Mark sheet views"
        className="ms2-section"
      />
    </section>
  );
}
