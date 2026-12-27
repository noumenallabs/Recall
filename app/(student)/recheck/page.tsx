import type { Metadata } from "next";
import {
  errorCode,
  progress,
  requireStudent,
  startDiagnostic,
} from "../../../lib/traps";
import { QuizFlow } from "../../../components/student/QuizFlow";
import { EmptyFocusScreen } from "../../../components/student/EmptyFocusScreen";
import { formatOpensAt } from "../../../components/student/format";

export const metadata: Metadata = { title: "Day-30 recheck" };

export const dynamic = "force-dynamic";

export default async function RecheckPage() {
  await requireStudent();
  let set;
  try {
    set = await startDiagnostic("recheck");
  } catch (e) {
    if (errorCode(e) !== "55000") throw e;
    const p = await progress();
    if (!p) throw new Error("Failed to load recheck progress.");
    const body = p.recheck?.finishedAt
      ? "You’ve done your recheck. Your progress page compares it with your baseline."
      : p.recheckOpensAt
        ? `It opens at ${formatOpensAt(p.recheckOpensAt)}, 30 days after you finished your baseline.`
        : "Take the baseline check first. After 30 days, retake the matching active questions.";
    return (
      <EmptyFocusScreen
        label="Day-30 recheck"
        title="The recheck isn’t open."
        body={body}
        actionHref="/progress"
        actionLabel="See your progress"
      />
    );
  }
  if (!set) throw new Error("Failed to load day-30 recheck.");
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <QuizFlow
        mode="recheck"
        items={set.items}
        answeredBefore={set.answeredBefore}
      />
    </main>
  );
}
