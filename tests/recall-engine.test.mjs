import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getContentBank,
  getExpansionContentBank,
  getQuestionsForMode,
  getUnifiedContentBank,
  searchConcepts,
} from '../lib/recall/content-bank.ts';
import { applyFsrsReview, mapOutcomeToGrade } from '../lib/recall/fsrs.ts';
import { assignPilotArms, buildTodayPlan } from '../lib/recall/scheduler.ts';
import { Rating } from 'ts-fsrs';

test('content bank loads all 50 CV concepts, 50 notes, and 250 questions with exact slot split', () => {
  const bank = getContentBank();
  assert.equal(bank.concepts.length, 50);
  assert.equal(bank.questions.length, 250);

  const diag = bank.questions.filter((q) => q.slot === 'diagnostic');
  const prac = bank.questions.filter((q) => q.slot === 'practice');
  const hold = bank.questions.filter((q) => q.slot === 'holdout');
  assert.equal(diag.length, 50);
  assert.equal(prac.length, 150);
  assert.equal(hold.length, 50);
});

test('holdout isolation: holdout questions never appear in practice or today modes', () => {
  const practiceQs = getQuestionsForMode({ mode: 'practice' });
  const todayQs = getQuestionsForMode({ mode: 'today' });
  const holdoutQs = getQuestionsForMode({ mode: 'holdout' });

  assert.equal(practiceQs.some((q) => q.slot === 'holdout'), false);
  assert.equal(todayQs.some((q) => q.slot === 'holdout'), false);
  assert.equal(holdoutQs.length, 50);
  assert.equal(holdoutQs.every((q) => q.slot === 'holdout'), true);

  // Direct question lookup for a holdout ID in practice mode must return empty
  const firstHoldoutId = holdoutQs[0].id;
  assert.equal(
    getQuestionsForMode({ mode: 'practice', questionId: firstHoldoutId }).length,
    0
  );
  assert.equal(
    getQuestionsForMode({ mode: 'holdout', questionId: firstHoldoutId }).length,
    1
  );
});

test('synonym search finds high-yield NEET PG clinical terms rapidly', () => {
  assert.equal(searchConcepts('WPW')[0]?.unitId, 'CV43');
  assert.equal(searchConcepts('Starling')[0]?.unitId, 'CV07');
  assert.equal(searchConcepts('MAP')[0]?.unitId, 'CV08');
  assert.equal(searchConcepts('LAD')[0]?.unitId, 'CV12');
  assert.equal(searchConcepts('foramen ovale')[0]?.unitId, 'CV14');
  assert.equal(searchConcepts('tamponade')[0]?.unitId, 'CV46');
});

test('FSRS v6 rating map enforces v3 rules: wrong->Again, correct+guess->Again+provisional, unsure->Hard, sure->Good', () => {
  assert.deepEqual(mapOutcomeToGrade(false, 'sure'), { grade: Rating.Again, provisional: false });
  assert.deepEqual(mapOutcomeToGrade(false, 'guess'), { grade: Rating.Again, provisional: false });
  assert.deepEqual(mapOutcomeToGrade(true, 'guess'), { grade: Rating.Again, provisional: true });
  assert.deepEqual(mapOutcomeToGrade(true, 'unsure'), { grade: Rating.Hard, provisional: false });
  assert.deepEqual(mapOutcomeToGrade(true, 'sure'), { grade: Rating.Good, provisional: false });
});

test('honest Stable status requires 2 consecutive correct+sure recalls at least 7 days apart', () => {
  const day0 = new Date('2026-12-01T10:00:00Z');
  const day3 = new Date('2026-12-04T10:00:00Z');
  const day9 = new Date('2026-12-10T10:00:00Z');

  const r1 = applyFsrsReview(undefined, 'CV01', true, 'sure', day0).record;
  assert.equal(r1.status, 'recovering');

  // 3 days apart -> still recovering, not stable
  const r2 = applyFsrsReview(r1, 'CV01', true, 'sure', day3).record;
  assert.equal(r2.status, 'recovering');

  // 9 days from first sure correct -> stable!
  const r3 = applyFsrsReview(r2, 'CV01', true, 'sure', day9).record;
  assert.equal(r3.status, 'stable');

  // Correct guess resets consecutiveSureCorrect and marks provisional
  const r4 = applyFsrsReview(r3, 'CV01', true, 'guess', day9).record;
  assert.equal(r4.provisional, true);
  assert.equal(r4.status, 'recovering');
  assert.equal(r4.consecutiveSureCorrect, 0);
});

