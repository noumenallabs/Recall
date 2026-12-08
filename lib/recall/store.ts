import fs from 'node:fs';
import path from 'node:path';
import { getContentBank, getExpansionContentBank } from './content-bank.ts';
import { applyFsrsReview, createInitialSrsRecord } from './fsrs.ts';
import {
  assignPilotArms,
  buildMistakesList,
  buildProgressMetrics,
  buildTodayPlan,
} from './scheduler.ts';
import type {
  AttemptRecord,
  ConceptSrsRecord,
  ContentReport,
  ExternalMissRecord,
  PilotArm,
  RecallBootstrapPayload,
  ReleaseRecord,
  ReviewDecisionRecord,
  StudentProfile,
} from './types';

export interface PersistedRecallState {
  profile: StudentProfile;
  attempts: AttemptRecord[];
  externalMisses: ExternalMissRecord[];
  srs: Record<string, ConceptSrsRecord>;
  arms: Record<string, PilotArm>;
  reports: ContentReport[];
  reviews: ReviewDecisionRecord[];
  releases: ReleaseRecord[];
  quarantinedItemIds: string[];
  plantedItemIds: string[];
}

const DATA_DIR = path.join(process.cwd(), '.recall-data');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

function daysAgo(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

function createFreshState(now = new Date()): PersistedRecallState {
  const releaseDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  return {
    profile: {
      name: 'Dr. Ananya Rao',
      email: 'ananya.rao@recall-pilot.local',
      examTarget: 'Both',
      examDate: '2027-05-16',
      stage: 'Intern',
      dailyMinutes: 20,
      resourcesUsed: ['Marrow', 'PrepLadder', 'Anki', 'Textbooks'],
      consents: {
        core: true,
        pilotResearch: true,
        aiProcessing: false,
        updatedAt: now.toISOString(),
      },
      onboardingCompleted: false,
      onboardingStep: 1,
      diagnosticCompleted: false,
      diagnosticAnsweredIds: [],
      pilotStartDate: now.toISOString().slice(0, 10),
      pilotReleaseDate: releaseDate.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
      }),
      pilotTestCompleted: false,
      theme: 'system',
      textScale: 'md',
      bookmarks: [],
    },
    attempts: [],
    externalMisses: [],
    srs: {},
    arms: {},
    reports: [],
    reviews: [],
    releases: [
      {
        id: 'rel-r1-0',
        version: 'R1.0-cv-pilot',
        status: 'active',
        approvedBy: 'Dr. K. Subramanian (Medical Lead)',
        itemCount: 249,
        noteCount: 50,
        questionCount: 199,
        createdAt: daysAgo(14, now).toISOString(),
        notes: 'Initial Cardiovascular Pilot release (CV01–CV50; holdouts isolated).',
      },
    ],
    quarantinedItemIds: [],
    plantedItemIds: ['CV08-Q2', 'CV19-Q4', 'CV33-Q2'],
  };
}

