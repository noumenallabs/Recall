import { computeRetrievability } from './fsrs.ts';
import type {
  AttemptRecord,
  ConceptSrsRecord,
  ConfusionPair,
  ExternalMissRecord,
  MissReason,
  MistakeSummaryRow,
  PilotArm,
  ProgressMetrics,
  RecallConceptNote,
  RecallQuestion,
  StudentProfile,
  TodayPlan,
  TodayQueueItem,
} from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Per-student deterministic block randomization (blocks of 2) so each student
 * gets a balanced SYSTEM vs CONTROL split on missed concepts.
 */
export function assignPilotArms(
  missedUnitIds: string[],
  existingArms: Record<string, PilotArm>,
  seed = 20261207
): Record<string, PilotArm> {
  const result: Record<string, PilotArm> = { ...existingArms };
  const unassigned = Array.from(new Set(missedUnitIds))
    .filter((id) => !result[id] || result[id] === 'UNASSIGNED')
    .sort();

  const rng = mulberry32(seed + unassigned.length * 31);
  // Shuffle unassigned deterministically before block pairing
  for (let i = unassigned.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [unassigned[i], unassigned[j]] = [unassigned[j], unassigned[i]];
  }

  for (let i = 0; i < unassigned.length; i += 2) {
    const firstIsSystem = rng() >= 0.5;
    result[unassigned[i]] = firstIsSystem ? 'SYSTEM' : 'CONTROL';
    if (i + 1 < unassigned.length) {
      result[unassigned[i + 1]] = firstIsSystem ? 'CONTROL' : 'SYSTEM';
    }
  }
  return result;
}

function daysAgoLabel(isoDate: string, now: Date): string {
  const diffMs = Math.max(0, now.getTime() - new Date(isoDate).getTime());
  const days = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
}

