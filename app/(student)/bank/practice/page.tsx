import type {Metadata} from 'next';
import {bankConcepts, bankSet, requireStudent} from '../../../../lib/traps';
import type {BankFilter} from '../../../../lib/traps';
import {byTitle, practiceHref} from '../../../../lib/bank-links';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {redirect} from 'next/navigation';

export const metadata: Metadata = {title: 'Subject practice'};

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Random'};

/** A set of 20 from all questions. "Next" reloads this page for a fresh set. */
export default async function BankPracticePage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  const q = await searchParams;
  const concept = one(q.concept);
  const filter = (FILTERS as string[]).includes(one(q.filter) ?? '') ? (q.filter as BankFilter) : 'unseen';
  const askedSubject = one(q.subject);
  if (!askedSubject && !concept) redirect('/bank');
  const items = await bankSet(askedSubject, concept, filter);
  if (!items) redirect('/');

  // The subject's concepts, as they stood before this set: what is left, and what comes next.
  const subject = askedSubject ?? items[0]?.subject ?? null;
  const concepts = subject ? byTitle((await bankConcepts(subject)) ?? []) : [];
  const current = concept ? concepts.find((c) => c.conceptId === concept) ?? null : null;
  const scope = concept ? (current ? [current] : []) : concepts;
  const left = filter === 'all' || scope.length === 0 ? null : scope.reduce((s, c) => s + (filter === 'unseen' ? c.total - c.answered : c.wrong), 0);
  const at = current ? concepts.indexOf(current) : -1;
  const next = current ? [...concepts.slice(at + 1), ...concepts.slice(0, at)].find((c) => c.answered < c.total || c.wrong > 0) ?? null : null;

  const subjectHref = subject ? `/bank/${encodeURIComponent(subject)}` : '/bank';
  const scopeName = current?.title ?? (concept ? items[0]?.title : null) ?? subject ?? 'this set';
  return (
    <main className="student-main">
      <QuizFlow
        mode="bank"
        items={items}
        title={`${scopeName} · ${TITLE[filter]}`}
        nextHref={practiceHref({subject: concept ? subject : askedSubject, concept}, filter)}
        backHref={subjectHref}
        bank={{
          filter,
          left,
          scopeName,
          backHref: subjectHref,
          backLabel: subject ? `Back to ${subject}` : 'Back to all questions',
          nextConcept: next ? {title: next.title, href: practiceHref({subject, concept: next.conceptId}, next.wrong > 0 && next.answered >= next.total ? 'wrong' : 'unseen')} : null,
          againHref: concept || subject ? practiceHref({subject, concept}, 'all') : null,
        }}
      />
    </main>
  );
}
