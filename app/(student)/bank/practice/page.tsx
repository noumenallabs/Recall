import {randomBytes} from 'node:crypto';
import {Suspense} from 'react';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {bankConcepts, bankPracticeBundle, getCustomRun, runAsStudent} from '../../../../lib/traps';
import type {BankDifficulty, BankFilter, BankSource} from '../../../../lib/traps';
import {parseSavedTagsParam} from '../../../../lib/bookmark-tags';
import {MAX_CUSTOM_RUN_CONCEPTS} from '../../../../lib/custom-runs';
import {byTitle, parsePracticeOrigin, practiceHref} from '../../../../lib/bank-links';
import {
  BANK_DIFFICULTIES,
  BANK_SOURCES,
  DEFAULT_DUE_DAYS,
  PAGE_FETCH_SIZE,
  formatCursor,
  isValidSeed,
  parseCursor,
  parseDueDays,
  parsePassed,
  parseSetSize,
  type DueDaysWindow,
} from '../../../../lib/paged-run';
import {authConfig, verifiedUser} from '../../../../lib/session';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {PracticeSkeleton} from '../../../../components/student/LoadingSkeletons';

export const metadata: Metadata = {title: 'Subject practice'};

export const dynamic = 'force-dynamic';

const FILTERS: BankFilter[] = ['unseen', 'wrong', 'all'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v.length > 0 && v.length <= 2000 ? v : null);
const TITLE: Record<BankFilter, string> = {unseen: 'New questions', wrong: 'Fix my mistakes', all: 'Random'};