function formatDateHeader(now: Date): string {
  return now.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

export function buildTodayPlan(params: {
  profile: StudentProfile;
  concepts: RecallConceptNote[];
  questions: RecallQuestion[];
  srs: Record<string, ConceptSrsRecord>;
  attempts: AttemptRecord[];
  externalMisses: ExternalMissRecord[];
  arms: Record<string, PilotArm>;
  quarantinedItemIds: string[];
  now?: Date;
}): TodayPlan {
  const now = params.now ?? new Date();
  const conceptMap = new Map(params.concepts.map((c) => [c.unitId, c]));
  const quarantined = new Set(params.quarantinedItemIds);

  // Estimate minutes per item from student's own median if >= 20 attempts
  const validLatencies = params.attempts
    .filter((a) => a.latencyMs > 2000 && a.latencyMs < 600000)
    .map((a) => a.latencyMs)
    .sort((a, b) => a - b);

  const isEstimateDefault = validLatencies.length < 20;
  const medianMin = isEstimateDefault
    ? 1.5
    : Math.max(
        0.8,
        Math.min(
          4,
          Math.round((validLatencies[Math.floor(validLatencies.length / 2)] / 60000) * 10) / 10
        )
      );

  const seenQuestionIds = new Set(params.attempts.map((a) => a.questionId));
  const heldBackUnits = new Set(
    Object.entries(params.arms)
      .filter(([, arm]) => arm === 'CONTROL' && !params.profile.pilotTestCompleted)
      .map(([unitId]) => unitId)
  );

  const pickQuestionForUnit = (unitId: string): { questionId: string | null; isNoteRecall: boolean } => {
    const eligible = params.questions.filter(
      (q) =>
        q.unitId === unitId &&
        q.slot !== 'holdout' &&
        !quarantined.has(q.id)
    );
    const unseen = eligible.find((q) => !seenQuestionIds.has(q.id));
    if (unseen) return { questionId: unseen.id, isNoteRecall: false };
    // Fall back to concept note recall prompt when all approved practice questions were seen
    if (eligible.length > 0) return { questionId: eligible[0].id, isNoteRecall: true };
    return { questionId: null, isNoteRecall: true };
  };

  const candidates: TodayQueueItem[] = [];
  const addedUnits = new Set<string>();

  // 1. Due concept cards, lowest retrievability first
  const dueCards = Object.values(params.srs)
    .filter((rec) => {
      if (heldBackUnits.has(rec.unitId)) return false;
      if (rec.status === 'unseen') return false;
      return new Date(rec.dueAt).getTime() <= now.getTime();
    })
    .map((rec) => ({ rec, r: computeRetrievability(rec, now) }))
    .sort((a, b) => a.r - b.r);

  for (const { rec, r } of dueCards) {
    const concept = conceptMap.get(rec.unitId);
    if (!concept) continue;
    const { questionId, isNoteRecall } = pickQuestionForUnit(rec.unitId);
    const reasonText = rec.provisional
      ? 'provisional guess · verify recall'
      : rec.lastReviewedAt
      ? `due · last reviewed ${daysAgoLabel(rec.lastReviewedAt, now)}`
      : 'due for recall';
    candidates.push({
      unitId: rec.unitId,
      conceptSlug: concept.slug,
      conceptTitle: concept.title,
      subject: concept.subject,
      group: 'due',
      reasonText,
      estimatedMinutes: medianMin,
      questionId,
      isNoteRecall,
      provisional: rec.provisional,
      retrievability: r,
    });
    addedUnits.add(rec.unitId);
  }

  // 2. New external misses not yet reviewed since logged
  const latestMissByUnit = new Map<string, ExternalMissRecord>();
  for (const miss of params.externalMisses) {
    if (!miss.unitId || heldBackUnits.has(miss.unitId)) continue;
    const prev = latestMissByUnit.get(miss.unitId);
    if (!prev || new Date(miss.createdAt) > new Date(prev.createdAt)) {
      latestMissByUnit.set(miss.unitId, miss);
    }
  }

  for (const [unitId, miss] of latestMissByUnit.entries()) {
    if (addedUnits.has(unitId)) continue;
    const srsRec = params.srs[unitId];
    const reviewedAfterMiss =
      srsRec?.lastReviewedAt &&
      new Date(srsRec.lastReviewedAt).getTime() >= new Date(miss.createdAt).getTime();
    if (reviewedAfterMiss) continue;

    const concept = conceptMap.get(unitId);
    if (!concept) continue;
    const { questionId, isNoteRecall } = pickQuestionForUnit(unitId);
    const tag = miss.sessionTag ? `${miss.sourceLabel} ${miss.sessionTag}` : miss.sourceLabel;
    candidates.push({
      unitId,
      conceptSlug: concept.slug,
      conceptTitle: concept.title,
      subject: concept.subject,
      group: 'new_miss',
      reasonText: `new miss · from ${tag}`,
      estimatedMinutes: medianMin,
      questionId,
      isNoteRecall,
      provisional: false,
      retrievability: 0,
    });
    addedUnits.add(unitId);
  }

  // 3. Confidence mismatch (sure-but-wrong) not already included
  const sureWrongCount = new Map<string, number>();
  for (const a of params.attempts) {
    if (!a.correct && a.confidence === 'sure') {
      sureWrongCount.set(a.unitId, (sureWrongCount.get(a.unitId) ?? 0) + 1);
    }
  }
  const sureWrongUnits = Array.from(sureWrongCount.entries())
    .filter(([unitId]) => !addedUnits.has(unitId) && !heldBackUnits.has(unitId))
    .sort((a, b) => b[1] - a[1]);

  for (const [unitId, count] of sureWrongUnits) {
    const concept = conceptMap.get(unitId);
    if (!concept) continue;
    const { questionId, isNoteRecall } = pickQuestionForUnit(unitId);
    candidates.push({
      unitId,
      conceptSlug: concept.slug,
      conceptTitle: concept.title,
      subject: concept.subject,
      group: 'sure_wrong',
      reasonText:
        count >= 2
          ? `you were sure and missed this ${count} times`
          : 'you were sure and missed this',
      estimatedMinutes: medianMin,
      questionId,
      isNoteRecall,
      provisional: false,
      retrievability: 0.1,
    });
    addedUnits.add(unitId);
  }

  // Cap by student's daily minutes budget
  const maxItems = Math.max(1, Math.floor(params.profile.dailyMinutes / medianMin));
  const selected = candidates.slice(0, maxItems);
  const overflowCount = Math.max(0, candidates.length - selected.length);
  const estimatedMinutes = Math.max(
    selected.length > 0 ? 1 : 0,
    Math.round(selected.length * medianMin)
  );

  // Next recall label if empty
  const upcoming = Object.values(params.srs)
    .filter((r) => !heldBackUnits.has(r.unitId) && new Date(r.dueAt).getTime() > now.getTime())
    .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime())[0];

  const nextRecallLabel = upcoming
    ? new Date(upcoming.dueAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      }) + ', 7:00 am'
    : 'tomorrow, 7:00 am';

  return {
    dateLabel: formatDateHeader(now),
    dailyMinutes: params.profile.dailyMinutes,
    estimatedMinutes,
    isEstimateDefault,
    totalDueCount: candidates.length,
    overflowCount,
    items: selected,
    heldBackCount: heldBackUnits.size,
    nextRecallLabel,
  };
}

