import type {Metadata} from 'next';
import {bankConcepts, bankCustomSet, bankSet, requireStudent} from '../../../../lib/traps';
import type {BankDifficulty, BankFilter, BankSource} from '../../../../lib/traps';
import {byTitle, practiceHref} from '../../../../lib/bank-links';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {redirect} from 'next/navigation';

export const metadata: Metadata = {title: 'Subject practice'};

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const VALID_SOURCES: BankSource[] = ['unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'all'];
const VALID_DIFFS: BankDifficulty[] = ['any', 'easy', 'medium', 'hard'];
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 2000 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Random'};

/** A set of 20 from all questions, or a custom set built on /bank. */
export default async function BankPracticePage({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  const q = await searchParams;

  if (one(q.custom) === '1') {
    const rawSubjects = one(q.subjects);
    const subjects = rawSubjects ? rawSubjects.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const rawSources = one(q.sources);
    const sources = (rawSources ? rawSources.split(',') : ['unseen'])
      .filter((s): s is BankSource => (VALID_SOURCES as string[]).includes(s));
    const rawDiff = one(q.difficulty);
    const difficulty: BankDifficulty = (VALID_DIFFS as string[]).includes(rawDiff ?? '') ? (rawDiff as BankDifficulty) : 'any';
    const rawLimit = Number(one(q.limit) ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.round(rawLimit))) : 20;
    const items = (await bankCustomSet(subjects, sources.length > 0 ? sources : ['all'], difficulty, limit)) ?? [];
    const replayParams = new URLSearchParams();
    replayParams.set('custom', '1');
    if (subjects && subjects.length > 0) replayParams.set('subjects', subjects.join(','));
    replayParams.set('sources', (sources.length > 0 ? sources : ['all']).join(','));
    replayParams.set('difficulty', difficulty);
    replayParams.set('limit', String(limit));
    return (
      <main className="student-main">
        <QuizFlow
          mode="bank"
          items={items}
          title="Custom set"
          nextHref={`/bank/practice?${replayParams.toString()}`}
          backHref="/bank"
          bank={{
            filter: 'all',
            left: null,
            scopeName: 'custom set',
            backHref: '/bank',
            backLabel: 'Back to Questions',
            nextConcept: null,
            againHref: `/bank/practice?${replayParams.toString()}`,
          }}
        />
      </main>
    );
  }

  const concept = one(q.concept);
  const filter = (FILTERS as string[]).includes(one(q.filter) ?? '') ? (q.filter as BankFilter) : 'unseen';
  const askedSubject = one(q.subject);
  if (!askedSubject && !concept) redirect('/bank');
  const items = await bankSet(askedSubject, concept, filter);
  if (!items) redirect('/');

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
