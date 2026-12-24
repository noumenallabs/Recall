import {randomBytes} from 'node:crypto';
import {Suspense} from 'react';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {bankConcepts, bankPracticeBundle, requireStudent} from '../../../../lib/traps';
import type {BankDifficulty, BankFilter, BankSource} from '../../../../lib/traps';
import {byTitle, practiceHref} from '../../../../lib/bank-links';
import {
  BANK_DIFFICULTIES,
  BANK_SOURCES,
  PAGE_FETCH_SIZE,
  isValidSeed,
  parseCursor,
  parsePassed,
  parseSetSize,
} from '../../../../lib/paged-run';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {PracticeSkeleton} from '../../../../components/student/LoadingSkeletons';

export const metadata: Metadata = {title: 'Subject practice'};

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 2000 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Random'};

type BankPracticeScope = {
  subjects: string[] | null;
  concept: string | null;
  sources: BankSource[];
  difficulty: BankDifficulty;
};

async function BankPracticeContent({
  q,
  isCustom,
  scope,
  askedSubject,
  subjectFilter,
}: {
  q: Record<string, string | string[] | undefined>;
  isCustom: boolean;
  scope: BankPracticeScope;
  askedSubject: string | null;
  subjectFilter: BankFilter;
}) {
  const rawSeed = one(q.run);
  const seedValid = isValidSeed(rawSeed);
  const seed = seedValid ? rawSeed : randomBytes(16).toString('hex');
  // Only honor `at` when paired with a valid run seed; a fresh seed starts at the beginning.
  const rawAt = seedValid ? one(q.at) : null;
  const parsedAt = parseCursor(rawAt);

  const bundle = await bankPracticeBundle({
    ...scope,
    seed,
    afterHash: parsedAt?.hash ?? null,
    afterId: parsedAt?.id ?? null,
    limit: PAGE_FETCH_SIZE,
    conceptsSubject: isCustom ? null : askedSubject,
  });
  const savedSize = bundle?.savedSize ?? 20;
  const checkpointSize = parseSetSize(one(q.size) ?? one(q.limit), savedSize);
  const page = bundle?.page ?? null;
  if (!page) throw new Error('Failed to load practice page.');

  let title: string;
  let backHref: string;
  let backLabel: string;
  let scopeName: string;
  let filter: BankFilter;
  let nextConcept: {title: string; href: string} | null;
  let againHref: string | null;

  if (isCustom) {
    const replayParams = new URLSearchParams();
    replayParams.set('custom', '1');
    if (scope.subjects && scope.subjects.length > 0) replayParams.set('subjects', scope.subjects.join(','));
    replayParams.set('sources', scope.sources.join(','));
    replayParams.set('difficulty', scope.difficulty);
    replayParams.set('size', String(checkpointSize));

    scopeName =
      scope.subjects && scope.subjects.length === 1
        ? scope.subjects[0]
        : scope.subjects && scope.subjects.length > 1
          ? `${scope.subjects.length} subjects`
          : 'custom set';
    title = 'Custom set';
    backHref = '/bank';
    backLabel = 'Back to Questions';
    filter =
      scope.sources.length === 1 && (scope.sources[0] === 'unseen' || scope.sources[0] === 'wrong')
        ? scope.sources[0]
        : 'all';
    nextConcept = null;
    againHref = `/bank/practice?${replayParams.toString()}`;
  } else {
    const {concept} = scope;
    const subject = askedSubject ?? page.items[0]?.subject ?? null;
    const rawConcepts = askedSubject
      ? (bundle?.concepts ?? null)
      : subject
        ? await bankConcepts(subject)
        : null;
    const concepts = byTitle(rawConcepts ?? []);
    const current = concept ? concepts.find((c) => c.conceptId === concept) ?? null : null;
    const at = current ? concepts.indexOf(current) : -1;
    const next = current
      ? [...concepts.slice(at + 1), ...concepts.slice(0, at)].find((c) => c.answered < c.total || c.wrong > 0) ?? null
      : null;

    const subjectHref = subject ? `/bank/${encodeURIComponent(subject)}` : '/bank';
    scopeName = current?.title ?? (concept ? page.items[0]?.title : null) ?? subject ?? 'this set';
    title = `${scopeName} · ${TITLE[subjectFilter]}`;
    backHref = subjectHref;
    backLabel = subject ? `Back to ${subject}` : 'Back to all questions';
    filter = subjectFilter;
    nextConcept = next
      ? {
          title: next.title,
          href: practiceHref(
            {subject, concept: next.conceptId},
            next.wrong > 0 && next.answered >= next.total ? 'wrong' : 'unseen',
            checkpointSize,
          ),
        }
      : null;
    againHref = concept || subject ? practiceHref({subject, concept}, 'all', checkpointSize) : null;
  }

  return (
    <QuizFlow
      mode="bank"
      items={page.items}
      title={title}
      backHref={backHref}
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
        scope,
        scopeName,
        filter,
        backHref,
        backLabel,
        nextConcept,
        againHref,
      }}
    />
  );
}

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
  const q = await searchParams;

  const isCustom = one(q.custom) === '1';
  let scope: BankPracticeScope;
  let askedSubject: string | null = null;
  let subjectFilter: BankFilter = 'unseen';

  if (isCustom) {
    const rawSubjects = one(q.subjects);
    const subjects = rawSubjects ? rawSubjects.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const rawSources = one(q.sources);
    const parsedSources = (rawSources ? rawSources.split(',') : ['unseen']).filter((s): s is BankSource =>
      (BANK_SOURCES as readonly string[]).includes(s),
    );
    const sources: BankSource[] = parsedSources.length > 0 ? parsedSources : ['all'];
    const rawDiff = one(q.difficulty);
    const difficulty: BankDifficulty = (BANK_DIFFICULTIES as readonly string[]).includes(rawDiff ?? '')
      ? (rawDiff as BankDifficulty)
      : 'any';
    scope = {subjects, concept: null, sources, difficulty};
  } else {
    const concept = one(q.concept);
    subjectFilter = (FILTERS as string[]).includes(one(q.filter) ?? '') ? (q.filter as BankFilter) : 'unseen';
    askedSubject = one(q.subject);
    if (!askedSubject && !concept) redirect('/bank');

    scope = {
      subjects: askedSubject ? [askedSubject] : null,
      concept,
      sources: [subjectFilter],
      difficulty: 'any',
    };
  }

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <Suspense fallback={<PracticeSkeleton label="Loading practice set" />}>
        <BankPracticeContent
          q={q}
          isCustom={isCustom}
          scope={scope}
          askedSubject={askedSubject}
          subjectFilter={subjectFilter}
        />
      </Suspense>
    </main>
  );
}
