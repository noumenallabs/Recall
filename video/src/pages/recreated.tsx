// Recall's server pages, rebuilt with the same markup and components, fed sample data in place of
// the database. Each copies the JSX of the page named above it; keep them in step when those change.
import Link from "next/link";
import {
  EmptyState,
  LinkButton,
  SubjectMark,
  Tag,
  Timeline,
  type TimelineStep,
} from "../../../components/ui";
import { formatDay } from "../../../components/student/format";
import { SettingsForm } from "../../../components/student/SettingsForm";
import { SetBuilder } from "../../../components/student/SetBuilder";
import { BankFilterList } from "../../../components/student/BankFilterList";
import { SubjectPracticeShell } from "../../../components/student/SubjectPracticeShell";
import { ChartTip } from "../../../components/student/charts/ChartTip";
import {
  CoverageBar,
  CoverageLegend,
} from "../../../components/student/charts/CoverageBar";
import { byTitle } from "../../../lib/bank-links";
import type {
  BankConcept,
  BankSubject,
  ConceptClearance,
  QuestionIssueRow,
} from "../../../lib/traps";
import { SOURCE_COUNTS } from "../data/backend";

// app/(student)/traps/[concept]/page.tsx
const REASON_LABEL: Record<string, string> = {
  didnt_know: "Didn’t know",
  mixed_up: "Mixed it up",
  misread: "Misread",
  trap: "Fell for a trap",
};
const MODE_LABEL: Record<string, string> = {
  daily: "Today’s paper",
  practice: "Practice",
  retest: "Retest",
  hunt: "Hunt (doesn’t count to clear)",
  diagnostic: "Baseline",
  recheck: "Recheck",
};

