import type {Metadata} from 'next';
import {myBugReports, myQuestionIssues, requireStudent} from '../../../../lib/traps';
import {ReportsView} from '../../../../components/student/ReportsView';

export const metadata: Metadata = {title: 'Your reports'};
export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function ReportsPage({searchParams}: {searchParams: Search}) {
  await requireStudent();
  const [issuesRes, bugReportsRes, params] = await Promise.all([
    myQuestionIssues(),
    myBugReports(),
    searchParams,
  ]);
  const issues = issuesRes ?? [];
  const bugReports = bugReportsRes ?? [];
  const initialTab = params.tab === 'app' ? 'app' : 'questions';

  return (
    <main id="main-content" tabIndex={-1} className="student-main rd-settings-page">
      <ReportsView issues={issues} bugReports={bugReports} initialTab={initialTab} />
    </main>
  );
}