function createSeededState(now = new Date()): PersistedRecallState {
  const bank = getContentBank();
  const base = createFreshState(now);
  base.profile.onboardingCompleted = true;
  base.profile.onboardingStep = 7;
  base.profile.diagnosticCompleted = true;
  base.profile.pilotStartDate = daysAgo(16, now).toISOString().slice(0, 10);
  base.profile.pilotReleaseDate = '12 Jan';
  base.profile.bookmarks = ['CV17-N', 'CV43-Q2', 'CV46-N'];

  // 18 missed concepts from diagnostic -> deterministic balanced split (9 SYSTEM, 9 CONTROL)
  const missedUnits = [
    'CV03', 'CV06', 'CV07', 'CV09', 'CV12', 'CV14',
    'CV16', 'CV17', 'CV18', 'CV19', 'CV24', 'CV26',
    'CV32', 'CV33', 'CV35', 'CV41', 'CV43', 'CV46',
  ];
  const arms = assignPilotArms(missedUnits, {}, 20261207);
  base.arms = arms;

  const systemUnits = missedUnits.filter((u) => arms[u] === 'SYSTEM');
  const controlUnits = missedUnits.filter((u) => arms[u] === 'CONTROL');

  const attempts: AttemptRecord[] = [];
  const srs: Record<string, ConceptSrsRecord> = {};
  let attemptCounter = 1;

  const addAttempt = (
    unitId: string,
    slotPref: 'diagnostic' | 'practice',
    correct: boolean,
    confidence: 'sure' | 'unsure' | 'guess',
    at: Date,
    latencyMs: number,
    mode: 'diagnostic' | 'today' | 'practice',
    reason?: AttemptRecord['reason'],
    confusedWithUnitId?: string
  ) => {
    const qs = (bank.questionsByUnit.get(unitId) ?? []).filter(
      (q) => q.slot === slotPref
    );
    const q = qs[attemptCounter % Math.max(1, qs.length)] ?? bank.questionsByUnit.get(unitId)?.[0];
    if (!q) return;
    const chosenIndex = correct ? q.answerIndex : (q.answerIndex + 1) % 4;
    attempts.push({
      id: `att-${attemptCounter++}`,
      questionId: q.id,
      unitId,
      chosenIndex,
      correct,
      confidence,
      latencyMs,
      mode,
      reason,
      confusedWithUnitId,
      createdAt: at.toISOString(),
    });
    if (arms[unitId] !== 'CONTROL') {
      const { record } = applyFsrsReview(srs[unitId], unitId, correct, confidence, at);
      srs[unitId] = record;
    }
  };

  // Seed diagnostic baseline 16 days ago
  for (const unitId of missedUnits) {
    addAttempt(
      unitId,
      'diagnostic',
      false,
      unitId === systemUnits[0] || unitId === systemUnits[1] ? 'sure' : 'unsure',
      daysAgo(16, now),
      58000,
      'diagnostic',
      unitId === systemUnits[0] ? 'confused' : 'didnt_know',
      unitId === systemUnits[0] ? 'CV07' : undefined
    );
  }
  // Also some correct diagnostic items for realistic calibration denominator (n >= 30)
  const correctDiagUnits = ['CV01', 'CV02', 'CV04', 'CV05', 'CV08', 'CV10', 'CV11', 'CV13', 'CV15', 'CV20'];
  for (let i = 0; i < correctDiagUnits.length; i++) {
    const u = correctDiagUnits[i];
    const conf: 'sure' | 'unsure' | 'guess' = i < 6 ? 'sure' : i < 8 ? 'unsure' : 'guess';
    addAttempt(u, 'diagnostic', true, conf, daysAgo(16, now), 42000 + i * 3000, 'diagnostic');
  }

  // Seed 14 days of realistic revision activity on SYSTEM units
  // 3 concepts reach 'stable' (2 consecutive sure+correct >= 7 days apart)
  for (let idx = 0; idx < Math.min(3, systemUnits.length); idx++) {
    const u = systemUnits[idx];
    addAttempt(u, 'practice', true, 'sure', daysAgo(12 - idx, now), 46000, 'today');
    addAttempt(u, 'practice', true, 'sure', daysAgo(2, now), 39000, 'today');
  }

  // Remaining SYSTEM units: mix of due, provisional guess, and sure-but-wrong
  for (let idx = 3; idx < systemUnits.length; idx++) {
    const u = systemUnits[idx];
    if (idx % 3 === 0) {
      // Sure but wrong twice -> top priority
      addAttempt(u, 'practice', false, 'sure', daysAgo(6, now), 51000, 'today', 'confused', systemUnits[(idx + 1) % systemUnits.length]);
      addAttempt(u, 'practice', false, 'sure', daysAgo(2, now), 48000, 'today', 'confused', systemUnits[(idx + 1) % systemUnits.length]);
    } else if (idx % 3 === 1) {
      // Correct but guessed -> provisional, due now!
      addAttempt(u, 'practice', true, 'guess', daysAgo(3, now), 63000, 'today', 'guessed');
    } else {
      // Wrong -> due now
      addAttempt(u, 'practice', false, 'unsure', daysAgo(5, now), 55000, 'today', 'forgot');
    }
    // Force due in the past so Today queue is immediately rich
    if (srs[u]) {
      srs[u].dueAt = daysAgo(1, now).toISOString();
      srs[u].card.due = daysAgo(1, now).toISOString();
    }
  }

  // Add recent daily activity across the last 13 days for the 14-day Time vs Plan chart
  for (let d = 13; d >= 1; d--) {
    const u = correctDiagUnits[d % correctDiagUnits.length];
    const isCorrect = d % 4 !== 0;
    const conf: 'sure' | 'unsure' | 'guess' = isCorrect ? (d % 3 === 0 ? 'unsure' : 'sure') : 'sure';
    addAttempt(u, 'practice', isCorrect, conf, daysAgo(d, now), 95000 + (d % 5) * 28000, 'practice', isCorrect ? undefined : 'misread');
  }

  // Seed external misses (from Marrow GT 12, PrepLadder QBank, Anki)
  const externalMisses: ExternalMissRecord[] = [
    {
      id: 'miss-1',
      unitId: 'CV43',
      sourceLabel: 'Marrow',
      sessionTag: 'Marrow GT 12',
      reason: 'confused',
      confusedWithUnitId: 'CV44',
      privateNote: 'Mixed up delta wave pre-excitation with bundle branch widening under time pressure.',
      secondsToSave: 6.4,
      createdAt: daysAgo(1, now).toISOString(),
    },
    {
      id: 'miss-2',
      unitId: 'CV17',
      sourceLabel: 'Marrow',
      sessionTag: 'Marrow GT 12',
      reason: 'forgot',
      privateNote: 'Forgot revised Starling glycocalyx rule — steady state is filtration + lymphatics.',
      secondsToSave: 7.2,
      createdAt: daysAgo(1, now).toISOString(),
    },
    {
      id: 'miss-3',
      unitId: 'CV33',
      sourceLabel: 'PrepLadder',
      sessionTag: 'Pharma Mini Test 4',
      reason: 'confused',
      confusedWithUnitId: 'CV32',
      privateNote: 'Confused NKCC2 loop site with NCC distal convoluted tubule.',
      secondsToSave: 5.8,
      createdAt: daysAgo(2, now).toISOString(),
    },
    {
      id: 'miss-4',
      unitId: 'CV46',
      sourceLabel: 'Anki',
      sessionTag: 'Cardio Deck',
      reason: 'misread',
      privateNote: 'Missed pulsus paradoxus pressure-drop definition.',
      secondsToSave: 8.1,
      createdAt: daysAgo(2, now).toISOString(),
    },
    {
      id: 'miss-5',
      unitId: controlUnits[0] ?? 'CV26',
      sourceLabel: 'Marrow',
      sessionTag: 'Marrow GT 12',
      reason: 'didnt_know',
      privateNote: 'Held back for pilot comparison — reviewing in textbook.',
      secondsToSave: 6.9,
      createdAt: daysAgo(1, now).toISOString(),
    },
  ];

  // Ensure external misses on SYSTEM units that aren't in SRS yet are ready
  for (const m of externalMisses) {
    if (m.unitId && arms[m.unitId] !== 'CONTROL' && !srs[m.unitId]) {
      const rec = createInitialSrsRecord(m.unitId, new Date(m.createdAt));
      rec.status = 'learning';
      srs[m.unitId] = rec;
    }
  }

  base.attempts = attempts;
  base.externalMisses = externalMisses;
  base.srs = srs;
  base.profile.diagnosticAnsweredIds = [
    ...missedUnits,
    ...correctDiagUnits,
  ].map((u) => `${u}-Q1`);

  // Seed realistic reports, reviews, quarantine
  base.reports = [
    {
      id: 'rep-1',
      itemId: 'CV08-Q2',
      unitId: 'CV08',
      type: 'explanation_unclear',
      text: 'Specify explicitly that 1/3 pulse pressure assumes resting heart rate.',
      suggestedSource: 'OpenStax A&P 2e §20.2',
      status: 'fixed',
      resolutionNote: 'Added explicit resting-rate qualifier to stem and rationale in v1.2.',
      createdAt: daysAgo(5, now).toISOString(),
      resolvedAt: daysAgo(4, now).toISOString(),
    },
    {
      id: 'rep-2',
      itemId: 'CV17-Q4',
      unitId: 'CV17',
      type: 'outdated',
      text: 'Classic venous-end reabsorption diagram still appears in older coaching notes — helpful to contrast.',
      status: 'under_review',
      createdAt: daysAgo(1, now).toISOString(),
    },
  ];

  base.reviews = [
    {
      id: 'rev-1',
      itemId: 'CV01-Q1',
      unitId: 'CV01',
      reviewerName: 'Dr. A. Menon (MD Physiology)',
      role: 'reviewer',
      decision: 'approve',
      checklist: {
        key_correct: 'pass',
        distractors_valid: 'pass',
        stem_unambiguous: 'pass',
        rationales_complete: 'pass',
        sources_anchored: 'pass',
        clinically_current: 'pass',
        risk_tier_accurate: 'pass',
        exam_relevant: 'pass',
        no_protocol_leak: 'pass',
      },
      secondsSpent: 245,
      createdAt: daysAgo(10, now).toISOString(),
    },
    {
      id: 'rev-2',
      itemId: 'CV01-Q1',
      unitId: 'CV01',
      reviewerName: 'Dr. R. Kulkarni (MD Medicine)',
      role: 'reviewer',
      decision: 'approve',
      checklist: {
        key_correct: 'pass',
        distractors_valid: 'pass',
        stem_unambiguous: 'pass',
        rationales_complete: 'pass',
        sources_anchored: 'pass',
        clinically_current: 'pass',
        risk_tier_accurate: 'pass',
        exam_relevant: 'pass',
        no_protocol_leak: 'pass',
      },
      secondsSpent: 310,
      createdAt: daysAgo(9, now).toISOString(),
    },
    {
      id: 'rev-3',
      itemId: 'CV17-Q4',
      unitId: 'CV17',
      reviewerName: 'Dr. A. Menon (MD Physiology)',
      role: 'reviewer',
      decision: 'request_changes',
      checklist: {
        key_correct: 'pass',
        distractors_valid: 'pass',
        stem_unambiguous: 'issue',
        rationales_complete: 'pass',
        sources_anchored: 'pass',
        clinically_current: 'pass',
        risk_tier_accurate: 'pass',
        exam_relevant: 'pass',
        no_protocol_leak: 'pass',
      },
      comment: 'Clarify glycocalyx steady-state exception explicitly in distractor B.',
      secondsSpent: 380,
      createdAt: daysAgo(3, now).toISOString(),
    },
  ];

  base.quarantinedItemIds = ['CV17-Q4'];
  return base;
}

