'use client';

import {useState, type ReactNode} from 'react';
import {Card} from '../ui/Card';
import {EmptyState} from '../ui/EmptyState';
import {LinkButton} from '../ui/Button';
import {Tag} from '../ui/Chip';
import {SegmentedTabs} from '../ui/SegmentedTabs';
import {Timeline, type TimelineStep} from '../ui/Timeline';
import {formatDay} from './format';
import {BUG_REPORT_CATEGORY_LABEL} from '../../lib/support';
import type {BugReportRow, QuestionIssueRow} from '../../lib/traps';

export type ReportsTab = 'questions' | 'app';

export function ReportsTabs({
  questionCount,
  appCount,
  initialTab = 'questions',
  questionsPanel,
  appPanel,
}: {
  questionCount: number;
  appCount: number;
  initialTab?: ReportsTab;
  questionsPanel: ReactNode;
  appPanel: ReactNode;
}) {
  const [tab, setTab] = useState<ReportsTab>(initialTab);

  return (
    <div className="student-section">
      <SegmentedTabs
        mode="tablist"
        label="Report type"
        value={tab}
        onChange={setTab}
        items={[
          {
            id: 'questions',
            label: 'Question reports',
            count: questionCount,
            tabId: 'reports-tab-questions',
            controls: 'reports-panel-questions',
          },
          {
            id: 'app',
            label: 'App reports',
            count: appCount,
            tabId: 'reports-tab-app',
            controls: 'reports-panel-app',
          },
        ]}
      />

      {tab === 'questions' ? (
        <div
          id="reports-panel-questions"
          role="tabpanel"
          aria-labelledby="reports-tab-questions"
          className="student-section"
        >
          {questionsPanel}
        </div>
      ) : (
        <div
          id="reports-panel-app"
          role="tabpanel"
          aria-labelledby="reports-tab-app"
          className="student-section"
        >
          {appPanel}
        </div>
      )}
    </div>
  );
}

const QUESTION_KIND_LABEL: Record<string, string> = {
  answer_key: 'Answer key',
  wording: 'Question wording',
  media: 'Missing or unclear image',
  explanation: 'Source or explanation',
};

