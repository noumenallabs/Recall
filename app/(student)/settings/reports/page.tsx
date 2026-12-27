import type { Metadata } from "next";
import {
  myQuestionIssues,
  requireStudent,
  type QuestionIssueRow,
} from "../../../../lib/traps";
import { AppBar } from "../../../../components/ui/AppBar";
import { Card } from "../../../../components/ui/Card";
import { EmptyState } from "../../../../components/ui/EmptyState";
import { LinkButton } from "../../../../components/ui/Button";
import { Tag } from "../../../../components/ui/Chip";
import {
  Timeline,
  type TimelineStep,
} from "../../../../components/ui/Timeline";
import { formatDay } from "../../../../components/student/format";

export const metadata: Metadata = { title: "Your question reports" };
export const dynamic = "force-dynamic";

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

export default async function ReportsPage() {
  await requireStudent();
  const issues = (await myQuestionIssues()) ?? [];

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="student-main rd-settings-page"
    >
      <div className="student-stack">
        <AppBar
          as="p"
          title=""
          backHref="/settings"
          backLabel="Settings"
          className="rd-settings-subbar"
        />
        <header className="student-section">
          <h1 className="rd-h1">Your question reports</h1>
          <p className="ui-small student-muted">
            Your earlier answer stays as recorded. When a question is fixed, the
            corrected version comes back in your queue.
          </p>
        </header>

        {issues.length === 0 ? (
          <EmptyState
            title="No reports yet."
            body="If an answer key, wording, or source looks wrong after you check an answer, tap Report and you can follow it here."
            action={
              <LinkButton href="/practice" variant="secondary">
                Back to practice
              </LinkButton>
            }
          />
        ) : (
          <div className="student-section">
            {issues.map((issue) => (
              <Card as="article" key={issue.id} className="student-section">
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
                {issue.note ? (
                  <p className="ui-small">Your note: {issue.note}</p>
                ) : null}
                <Timeline steps={buildSteps(issue)} label="Report status" />
                {issue.status === "fixed" ? (
                  <div>
                    <LinkButton
                      href={`/practice?item=${issue.itemId}`}
                      variant="secondary"
                      size="md"
                    >
                      Practise updated question
                    </LinkButton>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