type BankPracticeScope = {
  subjects: string[] | null;
  concept: string | null;
  concepts?: string[] | null;
  sources: BankSource[];
  difficulty: BankDifficulty;
  savedTags?: string[] | null;
  dueDays?: DueDaysWindow;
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
  const cfg = authConfig();
  const user = await verifiedUser();
  const isAnonymous = Boolean(cfg?.guest && (user as {isAnonymous?: boolean} | null)?.isAnonymous === true);
  const canUpgradeEmail = isAnonymous && Boolean(cfg?.smtp);

  const rawRunId = isCustom ? one(q.runId) : null;
  const savedRun = rawRunId && UUID_RE.test(rawRunId) ? await runAsStudent(() => getCustomRun(rawRunId)) : null;

  const effectiveScope: BankPracticeScope = savedRun
    ? {
        subjects: savedRun.subjects,
        concept: null,
        concepts: savedRun.concepts ?? null,
        sources: savedRun.sources.length > 0 ? savedRun.sources : ['all'],
        difficulty: savedRun.difficulty,
        savedTags: savedRun.savedTags ?? null,
        dueDays: parseDueDays(savedRun.dueDays),
      }
    : scope;
  const isCram = Boolean(savedRun ? savedRun.cram : isCustom && one(q.cram) === '1');

  const rawSeed = one(q.run);
  const seedValid = isValidSeed(rawSeed);
  const seed = savedRun ? savedRun.seed : seedValid ? rawSeed : randomBytes(16).toString('hex');

  const savedCursor =
    savedRun && savedRun.resumeHash && savedRun.resumeItemId
      ? formatCursor(savedRun.resumeHash, savedRun.resumeItemId)
      : null;
  const urlAt = seedValid ? one(q.at) : null;
  const urlParsedAt = parseCursor(urlAt);
  const urlPassed = urlParsedAt ? parsePassed(one(q.n)) : 0;

  let effectiveRawAt: string | null;
  let initialPassed: number;
  if (savedRun) {
    // Prefer the server run cursor; on an immediate same-tab reload where an async update was still
    // in flight, allow a matching-seed URL cursor that is strictly ahead of the saved count.
    if (seedValid && rawSeed === savedRun.seed && urlParsedAt && urlPassed > savedRun.answeredCount) {
      effectiveRawAt = urlAt;
      initialPassed = urlPassed;
    } else {
      effectiveRawAt = savedCursor;
      initialPassed = savedRun.answeredCount;
    }
  } else {
    // Only honor `at` when paired with a valid run seed; a fresh seed starts at the beginning.
    effectiveRawAt = urlParsedAt ? urlAt : null;
    initialPassed = urlPassed;
  }

  const parsedAt = parseCursor(effectiveRawAt);
  const bundle = await runAsStudent(() =>
    bankPracticeBundle({
      ...effectiveScope,
      seed,
      afterHash: parsedAt?.hash ?? null,
      afterId: parsedAt?.id ?? null,
      limit: PAGE_FETCH_SIZE,
      conceptsSubject: isCustom ? null : askedSubject,
    }),
  );
  const savedSize = bundle?.savedSize ?? 20;
  const checkpointSize = savedRun
    ? parseSetSize(savedRun.checkpointSize, savedSize)
    : parseSetSize(one(q.size) ?? one(q.limit), savedSize);
  const rawBlockSize = one(q.blockSize);
  const parsedQueryBlockSize =
    rawBlockSize && /^\d+$/.test(rawBlockSize) ? Number(rawBlockSize) : null;
  const rawDuration = one(q.duration);
  const parsedQueryDuration =
    rawDuration && /^\d+$/.test(rawDuration) ? Number(rawDuration) : null;
  const blockSize = savedRun
    ? (savedRun.blockSize ?? null)
    : isCustom && parsedQueryBlockSize !== null && parsedQueryBlockSize >= 10 && parsedQueryBlockSize <= 200
      ? parsedQueryBlockSize
      : null;
  const durationMinutes = savedRun
    ? (savedRun.durationMinutes ?? null)
    : isCustom && parsedQueryDuration !== null && parsedQueryDuration >= 5 && parsedQueryDuration <= 240
      ? parsedQueryDuration
      : null;
  const initialRemainingMs = savedRun
    ? (savedRun.remainingMs ?? (durationMinutes ? durationMinutes * 60_000 : null))
    : durationMinutes
      ? durationMinutes * 60_000
      : null;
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
    if (effectiveScope.subjects && effectiveScope.subjects.length > 0) {
      replayParams.set('subjects', effectiveScope.subjects.join(','));
    }
    if (effectiveScope.concepts && effectiveScope.concepts.length > 0) {
      replayParams.set('concepts', effectiveScope.concepts.join(','));
    }
    replayParams.set('sources', effectiveScope.sources.join(','));
    replayParams.set('difficulty', effectiveScope.difficulty);
    if (effectiveScope.savedTags && effectiveScope.savedTags.length > 0) {
      replayParams.set('tags', effectiveScope.savedTags.join(','));
    }
    if (effectiveScope.dueDays && effectiveScope.dueDays !== DEFAULT_DUE_DAYS) {
      replayParams.set('dueDays', String(effectiveScope.dueDays));
    }
    if (isCram) {
      replayParams.set('cram', '1');
    }
    replayParams.set('size', String(checkpointSize));
    if (blockSize !== null && durationMinutes !== null) {
      replayParams.set('blockSize', String(blockSize));
      replayParams.set('duration', String(durationMinutes));
    }

    const conceptTitles = savedRun?.conceptTitles?.filter(Boolean) ?? [];
    scopeName =
      conceptTitles.length === 1
        ? conceptTitles[0]
        : conceptTitles.length === 2
          ? conceptTitles.join(', ')
          : effectiveScope.concepts && effectiveScope.concepts.length > 0
            ? `${effectiveScope.concepts.length} ${effectiveScope.concepts.length === 1 ? 'topic' : 'topics'}`
            : effectiveScope.subjects && effectiveScope.subjects.length === 1
              ? effectiveScope.subjects[0]
              : effectiveScope.subjects && effectiveScope.subjects.length > 1
                ? `${effectiveScope.subjects.length} subjects`
                : 'custom set';
    title = blockSize !== null && durationMinutes !== null ? 'Timed tutor set' : 'Custom set';
    backHref = '/bank';
    backLabel = 'Back to Questions';
    filter =
      effectiveScope.sources.length === 1 &&
      (effectiveScope.sources[0] === 'unseen' || effectiveScope.sources[0] === 'wrong')
        ? effectiveScope.sources[0]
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
    const origin = parsePracticeOrigin(one(q.from));
    scopeName = current?.title ?? (concept ? page.items[0]?.title : null) ?? subject ?? 'this set';
    title = `${scopeName} · ${TITLE[subjectFilter]}`;
    backHref = origin === 'progress' ? '/progress' : subjectHref;
    backLabel = origin === 'progress' ? 'Back to Mark sheet' : subject ? `Back to ${subject}` : 'Back to all questions';
    filter = subjectFilter;
    nextConcept = next
      ? {
          title: next.title,
          href: practiceHref(
            {subject, concept: next.conceptId},
            next.wrong > 0 && next.answered >= next.total ? 'wrong' : 'unseen',
            checkpointSize,
            origin ?? undefined,
          ),
        }
      : null;
    againHref = concept || subject ? practiceHref({subject, concept}, 'all', checkpointSize, origin ?? undefined) : null;
  }

  return (
    <QuizFlow
      key={savedRun?.runId ?? seed}
      mode="bank"
      items={page.items}
      title={title}
      backHref={backHref}
      isAnonymous={isAnonymous}
      canUpgradeEmail={canUpgradeEmail}
      pagedRun={{
        runId: savedRun?.runId,
        isCustom,
        cram: isCram,
        seed,
        initialResumeCursor: parsedAt ? effectiveRawAt : null,
        initialPassed,
        initialCorrect: savedRun?.correctCount ?? 0,
        initialItems: page.items,
        initialRemainingFromPosition: page.remainingFromPosition,
        initialNextCursor: page.nextCursor,
        initialHasMore: page.hasMore,
        heldInScope: page.heldInScope ?? 0,
        checkpointSize,
        blockSize,
        durationMinutes,
        initialRemainingMs,
        scope: effectiveScope,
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
  const q = await searchParams;

  const isCustom = one(q.custom) === '1';
  let scope: BankPracticeScope;
  let askedSubject: string | null = null;
  let subjectFilter: BankFilter = 'unseen';

  if (isCustom) {
    const rawSubjects = one(q.subjects);
    const subjects = rawSubjects ? rawSubjects.split(',').map((s) => s.trim()).filter(Boolean) : null;
    const rawConcepts = one(q.concepts);
    const parsedConcepts = rawConcepts
      ? Array.from(
          new Set(
            rawConcepts
              .split(',')
              .map((c) => c.trim())
              .filter((c) => /^[A-Z]{3}-[a-z0-9-]{1,72}$/.test(c)),
          ),
        ).slice(0, MAX_CUSTOM_RUN_CONCEPTS)
      : [];
    const concepts = parsedConcepts.length > 0 ? parsedConcepts : null;
    const rawSources = one(q.sources);
    const parsedSources = (rawSources ? rawSources.split(',') : ['unseen']).filter((s): s is BankSource =>
      (BANK_SOURCES as readonly string[]).includes(s),
    );
    const sources: BankSource[] = parsedSources.length > 0 ? parsedSources : ['all'];
    const rawDiff = one(q.difficulty);
    const difficulty: BankDifficulty = (BANK_DIFFICULTIES as readonly string[]).includes(rawDiff ?? '')
      ? (rawDiff as BankDifficulty)
      : 'any';
    const savedTags = parseSavedTagsParam(q.tags);
    const dueDays = parseDueDays(one(q.dueDays));
    scope = {subjects, concept: null, concepts, sources, difficulty, savedTags, dueDays};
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
