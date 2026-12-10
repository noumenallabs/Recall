import {bankSet, requireStudent} from '../../../../lib/traps';
import type {BankFilter} from '../../../../lib/traps';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {redirect} from 'next/navigation';

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Mix of everything'};

/** A set of 20 from all questions. "Next 20" reloads this page for a fresh set. */
export default async function BankPracticePage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  const q = await searchParams;
  const subject = one(q.subject);
  const concept = one(q.concept);
  const filter = (FILTERS as string[]).includes(one(q.filter) ?? '') ? (q.filter as BankFilter) : 'unseen';
  if (!subject && !concept) redirect('/bank');
  const items = await bankSet(subject, concept, filter);
  if (!items) redirect('/');
  const back = subject ? `/bank/${encodeURIComponent(subject)}` : items[0]?.subject ? `/bank/${encodeURIComponent(items[0].subject)}` : '/bank';
  const where = subject ?? items[0]?.title ?? 'All questions';
  return (
    <main className="student-main">
      <QuizFlow
        mode="bank"
        items={items}
        title={`${where} · ${TITLE[filter]}`}
        nextHref={`/bank/practice?${new URLSearchParams(Object.entries({subject, concept, filter}).filter(([, v]) => v) as [string, string][])}`}
        backHref={back}
      />
    </main>
  );
}