export function ClearancePage({ data }: { data: ConceptClearance }) {
  const cleared = Boolean(data.clearedAt);
  const doneCount = cleared ? 2 : Math.min(1, data.sureCorrect.length);
  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-small">
          <Link href="/traps">Back to My tests</Link>
        </p>
        <header className="student-section">
          <p className="ui-small student-muted">{data.subject}</p>
          <h1 className="student-h1">{data.title}</h1>
          <div className="student-actions-row">
            <Tag className={cleared ? "student-tag--ready" : undefined}>
              {cleared
                ? `Cleared ${formatDay(data.clearedAt!.slice(0, 10))}`
                : `${doneCount} of 2 to clear`}
            </Tag>
          </div>
        </header>
        <section
          className="ui-card student-section"
          aria-label="Clearance rule"
        >
          <h2 className="ui-heading">How this clears</h2>
          <p className="ui-num">
            <strong>{doneCount} of 2</strong> Sure-and-right answers, on
            different questions, 7 days apart.
          </p>
          {!cleared && data.nextEligibleOn ? (
            <p className="ui-small student-muted">
              Next clearing answer counts from{" "}
              <time dateTime={data.nextEligibleOn}>
                {formatDay(data.nextEligibleOn)}
              </time>
              .
            </p>
          ) : null}
          {!cleared ? (
            <LinkButton
              href={`/bank/practice?concept=${encodeURIComponent(data.conceptId)}&filter=all`}
              size="lg"
              className="student-cta"
            >
              Retry now
            </LinkButton>
          ) : null}
        </section>
        {Object.keys(data.missReasons).length > 0 ? (
          <section className="student-section" aria-label="Why you missed it">
            <h2 className="ui-heading">Why you missed it</h2>
            <div className="student-chips">
              {Object.entries(data.missReasons).map(([key, count]) => (
                <Tag key={key}>
                  {REASON_LABEL[key] ?? key}: {count}
                </Tag>
              ))}
            </div>
          </section>
        ) : null}
        <section className="student-section" aria-label="Attempt history">
          <h2 className="ui-heading">Recent attempts</h2>
          <ul className="student-list">
            {data.attempts.map((a, idx) => (
              <li key={`${a.itemId}-${idx}`} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">
                    {a.correct ? "Right" : "Wrong"}
                    {a.confidence ? ` · ${a.confidence}` : ""}
                  </span>
                  <span className="ui-small student-muted">
                    {formatDay(a.answeredAt.slice(0, 10))} ·{" "}
                    {MODE_LABEL[a.mode] ?? a.mode}
                    {a.missReason
                      ? ` · ${REASON_LABEL[a.missReason] ?? a.missReason}`
                      : ""}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}

// app/(student)/settings/reports/page.tsx
const KIND_LABEL: Record<string, string> = {
  answer_key: "Answer key",
  wording: "Question wording",
  media: "Missing or unclear image",
  explanation: "Source or explanation",
};

function buildSteps(issue: QuestionIssueRow): TimelineStep[] {
  const receivedTime = formatDay(issue.createdAt.slice(0, 10));
  const resolvedTime = issue.resolvedAt
    ? formatDay(issue.resolvedAt.slice(0, 10))
    : null;
  const reviewerText = issue.reviewerRole ?? "A subject reviewer";
  if (issue.status === "received") {
    return [
      {
        id: "received",
        label: "Received",
        timestamp: receivedTime,
        state: "done",
      },
      {
        id: "in_review",
        label: "With a reviewer",
        detail: "Waiting in the review queue.",
        state: "current",
      },
      { id: "outcome", label: "Fixed or no change", state: "pending" },
    ];
  }
  if (issue.status === "in_review") {
    return [
      {
        id: "received",
        label: "Received",
        timestamp: receivedTime,
        state: "done",
      },
      {
        id: "in_review",
        label: "With a reviewer",
        detail: `${reviewerText} is checking this version.`,
        state: "current",
      },
      { id: "outcome", label: "Fixed or no change", state: "pending" },
    ];
  }
  const finalLabel = issue.status === "fixed" ? "Fixed" : "No change";
  return [
    {
      id: "received",
      label: "Received",
      timestamp: receivedTime,
      state: "done",
    },
    {
      id: "in_review",
      label: "Checked by reviewer",
      detail: reviewerText,
      state: "done",
    },
    {
      id: "outcome",
      label: finalLabel,
      timestamp: resolvedTime,
      detail:
        issue.resolutionNote ??
        (issue.status === "fixed"
          ? "Updated version released."
          : "Reviewed and kept as written."),
      state: "done",
    },
  ];
}

export function ReportsPage({ issues }: { issues: QuestionIssueRow[] }) {
  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-small">
          <Link href="/settings">Back to Settings</Link>
        </p>
        <header className="student-section">
          <h1 className="student-h1">Your question reports</h1>
          <p className="ui-small student-muted">
            Your earlier answer stays as recorded. When a question is fixed, the
            corrected version comes back in your queue.
          </p>
        </header>
        <div className="student-section">
          {issues.map((issue) => (
            <article key={issue.id} className="ui-card student-section">
              <div className="student-card-head">
                <div className="student-card-tags">
                  <Tag>{KIND_LABEL[issue.kind] ?? issue.kind}</Tag>
                  {issue.subject ? <Tag>{issue.subject}</Tag> : null}
                </div>
                <span className="ui-small student-muted">
                  {formatDay(issue.createdAt.slice(0, 10))}
                </span>
              </div>
              {issue.conceptTitle ? (
                <p className="student-row__title">{issue.conceptTitle}</p>
              ) : null}
              <p className="ui-small student-muted">{issue.stemPreview}</p>
              <Timeline steps={buildSteps(issue)} label="Report status" />
              {issue.status === "fixed" ? (
                <div>
                  <LinkButton href="/practice" variant="secondary" size="md">
                    Practise updated queue
                  </LinkButton>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    </main>
  );
}

// app/(student)/settings/page.tsx (the sign-out form is left out)
export function SettingsPage({ resolved }: { resolved: number }) {
  return (
    <main className="student-main rd-settings-page">
      <h1 className="rd-h1">Settings</h1>
      <p className="rd-meta rd-settings-sub">Changes save as you make them.</p>
      <SettingsForm
        initial={{ exam: "neetpg", showMarks: false, reminder: "07:30" }}
        resolvedReportsCount={resolved}
        showOnboarding
        guest={false}
      />
    </main>
  );
}

// app/(student)/bank/page.tsx
const n = (x: number) => x.toLocaleString("en-IN");

export function BankPage({ subjects }: { subjects: BankSubject[] }) {
  const total = subjects.reduce((s, x) => s + x.total, 0);
  const answered = subjects.reduce((s, x) => s + x.answered, 0);
  const correct = subjects.reduce((s, x) => s + x.correct, 0);
  const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  return (
    <main className="student-main rd-bank-page">
      <div className="rd-bank-head">
        <h1 className="rd-h1">Questions</h1>
        <div className="student-actions-row">
          <Link href="/mock" className="rd-link">
            Timed mock
          </Link>
          <Link href="/progress" className="rd-link rd-num rd-bank-head__stat">
            {n(answered)} answered{answered > 0 ? ` · ${pct}% right` : ""}
          </Link>
        </div>
      </div>
      <SetBuilder
        subjects={subjects}
        initialCounts={SOURCE_COUNTS}
        initialSetSize={20}
      />
      <BankFilterList subjects={subjects} total={total} initialFilter="all" />
    </main>
  );
}

// app/(student)/bank/[subject]/page.tsx
export function BankSubjectPage({
  subject,
  found,
}: {
  subject: string;
  found: BankConcept[];
}) {
  const concepts = byTitle(found);
  const total = concepts.reduce((s, c) => s + c.total, 0);
  const answered = concepts.reduce((s, c) => s + c.answered, 0);
  const correct = concepts.reduce((s, c) => s + c.correct, 0);
  const wrong = concepts.reduce((s, c) => s + c.wrong, 0);
  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-caption">
          <Link href="/bank">All questions</Link>
        </p>
        <div className="subject-head">
          <SubjectMark subject={subject} size={56} />
          <h1 className="student-h1">{subject}</h1>
        </div>
        <p className="student-muted">
          {n(total)} {total === 1 ? "question" : "questions"} in{" "}
          {n(concepts.length)} {concepts.length === 1 ? "concept" : "concepts"}.{" "}
          {answered === 0
            ? "None answered yet."
            : `${n(answered)} answered${wrong > 0 ? `, ${n(wrong)} to fix` : ""}.`}
        </p>
        <ChartTip>
          <CoverageBar
            right={correct}
            wrong={wrong}
            total={total}
            label={subject}
          />
        </ChartTip>
        <CoverageLegend />
        <SubjectPracticeShell
          subject={subject}
          concepts={concepts}
          poolCounts={SOURCE_COUNTS}
          initialSetSize={20}
        />
      </div>
    </main>
  );
}

export { EmptyState };