export function buildMistakesList(params: {
  concepts: RecallConceptNote[];
  attempts: AttemptRecord[];
  externalMisses: ExternalMissRecord[];
  srs: Record<string, ConceptSrsRecord>;
  arms: Record<string, PilotArm>;
  profile: StudentProfile;
}): MistakeSummaryRow[] {
  const conceptMap = new Map(params.concepts.map((c) => [c.unitId, c]));
  const rows = new Map<
    string,
    {
      missCount: number;
      sureWrongCount: number;
      sources: Set<string>;
      lastMissedAt: string;
      reasons: Set<MissReason>;
    }
  >();

  const touch = (unitId: string, createdAt: string) => {
    let r = rows.get(unitId);
    if (!r) {
      r = {
        missCount: 0,
        sureWrongCount: 0,
        sources: new Set(),
        lastMissedAt: createdAt,
        reasons: new Set(),
      };
      rows.set(unitId, r);
    }
    if (new Date(createdAt) > new Date(r.lastMissedAt)) {
      r.lastMissedAt = createdAt;
    }
    return r;
  };

  for (const a of params.attempts) {
    if (a.correct) continue;
    const r = touch(a.unitId, a.createdAt);
    r.missCount += 1;
    if (a.confidence === 'sure') r.sureWrongCount += 1;
    r.sources.add(a.mode === 'diagnostic' ? 'Diagnostic' : 'Recall');
    if (a.reason) r.reasons.add(a.reason);
  }

  for (const m of params.externalMisses) {
    if (!m.unitId) continue;
    const r = touch(m.unitId, m.createdAt);
    r.missCount += 1;
    r.sources.add(m.sourceLabel);
    if (m.reason) r.reasons.add(m.reason);
  }

  const output: MistakeSummaryRow[] = [];
  for (const [unitId, r] of rows.entries()) {
    const concept = conceptMap.get(unitId);
    if (!concept) continue;
    const srsRec = params.srs[unitId];
    const arm = params.profile.pilotTestCompleted
      ? 'SYSTEM'
      : params.arms[unitId] ?? 'SYSTEM';
    output.push({
      unitId,
      slug: concept.slug,
      title: concept.title,
      subject: concept.subject,
      missCount: r.missCount,
      sureWrongCount: r.sureWrongCount,
      sources: Array.from(r.sources),
      lastMissedAt: r.lastMissedAt,
      status: srsRec?.status ?? 'learning',
      arm,
      releaseDate: params.profile.pilotReleaseDate,
      reasons: Array.from(r.reasons),
    });
  }

  output.sort(
    (a, b) =>
      b.sureWrongCount - a.sureWrongCount ||
      b.missCount - a.missCount ||
      new Date(b.lastMissedAt).getTime() - new Date(a.lastMissedAt).getTime()
  );
  return output;
}

