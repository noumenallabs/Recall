import type { Metadata } from "next";
import { myQuestionIssues, requireStudent } from "../../../../lib/traps";
import { ReportsView } from "../../../../components/student/ReportsView";

export const metadata: Metadata = { title: "Your question reports" };
export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  await requireStudent();
  const issues = (await myQuestionIssues()) ?? [];

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="student-main rd-settings-page"
    >
      <ReportsView issues={issues} />
    </main>
  );
}