function buildQuestionSteps(issue: QuestionIssueRow): TimelineStep[] {
  const receivedTime = formatDay(issue.createdAt.slice(0, 10));
  const resolvedTime = issue.resolvedAt ? formatDay(issue.resolvedAt.slice(0, 10)) : null;
  const reviewerText = issue.reviewerRole ?? 'A subject reviewer';

  if (issue.status === 'received') {
    return [
      {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
      {id: 'in_review', label: 'With a reviewer', detail: 'Waiting in the review queue.', state: 'current'},
      {id: 'outcome', label: 'Fixed or no change', state: 'pending'},
    ];
  }
  if (issue.status === 'in_review') {
    return [
      {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
      {id: 'in_review', label: 'With a reviewer', detail: `${reviewerText} is checking this version.`, state: 'current'},
      {id: 'outcome', label: 'Fixed or no change', state: 'pending'},
    ];
  }
  const finalLabel = issue.status === 'fixed' ? 'Fixed' : 'No change';
  return [
    {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
    {id: 'in_review', label: 'Checked by reviewer', detail: reviewerText, state: 'done'},
    {
      id: 'outcome',
      label: finalLabel,
      timestamp: resolvedTime,
      detail: issue.resolutionNote ?? (issue.status === 'fixed' ? 'Updated version released.' : 'Reviewed and kept as written.'),
      state: 'done',
    },
  ];
}

function buildBugReportSteps(report: BugReportRow): TimelineStep[] {
  const receivedTime = formatDay(report.createdAt.slice(0, 10));
  const resolvedTime = report.resolvedAt ? formatDay(report.resolvedAt.slice(0, 10)) : null;

  if (report.status === 'received') {
    return [
      {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
      {id: 'in_review', label: 'With support', detail: 'Queued for the Recall team.', state: 'current'},
      {id: 'outcome', label: 'Fixed or closed', state: 'pending'},
    ];
  }
  if (report.status === 'in_review') {
    return [
      {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
      {id: 'in_review', label: 'With support', detail: 'The Recall team is investigating.', state: 'current'},
      {id: 'outcome', label: 'Fixed or closed', state: 'pending'},
    ];
  }
  const finalLabel = report.status === 'fixed' ? 'Fixed' : 'Closed';
  return [
    {id: 'received', label: 'Received', timestamp: receivedTime, state: 'done'},
    {id: 'in_review', label: 'Reviewed by support', state: 'done'},
    {
      id: 'outcome',
      label: finalLabel,
      timestamp: resolvedTime,
      detail: report.resolutionNote ?? (report.status === 'fixed' ? 'Fix shipped in Recall.' : 'Reviewed and closed.'),
      state: 'done',
    },
  ];
}

function formatBugContext(context: BugReportRow['context']): string | null {
  if (!context) return null;
  const parts: string[] = [];
  if (context.route) parts.push(context.route);
  if (context.examMode) parts.push(context.examMode === 'inicet' ? 'INI-CET' : 'NEET-PG');
  if (context.appVersion) parts.push(`v${context.appVersion}`);
  if (typeof context.online === 'boolean') parts.push(context.online ? 'Online' : 'Offline');
  return parts.length > 0 ? parts.join(' · ') : null;
}

export function ReportsView({
  questionIssues,
  bugReports,
  initialTab = 'questions',
}: {
  questionIssues: QuestionIssueRow[];
  bugReports: BugReportRow[];
  initialTab?: ReportsTab;
}) {
  const [tab, setTab] = useState<ReportsTab>(initialTab);

  return (
    <div className="student-section">
      <SegmentedTabs
        mode="tablist"
        label="Report type"
        value={tab}
        onChange={setTab}
        items={[
          {
            id: 'questions',
            label: 'Question reports',
            count: questionIssues.length,
            tabId: 'reports-tab-questions',
            controls: 'reports-panel-questions',
          },
          {
            id: 'app',
            label: 'App reports',
            count: bugReports.length,
            tabId: 'reports-tab-app',
            controls: 'reports-panel-app',
          },
        ]}
      />

      {tab === 'questions' ? (
        <div
          id="reports-panel-questions"
          role="tabpanel"
          aria-labelledby="reports-tab-questions"
          className="student-section"
        >
          {questionIssues.length === 0 ? (
            <EmptyState
              title="No question reports yet."
              body="If an answer key, wording, or source looks wrong after you check an answer, tap Report and you can follow it here."
              action={<LinkButton href="/practice" variant="secondary">Back to practice</LinkButton>}
            />
          ) : (
            questionIssues.map((issue) => (
              <Card as="article" key={issue.id} className="student-section">
                <div className="student-card-head">
                  <div className="student-card-tags">
                    <Tag>{QUESTION_KIND_LABEL[issue.kind] ?? issue.kind}</Tag>
                    {issue.subject ? <Tag>{issue.subject}</Tag> : null}
                  </div>
                  <span className="ui-small student-muted">{formatDay(issue.createdAt.slice(0, 10))}</span>
                </div>
                {issue.conceptTitle ? <p className="student-row__title">{issue.conceptTitle}</p> : null}
                <p className="ui-small student-muted">{issue.stemPreview}</p>
                {issue.note ? (
                  <p className="ui-small">Your note: {issue.note}</p>
                ) : null}
                <Timeline steps={buildQuestionSteps(issue)} label="Report status" />
                {issue.status === 'fixed' ? (
                  <div>
                    <LinkButton href={`/practice?item=${issue.itemId}`} variant="secondary" size="md">
                      Practise updated question
                    </LinkButton>
                  </div>
                ) : null}
              </Card>
            ))
          )}
        </div>
      ) : (
        <div
          id="reports-panel-app"
          role="tabpanel"
          aria-labelledby="reports-tab-app"
          className="student-section"
        >
          {bugReports.length === 0 ? (
            <EmptyState
              title="No app reports yet."
              body="If something doesn’t sync, sign in, or display properly, send a report from Help and Support and follow it here."
              action={<LinkButton href="/support" variant="secondary">Open Help and Support</LinkButton>}
            />
          ) : (
            bugReports.map((report) => {
              const ctxSummary = formatBugContext(report.context);
              return (
                <Card as="article" key={report.id} className="student-section">
                  <div className="student-card-head">
                    <div className="student-card-tags">
                      <Tag>{BUG_REPORT_CATEGORY_LABEL[report.category] ?? report.category}</Tag>
                    </div>
                    <span className="ui-small student-muted">{formatDay(report.createdAt.slice(0, 10))}</span>
                  </div>
                  <p className="ui-small">{report.description}</p>
                  {ctxSummary ? (
                    <p className="rd-set-meta">{ctxSummary}</p>
                  ) : null}
                  <Timeline steps={buildBugReportSteps(report)} label="App report status" />
                </Card>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