export function readState(): PersistedRecallState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      return JSON.parse(raw) as PersistedRecallState;
    }
  } catch {
    // fall back to seeded state
  }
  const seeded = createSeededState();
  writeState(seeded);
  return seeded;
}

export function writeState(state: PersistedRecallState): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmp, STATE_FILE);
}

export function resetState(mode: 'seeded' | 'fresh'): PersistedRecallState {
  const next = mode === 'fresh' ? createFreshState() : createSeededState();
  writeState(next);
  return next;
}

export function buildBootstrapPayload(
  state: PersistedRecallState,
  now = new Date()
): RecallBootstrapPayload {
  const bank = getContentBank();
  const expansion = getExpansionContentBank();
  const todayPlan = buildTodayPlan({
    profile: state.profile,
    concepts: bank.concepts,
    questions: bank.questions,
    srs: state.srs,
    attempts: state.attempts,
    externalMisses: state.externalMisses,
    arms: state.arms,
    quarantinedItemIds: state.quarantinedItemIds,
    now,
  });

  const mistakes = buildMistakesList({
    concepts: bank.concepts,
    attempts: state.attempts,
    externalMisses: state.externalMisses,
    srs: state.srs,
    arms: state.arms,
    profile: state.profile,
  });

  const progress = buildProgressMetrics({
    concepts: bank.concepts,
    attempts: state.attempts,
    externalMisses: state.externalMisses,
    srs: state.srs,
    profile: state.profile,
    now,
  });

  const attemptedQuestionIds = new Set(state.attempts.map((a) => a.questionId));
  const attemptedByModule = new Map<string, number>();
  for (const q of expansion.questions) {
    if (q.moduleKey && attemptedQuestionIds.has(q.id)) {
      attemptedByModule.set(q.moduleKey, (attemptedByModule.get(q.moduleKey) ?? 0) + 1);
    }
  }
  const modulesWithProgress = expansion.modules.map((m) => ({
    ...m,
    attemptedCount: attemptedByModule.get(m.key) ?? 0,
  }));

  return {
    profile: state.profile,
    concepts: bank.concepts,
    expansionConcepts: expansion.concepts,
    expansionSummary: {
      state: expansion.state,
      humanClinicianClearances: expansion.humanClinicianClearances,
      totalConcepts: expansion.concepts.length,
      totalQuestions: expansion.questions.length,
      moduleCount: expansion.modules.length,
      modules: modulesWithProgress,
    },
    todayPlan,
    mistakes,
    progress,
    attempts: state.attempts,
    externalMisses: state.externalMisses,
    srs: state.srs,
    arms: state.arms,
    reports: state.reports,
    reviews: state.reviews,
    releases: state.releases,
    quarantinedItemIds: state.quarantinedItemIds,
    plantedItemIds: state.plantedItemIds,
  };
}
