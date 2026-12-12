import Link from 'next/link';
import {redirect} from 'next/navigation';
import {activity, bankSubjects, requireStudent} from '../../../lib/traps';
import {EmptyState, LinkButton} from '../../../components/ui';
import {ActivityChart} from '../../../components/student/charts/ActivityChart';
import {ChartTip} from '../../../components/student/charts/ChartTip';
import {CoverageBar, CoverageLegend} from '../../../components/student/charts/CoverageBar';

export const dynamic = 'force-dynamic';

const n = (x: number) => x.toLocaleString('en-IN');

/** All questions: every released question, by subject. No cap, no cool-down. */
export default async function BankPage() {
  await requireStudent();
  const [subjects, days] = await Promise.all([bankSubjects(), activity(14)]);
  if (!subjects) redirect('/');
  const total = subjects.reduce((s, x) => s + x.total, 0);
  const answered = subjects.reduce((s, x) => s + x.answered, 0);
  return (
    <main className="student-main">
      <div className="student-stack">
        <h1 className="student-h1">All questions</h1>
        <div><LinkButton href="/bank/medmcqa" variant="secondary">Browse MedMCQA</LinkButton></div>
        {subjects.length === 0 ? (
          <EmptyState
            title="No questions yet."
            body="Questions appear here once they pass review."
            action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
          />
        ) : (
          <>
            <p className="student-muted">
              {n(total)} questions across {subjects.length} {subjects.length === 1 ? 'subject' : 'subjects'}. You have answered {n(answered)}. Practise as many as you like, by
              subject or by concept.
            </p>
            {days ? <ActivityChart days={days} /> : null}
            <h2 className="student-h2">Subjects</h2>
            <CoverageLegend />
            <ChartTip>
            <ul className="student-list">
              {subjects.map((s) => (
                <li key={s.subject}>
                  <Link className="student-row" href={`/bank/${encodeURIComponent(s.subject)}`}>
                    <div className="student-row__main">
                      <p className="student-row__title">{s.subject}</p>
                      <p className="ui-caption student-muted">
                        {n(s.answered)} of {n(s.total)} answered
                        {s.wrong > 0 ? ` · ${n(s.wrong)} to fix` : ''} · {n(s.concepts)} {s.concepts === 1 ? 'concept' : 'concepts'}
                      </p>
                      <CoverageBar right={s.correct} wrong={s.wrong} total={s.total} label={s.subject} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            </ChartTip>
          </>
        )}
      </div>
    </main>
  );
}
