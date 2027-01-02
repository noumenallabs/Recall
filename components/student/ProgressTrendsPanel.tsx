'use client';

import type {ActivityDay, RecentMockRow} from '../../lib/traps';
import {AccuracyTrend} from './charts/AccuracyTrend';
import {MockScoreTrend} from './charts/MockScoreTrend';

export function ProgressTrendsPanel({
  activityDays,
  recentMocks,
  today,
}: {
  activityDays: ReadonlyArray<ActivityDay>;
  recentMocks: ReadonlyArray<RecentMockRow>;
  today: string;
}) {
  return (
    <div className="ms2-trends">
      <AccuracyTrend days={activityDays} today={today} />
      <MockScoreTrend mocks={recentMocks} />
    </div>
  );
}
