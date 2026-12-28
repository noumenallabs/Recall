import type { ConceptRow, SubjectScore } from './traps';
import type { AnkiExportItem } from './anki-export';

export type ExamType = 'neet-pg' | 'ini-cet';

export interface BlindSpotsSummary {
  count: number;
  subjects: { subject: string; count: number }[];
}

export interface AnalyzeCalibrationInput {
  subjects: readonly SubjectScore[];
  blindSpots: BlindSpotsSummary;
  totalAnswered: number;
}

export interface SubjectCalibration {
  subject: string;
  answered: number;
  correct: number;
  accuracyPct: number;
  sureWrongCount: number;
  estimatedOverconfidencePct: number;
}

export interface CalibrationAnalysis {
  totalAnswered: number;
  totalSureWrong: number;
  overallOverconfidencePct: number;
  hasAlert: boolean;
  calibrationSummary: string;
  topOverconfidentSubjects: SubjectCalibration[];
  bySubject: SubjectCalibration[];
}

export interface NegativeMarkingSimulation {
  exam: ExamType;
  wrongCount: number;
  penaltyPerWrong: number;
  marksLostVsSkip: number;
  potentialSwingVsRight: number;
}

export function analyzeCalibration(input?: AnalyzeCalibrationInput): CalibrationAnalysis;

export function simulateNegativeMarking(
  sureWrongCount: number,
  exam?: ExamType
): NegativeMarkingSimulation;

export function buildAnkiTsv(concepts?: readonly (ConceptRow | AnkiExportItem)[]): string;
