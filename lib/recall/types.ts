export type SubjectArea =
  | 'Anatomy'
  | 'Physiology'
  | 'Pathology'
  | 'Pharmacology'
  | 'Medicine';

export type RiskTier = 'A' | 'B' | 'C';

export type QuestionSlot = 'diagnostic' | 'practice' | 'holdout';

export type ConfidenceLevel = 'sure' | 'unsure' | 'guess';

export type MissReason =
  | 'didnt_know'
  | 'confused'
  | 'misread'
  | 'forgot'
  | 'guessed';

export type ConceptStatus = 'unseen' | 'learning' | 'recovering' | 'stable';

export type PilotArm = 'SYSTEM' | 'CONTROL' | 'UNASSIGNED';

export type ThemeMode = 'system' | 'light' | 'dark';
export type TextScale = 'sm' | 'md' | 'lg';
export type ExamTarget = 'NEET PG' | 'INI-CET' | 'Both';
export type StudyStage = 'Final year' | 'Intern' | 'Post-intern' | 'Repeat attempt';

export interface SourceAnchor {
  label: string;
  url: string;
  locator: string;
  checkedOn: string;
}

export interface QuestionOption {
  text: string;
  rationale: string;
}

export interface RecallQuestion {
  id: string;
  unitId: string;
  conceptSlug: string;
  slot: QuestionSlot;
  tier: RiskTier;
  subject: SubjectArea;
  title: string;
  stem: string;
  options: QuestionOption[];
  answer: 'A' | 'B' | 'C' | 'D';
  answerIndex: number;
  anchors: SourceAnchor[];
  version: string;
  reviewers: string[];
  reviewedAt: string;
  quarantined?: boolean;
  moduleKey?: string;
  moduleLabel?: string;
  reviewState?: string;
}

export interface RecallConceptNote {
  id: string;
  unitId: string;
  slug: string;
  title: string;
  subject: SubjectArea;
  tier: RiskTier;
  prerequisites: string[];
  related: string[];
  synonyms: string[];
  coreIdea: string;
  keyDistinctions: string[];
  examTrap: string;
  thenVsNow?: {
    examConvention: string;
    currentGuidance: string;
    dated: string;
  };
  fullNote: string;
  anchors: SourceAnchor[];
  version: string;
  reviewers: string[];
  reviewedAt: string;
  moduleKey?: string;
  moduleLabel?: string;
  reviewState?: string;
}

export interface ExpansionModuleSummary {
  key: string;
  label: string;
  conceptCount: number;
  questionCount: number;
  attemptedCount?: number;
}

export interface ExpansionBankSummary {
  state: string;
  humanClinicianClearances: number;
  totalConcepts: number;
  totalQuestions: number;
  moduleCount: number;
  modules: ExpansionModuleSummary[];
}

export interface FsrsCardState {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review?: string;
}

export interface ConceptSrsRecord {
  unitId: string;
  card: FsrsCardState;
  dueAt: string;
  provisional: boolean;
  consecutiveSureCorrect: number;
  firstSureCorrectAt?: string;
  lastSureCorrectAt?: string;
  lastOutcome?: 'correct' | 'wrong';
  lastConfidence?: ConfidenceLevel;
  lastReviewedAt?: string;
  status: ConceptStatus;
}

export interface AttemptRecord {
  id: string;
  questionId: string;
  unitId: string;
  chosenIndex: number;
  correct: boolean;
  confidence: ConfidenceLevel;
  latencyMs: number;
  mode: 'today' | 'practice' | 'diagnostic' | 'holdout';
  reason?: MissReason;
  confusedWithUnitId?: string;
  createdAt: string;
}

export interface ExternalMissRecord {
  id: string;
  unitId: string | null;
  customTopic?: string;
  sourceLabel: string;
  sessionTag?: string;
  reason?: MissReason;
  confusedWithUnitId?: string;
  privateNote?: string;
  secondsToSave?: number;
  createdAt: string;
}