test('block randomization produces balanced deterministic SYSTEM vs CONTROL split', () => {
  const units = ['CV01', 'CV02', 'CV03', 'CV04', 'CV05', 'CV06', 'CV07', 'CV08', 'CV09', 'CV10'];
  const armsA = assignPilotArms(units, {}, 42);
  const armsB = assignPilotArms(units, {}, 42);
  assert.deepEqual(armsA, armsB);

  const sysCount = Object.values(armsA).filter((a) => a === 'SYSTEM').length;
  const ctlCount = Object.values(armsA).filter((a) => a === 'CONTROL').length;
  assert.equal(sysCount, 5);
  assert.equal(ctlCount, 5);
});

test('Today queue excludes CONTROL concepts and caps items by dailyMinutes', () => {
  const bank = getContentBank();
  const now = new Date('2026-12-07T10:00:00Z');
  const past = new Date('2026-12-05T10:00:00Z');

  const srs = {
    CV01: applyFsrsReview(undefined, 'CV01', false, 'sure', past).record,
    CV02: applyFsrsReview(undefined, 'CV02', false, 'unsure', past).record,
    CV03: applyFsrsReview(undefined, 'CV03', false, 'unsure', past).record,
  };
  srs.CV01.dueAt = past.toISOString();
  srs.CV02.dueAt = past.toISOString();
  srs.CV03.dueAt = past.toISOString();

  const plan = buildTodayPlan({
    profile: {
      name: 'Test',
      email: 'test@local',
      examTarget: 'NEET PG',
      examDate: null,
      stage: 'Intern',
      dailyMinutes: 10,
      resourcesUsed: ['Marrow'],
      consents: { core: true, pilotResearch: true, aiProcessing: false, updatedAt: now.toISOString() },
      onboardingCompleted: true,
      onboardingStep: 7,
      diagnosticCompleted: true,
      diagnosticAnsweredIds: [],
      pilotStartDate: '2026-12-01',
      pilotReleaseDate: '12 Jan',
      pilotTestCompleted: false,
      theme: 'system',
      textScale: 'md',
      bookmarks: [],
    },
    concepts: bank.concepts,
    questions: bank.questions,
    srs,
    attempts: [],
    externalMisses: [],
    arms: { CV01: 'SYSTEM', CV02: 'CONTROL', CV03: 'SYSTEM' },
    quarantinedItemIds: [],
    now,
  });

  assert.equal(plan.heldBackCount, 1);
  assert.equal(plan.items.some((i) => i.unitId === 'CV02'), false);
  assert.equal(plan.items.length, 2);
});

test('unified expansion bank loads all 470 concepts and 6,317 MCQs with strict holdout isolation', () => {
  const exp = getExpansionContentBank();
  assert.equal(exp.state, 'LLM-APPROVED (AI REVIEWED)');
  assert.equal(exp.humanClinicianClearances, 0);
  assert.equal(exp.modules.length, 125);
  assert.equal(exp.concepts.length, 420);
  assert.equal(exp.questions.length, 6067);

  const unified = getUnifiedContentBank();
  assert.equal(unified.concepts.length, 470);
  assert.equal(unified.questions.length, 6317);
  assert.equal(unified.questionsById.size, 6317);

  const physTrack = getQuestionsForMode({
    mode: 'practice',
    includeExpansion: true,
    moduleKey: 'swarm-physiology',
    limit: 25,
  });
  assert.equal(physTrack.length, 25);
  assert.equal(physTrack.every((q) => q.subject === 'Physiology' && q.slot !== 'holdout'), true);

  const anatTrack = getQuestionsForMode({
    mode: 'practice',
    includeExpansion: true,
    moduleKey: 'swarm-anatomy-biochem',
    limit: 25,
  });
  assert.equal(anatTrack.length, 25);
  assert.equal(anatTrack.every((q) => q.slot !== 'holdout'), true);

  const allPractice = getQuestionsForMode({ mode: 'practice', includeExpansion: true });
  assert.equal(allPractice.some((q) => q.slot === 'holdout'), false);
  assert.equal(allPractice.length, 6317 - 50);
});