export function buildProgressMetrics(params: {
  concepts: RecallConceptNote[];
  attempts: AttemptRecord[];
  externalMisses: ExternalMissRecord[];
  srs: Record<string, ConceptSrsRecord>;
  profile: StudentProfile;
  now?: Date;
}): ProgressMetrics {
  const now = params.now ?? new Date();
  const conceptMap = new Map(params.concepts.map((c) => [c.unitId, c]));

  // Missed concepts set
  const missedUnits = new Set<string>();
  for (const a of params.attempts) {
    if (!a.correct) missedUnits.add(a.unitId);
  }
  for (const m of params.externalMisses) {
    if (m.unitId) missedUnits.add(m.unitId);
  }

  let conceptsFixed = 0;
  for (const unitId of missedUnits) {
    if (params.srs[unitId]?.status === 'stable') conceptsFixed += 1;
  }

  // Delayed recall (>= 14 days from first miss of that unit)
  const firstMissByUnit = new Map<string, number>();
  for (const a of params.attempts) {
    if (!a.correct) {
      const t = new Date(a.createdAt).getTime();
      const prev = firstMissByUnit.get(a.unitId);
      if (prev === undefined || t < prev) firstMissByUnit.set(a.unitId, t);
    }
  }
  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
  const delayedAttempts = params.attempts.filter((a) => {
    const first = firstMissByUnit.get(a.unitId);
    if (first === undefined) return false;
    return new Date(a.createdAt).getTime() - first >= FOURTEEN_DAYS_MS;
  });
  const delayedRecallN = delayedAttempts.length;
  const delayedRecallAccuracy =
    delayedRecallN >= 20
      ? Math.round(
          (delayedAttempts.filter((a) => a.correct).length / delayedRecallN) * 100
        )
      : null;

  // Calibration across all attempts (n >= 30 threshold)
  const calcBucket = (level: 'sure' | 'unsure' | 'guess') => {
    const list = params.attempts.filter((a) => a.confidence === level);
    const n = list.length;
    const accuracy =
      n > 0 ? Math.round((list.filter((a) => a.correct).length / n) * 100) : 0;
    return { accuracy, n };
  };
  const totalN = params.attempts.length;

  // Repeat misses this week vs last week
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const weekStart = now.getTime() - SEVEN_DAYS_MS;
  const prevWeekStart = now.getTime() - 2 * SEVEN_DAYS_MS;
  const seenUnitsBefore = new Set<string>();
  let repeatMissesThisWeek = 0;
  let repeatMissesLastWeek = 0;

  const sortedAttempts = [...params.attempts].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  for (const a of sortedAttempts) {
    const t = new Date(a.createdAt).getTime();
    if (!a.correct && seenUnitsBefore.has(a.unitId)) {
      if (t >= weekStart) repeatMissesThisWeek += 1;
      else if (t >= prevWeekStart) repeatMissesLastWeek += 1;
    }
    if (!a.correct) seenUnitsBefore.add(a.unitId);
  }

  // 14-day Time vs Plan series
  const dailyTimeSeries: ProgressMetrics['dailyTimeSeries'] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const d = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const dayMs = params.attempts
      .filter((a) => a.createdAt.slice(0, 10) === key)
      .reduce((sum, a) => sum + a.latencyMs, 0);
    dailyTimeSeries.push({
      date: key,
      label,
      doneMinutes: Math.round(dayMs / 60000),
      plannedMinutes: params.profile.dailyMinutes,
    });
  }

  // Confusion pairs
  const pairCounts = new Map<string, { unitIdA: string; unitIdB: string; count: number }>();
  let totalReasonedMisses = 0;
  for (const a of params.attempts) {
    if (!a.correct && a.reason) totalReasonedMisses += 1;
    if (a.reason === 'confused' && a.confusedWithUnitId && a.confusedWithUnitId !== a.unitId) {
      const [uA, uB] = [a.unitId, a.confusedWithUnitId].sort();
      const k = `${uA}::${uB}`;
      const prev = pairCounts.get(k);
      if (prev) prev.count += 1;
      else pairCounts.set(k, { unitIdA: uA, unitIdB: uB, count: 1 });
    }
  }
  for (const m of params.externalMisses) {
    if (m.reason) totalReasonedMisses += 1;
    if (m.unitId && m.reason === 'confused' && m.confusedWithUnitId && m.confusedWithUnitId !== m.unitId) {
      const [uA, uB] = [m.unitId, m.confusedWithUnitId].sort();
      const k = `${uA}::${uB}`;
      const prev = pairCounts.get(k);
      if (prev) prev.count += 1;
      else pairCounts.set(k, { unitIdA: uA, unitIdB: uB, count: 1 });
    }
  }

  const confusionPairs: ConfusionPair[] = Array.from(pairCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)
    .map((p) => ({
      unitIdA: p.unitIdA,
      titleA: conceptMap.get(p.unitIdA)?.title ?? p.unitIdA,
      unitIdB: p.unitIdB,
      titleB: conceptMap.get(p.unitIdB)?.title ?? p.unitIdB,
      count: p.count,
    }));

  return {
    conceptsFixed,
    totalMissedConcepts: missedUnits.size,
    delayedRecallAccuracy,
    delayedRecallN,
    calibration: {
      ready: totalN >= 30,
      totalN,
      sure: calcBucket('sure'),
      unsure: calcBucket('unsure'),
      guess: calcBucket('guess'),
    },
    repeatMissesThisWeek,
    repeatMissesLastWeek,
    dailyTimeSeries,
    confusionPairs,
    totalReasonedMisses,
  };
}
