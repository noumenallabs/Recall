import {randomBytes} from 'node:crypto';
import type {Metadata} from 'next';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {
  bankPoolSourceCounts,
  bankSourceCounts,
  bankSubjects,
  getSetSize,
  listReleasedContrasts,
  requireStudent,
} from '../../../lib/traps';
import {parseBankTab} from '../../../lib/bank-tabs';
import type {BankChipFilter} from '../../../components/student/BankFilterList';
import {BankHub} from '../../../components/student/BankHub';

export const metadata: Metadata = {title: 'Questions'};

export const dynamic = 'force-dynamic';

const n = (x: number) => x.toLocaleString('en-IN');

function parseFilter(raw: string | string[] | undefined): BankChipFilter {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === 'fix' || val === 'started' || val === 'new') return val;
  return 'all';
}

/** Questions: every released question, by subject, plus saved bookmarks and look-alike contrast cards. */
export default async function BankPage({
  searchParams,
}: {
  searchParams?: Promise<{f?: string | string[]; subject?: string | string[]; tab?: string | string[]}>;
}) {
  await requireStudent();
  const params = searchParams ? await searchParams : {};
  const rawSubject = Array.isArray(params.subject) ? params.subject[0] : params.subject;
  const requestedSubject = typeof rawSubject === 'string' ? rawSubject.trim() : '';
  if (requestedSubject) redirect(`/bank/${encodeURIComponent(requestedSubject)}`);

  const [subjects, poolCounts, savedSize, contrasts] = await Promise.all([
    bankSubjects(),
    bankPoolSourceCounts(null, null, 'any').then((c) => c ?? bankSourceCounts(null)),
    getSetSize(),
    listReleasedContrasts(),
  ]);
  if (!subjects) redirect('/');
  const total = subjects.reduce((s, x) => s + x.total, 0);
  const answered = subjects.reduce((s, x) => s + x.answered, 0);
  const correct = subjects.reduce((s, x) => s + x.correct, 0);
  const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const initialFilter = parseFilter(params?.f);
  const initialTab = parseBankTab(params?.tab);
  const savedSeed = randomBytes(16).toString('hex');

  return (
    <main className="student-main rd-bank-page">
      <div className="rd-bank-head">
        <h1 className="rd-h1">Questions</h1>
        <div className="student-actions-row">
          <Link href="/mock" className="rd-link">Timed mock</Link>
          <Link href="/settings/paused" className="rd-link">Paused cards</Link>
          {subjects.length > 0 ? (
            <Link href="/progress" className="rd-link rd-num rd-bank-head__stat">
              {n(answered)} answered{answered > 0 ? ` · ${pct}% right` : ''}
            </Link>
          ) : null}
        </div>
      </div>

      <BankHub
        subjects={subjects}
        total={total}
        poolCounts={poolCounts}
        savedSize={savedSize}
        contrasts={contrasts ?? []}
        initialFilter={initialFilter}
        initialTab={initialTab}
        savedSeed={savedSeed}
      />
    </main>
  );
}
