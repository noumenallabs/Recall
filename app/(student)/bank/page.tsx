import type {Metadata} from 'next';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {bankPoolSourceCounts, bankSourceCounts, bankSubjects, getSetSize, requireStudent} from '../../../lib/traps';
import {EmptyState, LinkButton} from '../../../components/ui';
import {BankFilterList} from '../../../components/student/BankFilterList';
import type {BankChipFilter} from '../../../components/student/BankFilterList';
import {SetBuilder} from '../../../components/student/SetBuilder';

export const metadata: Metadata = {title: 'Questions'};

export const dynamic = 'force-dynamic';

const n = (x: number) => x.toLocaleString('en-IN');

function parseFilter(raw: string | string[] | undefined): BankChipFilter {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'fix' || val === 'started' || val === 'new') return val;
  return 'all';
}

/** Questions: every released question, by subject. No cap, no cool-down. */
export default async function BankPage({
  searchParams,
}: {
  searchParams?: Promise<{f?: string | string[]; subject?: string | string[]}>;
}) {
  await requireStudent();
  const [subjects, poolCounts, savedSize, params] = await Promise.all([
    bankSubjects(),
    bankPoolSourceCounts(null, null, 'any').then((c) => c ?? bankSourceCounts(null)),
    getSetSize(),
    searchParams ? searchParams : Promise.resolve({} as {f?: string | string[]; subject?: string | string[]}),
  ]);
  if (!subjects) redirect('/');

  const rawSubject = Array.isArray(params?.subject) ? params.subject[0] : params?.subject;
  if (typeof rawSubject === 'string' && rawSubject.trim().length > 0) {
    const wanted = rawSubject.trim().toLowerCase();
    const matched = subjects.find((s) => s.subject.toLowerCase() === wanted);
    if (matched) {
      redirect(`/bank/${encodeURIComponent(matched.subject)}`);
    }
  }
  const total = subjects.reduce((s, x) => s + x.total, 0);
  const answered = subjects.reduce((s, x) => s + x.answered, 0);
  const correct = subjects.reduce((s, x) => s + x.correct, 0);
  const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const initialFilter = parseFilter(params?.f);

  return (
    <main className="student-main rd-bank-page">
      <div className="rd-bank-head">
        <h1 className="rd-h1">Questions</h1>
        <div className="student-actions-row">
          <Link href="/mock" className="rd-link">Timed mock</Link>
          {subjects.length > 0 ? (
            <Link href="/progress" className="rd-link rd-num rd-bank-head__stat">
              {n(answered)} answered{answered > 0 ? ` · ${pct}% right` : ''}
            </Link>
          ) : null}
        </div>
      </div>

      {subjects.length === 0 ? (
        <div className="student-stack" style={{marginTop: 18}}>
          <EmptyState
            title="No questions yet."
            body="Questions appear here once they pass review."
            action={<LinkButton href="/" variant="secondary">Back to home</LinkButton>}
          />
        </div>
      ) : (
        <div className="rd-bank-grid">
          <div className="rd-bank-builder">
            <SetBuilder subjects={subjects} initialCounts={poolCounts} initialSetSize={savedSize} />
          </div>
          <BankFilterList subjects={subjects} total={total} initialFilter={initialFilter} />
        </div>
      )}
    </main>
  );
}