export interface StudentProfile {
  name: string;
  email: string;
  examTarget: ExamTarget;
  examDate: string | null;
  stage: StudyStage;
  dailyMinutes: 10 | 20 | 30 | 45;
  resourcesUsed: string[];
  consents: {
    core: boolean;
    pilotResearch: boolean;
    aiProcessing: boolean;
    updatedAt: string;
  };
  onboardingCompleted: boolean;
  onboardingStep: number;
  diagnosticCompleted: boolean;
  diagnosticAnsweredIds: string[];
  pilotStartDate: string;
  pilotReleaseDate: string;
  pilotTestCompleted: boolean;
  pilotSusScore?: number;
  theme: ThemeMode;
  textScale: TextScale;
  bookmarks: string[];
}

export type ReportType =
  | 'answer_wrong'
  | 'explanation_unclear'
  | 'outdated'
  | 'typo'
  | 'other';

export interface ContentReport {
  id: string;
  itemId: string;
  unitId: string;
  type: ReportType;
  text: string;
  suggestedSource?: string;
  status: 'received' | 'under_review' | 'fixed' | 'no_change';
  resolutionNote?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface TodayQueueItem {
  unitId: string;
  conceptSlug: string;
  conceptTitle: string;
  subject: SubjectArea;
  group: 'due' | 'new_miss' | 'sure_wrong';
  reasonText: string;
  estimatedMinutes: number;
  questionId: string | null;
  isNoteRecall: boolean;
  provisional: boolean;
  retrievability: number;
}

export interface TodayPlan {
  dateLabel: string;
  dailyMinutes: number;
  estimatedMinutes: number;
  isEstimateDefault: boolean;
  totalDueCount: number;
  overflowCount: number;
  items: TodayQueueItem[];
  heldBackCount: number;
  nextRecallLabel: string;
}

export interface ConfusionPair {
  unitIdA: string;
  titleA: string;
  unitIdB: string;
  titleB: string;
  count: number;
}

export interface MistakeSummaryRow {
  unitId: string;
  slug: string;
  title: string;
  subject: SubjectArea;
  missCount: number;
  sureWrongCount: number;
  sources: string[];
  lastMissedAt: string;
  status: ConceptStatus;
  arm: PilotArm;
  releaseDate: string;
  reasons: MissReason[];
}

export interface ProgressMetrics {
  conceptsFixed: number;
  totalMissedConcepts: number;
  delayedRecallAccuracy: number | null;
  delayedRecallN: number;
  calibration: {
    ready: boolean;
    totalN: number;
    sure: { accuracy: number; n: number };
    unsure: { accuracy: number; n: number };
    guess: { accuracy: number; n: number };
  };
  repeatMissesThisWeek: number;
  repeatMissesLastWeek: number;
  dailyTimeSeries: Array<{
    date: string;
    label: string;
    doneMinutes: number;
    plannedMinutes: number;
  }>;
  confusionPairs: ConfusionPair[];
  totalReasonedMisses: number;
}

export interface ReviewDecisionRecord {
  id: string;
  itemId: string;
  unitId: string;
  reviewerName: string;
  role: 'reviewer' | 'lead';
  decision: 'approve' | 'request_changes' | 'reject';
  checklist: Record<string, string>;
  comment?: string;
  secondsSpent: number;
  createdAt: string;
}

export interface ReleaseRecord {
  id: string;
  version: string;
  status: 'active' | 'archived' | 'draft';
  approvedBy: string;
  itemCount: number;
  noteCount: number;
  questionCount: number;
  createdAt: string;
  notes: string;
}

export interface RecallBootstrapPayload {
  profile: StudentProfile;
  concepts: RecallConceptNote[];
  expansionConcepts?: RecallConceptNote[];
  expansionSummary?: ExpansionBankSummary;
  todayPlan: TodayPlan;
  mistakes: MistakeSummaryRow[];
  progress: ProgressMetrics;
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
