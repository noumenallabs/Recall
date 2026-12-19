import {randomBytes} from 'node:crypto';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {bankConcepts, bankPage, getSetSize, requireStudent} from '../../../../lib/traps';
import type {BankDifficulty, BankFilter, BankSource, PyqExam} from '../../../../lib/traps';
import {byTitle, practiceHref} from '../../../../lib/bank-links';
import {PAGE_FETCH_SIZE, isValidSeed, parseCursor, parsePassed, parseSetSize} from '../../../../lib/paged-run';
import {QuizFlow} from '../../../../components/student/QuizFlow';

export const metadata: Metadata = {title: 'Subject practice'};

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const VALID_SOURCES: BankSource[] = ['unseen', 'wrong', 'guessed_right', 'confident_miss', 'due_week', 'saved', 'all'];
const VALID_DIFFS: BankDifficulty[] = ['any', 'easy', 'medium', 'hard'];
const VALID_PYQ: PyqExam[] = ['neet_pg', 'ini_cet', 'fmge'];
const UUID_RE = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 2000 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Random'};

/**
 * Seeded, cursor-paged question runs for subjects, concepts, and custom sets
 * (docs/QUESTION-SETS-PAGING.md). Fetches 10 items per page and checkpoints every 10 / 20 / 50.
 */
export default async function BankPracticePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireStudent();
  const [q, savedSize] = await Promise.all([searchParams, getSetSize()]);

  const rawSeed = one(q.run);
  const seedValid = isValidSeed(rawSeed);
  const seed = seedValid ? rawSeed : randomBytes(16).toString('hex');
  // Only honor `at` when paired with a valid run seed; a fresh seed starts at the beginning.
  const rawAt = seedValid ? one(q.at) : null;
  const parsedAt = parseCursor(rawAt);
  const checkpointSize = parseSetSize(one(q.size) ?? one(q.limit), savedSize);

  if (one(q.custom) === '1') {
    const rawSubjects = one(q.subjects);
    const subjects = rawSubjects ? rawSubjects.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const rawSources = one(q.sources);
    const parsedSources = (rawSources ? rawSources.split(',') : ['unseen']).filter((s): s is BankSource =>
      (VALID_SOURCES as string[]).includes(s),
    );
    const sources: BankSource[] = parsedSources.length > 0 ? parsedSources : ['all'];
    const rawDiff = one(q.difficulty);
    const difficulty: BankDifficulty = (VALID_DIFFS as string[]).includes(rawDiff ?? '')
      ? (rawDiff as BankDifficulty)
      : 'any';
    const rawPyq = one(q.pyq);
    const parsedPyq = rawPyq
      ? rawPyq.split(',').filter((e): e is PyqExam => (VALID_PYQ as string[]).includes(e))
      : [];
    const pyqExams: PyqExam[] | null = parsedPyq.length > 0 ? parsedPyq : null;
    const highYield = one(q.hy) === '1';

    const page = await bankPage({
      subjects,
      concept: null,
      sources,
      difficulty,
      pyqExams,
      highYield,
      seed,
      afterHash: parsedAt?.hash ?? null,
      afterId: parsedAt?.id ?? null,
      limit: PAGE_FETCH_SIZE,
    });
    if (!page) redirect('/');

    const replayParams = new URLSearchParams();
    replayParams.set('custom', '1');
    if (subjects && subjects.length > 0) replayParams.set('subjects', subjects.join(','));
    replayParams.set('sources', sources.join(','));
    replayParams.set('difficulty', difficulty);
    if (pyqExams) replayParams.set('pyq', pyqExams.join(','));
    if (highYield) replayParams.set('hy', '1');
    replayParams.set('size', String(checkpointSize));

    const scopeName =
      subjects && subjects.length === 1
        ? subjects[0]
        : subjects && subjects.length > 1
          ? `${subjects.length} subjects`
          : 'custom set';

    return (
      <main className="student-main">
        <QuizFlow
          mode="bank"
          items={page.items}
          title="Custom set"
          backHref="/bank"
          pagedRun={{
            seed,
            initialResumeCursor: parsedAt ? rawAt : null,
            initialPassed: parsedAt ? parsePassed(one(q.n)) : 0,
            initialItems: page.items,
            initialRemainingFromPosition: page.remainingFromPosition,
            initialNextCursor: page.nextCursor,
            initialHasMore: page.hasMore,
            heldInScope: page.heldInScope ?? 0,
            checkpointSize,
            scope: {subjects, concept: null, sources, difficulty, pyqExams, highYield},
            scopeName,
            filter: sources.length === 1 && (sources[0] === 'unseen' || sources[0] === 'wrong') ? sources[0] : 'all',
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
  const rawItem = one(q.item);
  const focusItem = rawItem && UUID_RE.test(rawItem) ? rawItem.toLowerCase() : null;
  if (!askedSubject && !concept) redirect('/bank');

  const subjectsArg = askedSubject ? [askedSubject] : null;
  const sources: BankSource[] = [filter];
  const page = await bankPage({
    subjects: subjectsArg,
    concept,
    sources,
    difficulty: 'any',
    seed,
    afterHash: parsedAt?.hash ?? null,
    afterId: parsedAt?.id ?? null,
    limit: PAGE_FETCH_SIZE,
  });
  if (!page) redirect('/');

  const orderedItems =
    focusItem && !parsedAt
      ? (() => {
          const idx = page.items.findIndex((it) => it.itemId.toLowerCase() === focusItem);
          if (idx <= 0) return page.items;
          return [page.items[idx], ...page.items.slice(0, idx), ...page.items.slice(idx + 1)];
        })()
      : page.items;

  const subject = askedSubject ?? page.items[0]?.subject ?? null;
  const concepts = subject ? byTitle((await bankConcepts(subject)) ?? []) : [];
  const current = concept ? concepts.find((c) => c.conceptId === concept) ?? null : null;
  const at = current ? concepts.indexOf(current) : -1;
  const next = current
    ? [...concepts.slice(at + 1), ...concepts.slice(0, at)].find((c) => c.answered < c.total || c.wrong > 0) ?? null
    : null;

  const subjectHref = subject ? `/bank/${encodeURIComponent(subject)}` : '/bank';
  const scopeName = current?.title ?? (concept ? page.items[0]?.title : null) ?? subject ?? 'this set';

  return (
    <main className="student-main">
      <QuizFlow
        mode="bank"
        items={orderedItems}
        title={`${scopeName} · ${TITLE[filter]}`}
        backHref={subjectHref}
        pagedRun={{
          seed,
          initialResumeCursor: parsedAt ? rawAt : null,
            initialPassed: parsedAt ? parsePassed(one(q.n)) : 0,
          initialItems: orderedItems,
          initialRemainingFromPosition: page.remainingFromPosition,
          initialNextCursor: page.nextCursor,
          initialHasMore: page.hasMore,
            heldInScope: page.heldInScope ?? 0,
          checkpointSize,
          scope: {
            subjects: subjectsArg,
            concept,
            sources,
            difficulty: 'any',
          },
          scopeName,
          filter,
          backHref: subjectHref,
          backLabel: subject ? `Back to ${subject}` : 'Back to all questions',
          nextConcept: next
            ? {
                title: next.title,
                href: practiceHref(
                  {subject, concept: next.conceptId},
                  next.wrong > 0 && next.answered >= next.total ? 'wrong' : 'unseen',
                  checkpointSize,
                ),
              }
            : null,
          againHref: concept || subject ? practiceHref({subject, concept}, 'all', checkpointSize) : null,
        }}
      />
    </main>
  );
}
