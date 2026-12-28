import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCalibration,
  simulateNegativeMarking,
  buildAnkiTsv,
} from '../lib/calibration.mjs';

describe('analyzeCalibration', () => {
  it('handles empty inputs cleanly without alerts', () => {
    const result = analyzeCalibration({
      subjects: [],
      blindSpots: { count: 0, subjects: [] },
      totalAnswered: 0,
    });

    assert.equal(result.totalAnswered, 0);
    assert.equal(result.totalSureWrong, 0);
    assert.equal(result.overallOverconfidencePct, 0);
    assert.equal(result.hasAlert, false);
    assert.deepEqual(result.topOverconfidentSubjects, []);
    assert.deepEqual(result.bySubject, []);
    assert.match(result.calibrationSummary, /confidence tags/i);
  });

  it('reports well-calibrated state when answers exist with zero blind spots', () => {
    const result = analyzeCalibration({
      subjects: [
        { subject: 'Anatomy', answered: 20, correct: 16 },
        { subject: 'Pathology', answered: 10, correct: 9 },
      ],
      blindSpots: { count: 0, subjects: [] },
      totalAnswered: 30,
    });

    assert.equal(result.hasAlert, false);
    assert.equal(result.totalSureWrong, 0);
    assert.equal(result.overallOverconfidencePct, 0);
    assert.deepEqual(result.topOverconfidentSubjects, []);
    assert.equal(result.bySubject.length, 2);
    assert.match(result.calibrationSummary, /No confident errors open right now/);
    assert.doesNotMatch(result.calibrationSummary, /calibrated/i);
  });

  it('computes per-subject overconfidence and sorts top subjects descending by sureWrongCount', () => {
    const result = analyzeCalibration({
      subjects: [
        { subject: 'Pharmacology', answered: 20, correct: 12 },
        { subject: 'Pathology', answered: 25, correct: 18 },
        { subject: 'Medicine', answered: 15, correct: 14 },
      ],
      blindSpots: {
        count: 9,
        subjects: [
          { subject: 'Pathology', count: 3 },
          { subject: 'Pharmacology', count: 5 },
          { subject: 'Microbiology', count: 1 },
        ],
      },
      totalAnswered: 60,
    });

    assert.equal(result.hasAlert, true);
    assert.equal(result.totalSureWrong, 9);
    assert.equal(result.overallOverconfidencePct, 15);
    assert.equal(result.topOverconfidentSubjects.length, 3);
    assert.deepEqual(
      result.topOverconfidentSubjects.map((s) => s.subject),
      ['Pharmacology', 'Pathology', 'Microbiology']
    );

    const pharma = result.topOverconfidentSubjects[0];
    assert.equal(pharma.sureWrongCount, 5);
    assert.equal(pharma.estimatedOverconfidencePct, 25);
    assert.equal(pharma.accuracyPct, 60);

    const micro = result.topOverconfidentSubjects[2];
    assert.equal(micro.answered, 0);
    assert.equal(micro.sureWrongCount, 1);
    assert.equal(micro.estimatedOverconfidencePct, 0);

    assert.match(result.calibrationSummary, /9 confident errors/);
    assert.match(result.calibrationSummary, /Pharmacology \(5\)/);
    assert.match(result.calibrationSummary, /Pathology \(3\)/);
  });
});

describe('simulateNegativeMarking', () => {
  it('simulates NEET-PG (+4 / -1) by default', () => {
    const result = simulateNegativeMarking(6);

    assert.deepEqual(result, {
      exam: 'neet-pg',
      wrongCount: 6,
      penaltyPerWrong: -1,
      marksLostVsSkip: 6,
      potentialSwingVsRight: 30,
    });
  });

  it('simulates INI-CET (+1 / -1/3) with 2-decimal rounding', () => {
    assert.deepEqual(simulateNegativeMarking(1, 'ini-cet'), {
      exam: 'ini-cet',
      wrongCount: 1,
      penaltyPerWrong: -0.33,
      marksLostVsSkip: 0.33,
      potentialSwingVsRight: 1.33,
    });

    assert.deepEqual(simulateNegativeMarking(3, 'ini-cet'), {
      exam: 'ini-cet',
      wrongCount: 3,
      penaltyPerWrong: -0.33,
      marksLostVsSkip: 1,
      potentialSwingVsRight: 4,
    });

    assert.deepEqual(simulateNegativeMarking(5, 'ini-cet'), {
      exam: 'ini-cet',
      wrongCount: 5,
      penaltyPerWrong: -0.33,
      marksLostVsSkip: 1.67,
      potentialSwingVsRight: 6.67,
    });
  });

  it('clamps negative counts to 0 and rejects unsupported exams', () => {
    assert.deepEqual(simulateNegativeMarking(-4, 'neet-pg'), {
      exam: 'neet-pg',
      wrongCount: 0,
      penaltyPerWrong: -1,
      marksLostVsSkip: 0,
      potentialSwingVsRight: 0,
    });

    assert.throws(() => simulateNegativeMarking(2, 'usmle'), RangeError);
  });
});

describe('buildAnkiTsv', () => {
  it('returns Anki headers when given an empty concept list', () => {
    const tsv = buildAnkiTsv([]);
    assert.equal(tsv, '#separator:tab\n#html:false\n#tags column:3');
  });

  it('escapes tabs and newlines and formats valid Anki tags', () => {
    const tsv = buildAnkiTsv([
      {
        conceptId: 'c1',
        title: 'Beta-blockers\tin\nAsthma\r\nContraindication',
        subject: 'General Pharmacology & Therapeutics',
        timesLogged: 3,
        firstLoggedAt: '2026-10-01T10:00:00Z',
        clearedAt: null,
        studyable: true,
        sureCorrect: 1,
      },
      {
        conceptId: 'c2',
        title: 'Nephrotic vs Nephritic Syndrome',
        subject: 'Pathology',
        timesLogged: 2,
        firstLoggedAt: '2026-10-02T10:00:00Z',
        clearedAt: '2026-11-01T12:00:00Z',
        studyable: true,
        sureCorrect: 4,
      },
    ]);

    const lines = tsv.split('\n');
    assert.equal(lines.length, 5);
    assert.equal(lines[0], '#separator:tab');
    assert.equal(lines[1], '#html:false');
    assert.equal(lines[2], '#tags column:3');

    const row1Cols = lines[3].split('\t');
    assert.equal(row1Cols.length, 3);
    assert.equal(row1Cols[0], 'Beta-blockers in Asthma Contraindication');
    assert.match(row1Cols[1], /Subject: General Pharmacology & Therapeutics/);
    assert.match(row1Cols[1], /Logged: 3x/);
    assert.match(row1Cols[1], /Status: Open trap/);
    assert.equal(
      row1Cols[2],
      'recall subject::general_pharmacology_therapeutics status::open_trap'
    );

    const row2Cols = lines[4].split('\t');
    assert.equal(row2Cols.length, 3);
    assert.equal(row2Cols[0], 'Nephrotic vs Nephritic Syndrome');
    assert.match(row2Cols[1], /Status: Cleared/);
    assert.equal(row2Cols[2], 'recall subject::pathology status::cleared');
  });

  it('formats QBank question cards with personal note, explanation, and source/bookmark tags', () => {
    const tsv = buildAnkiTsv([
      {
        kind: 'question',
        itemId: 'q-123',
        title: 'Digoxin toxicity',
        subject: 'Pharmacology',
        stem: '68-year-old woman on digoxin and furosemide presents with xanthopsia.',
        correctAnswer: 'Hypokalemia',
        explanation: 'Low K+ increases digoxin binding.',
        personalNote: 'Check K+ and Mg2+.',
        sources: ['confident_miss', 'saved', 'noted'],
        bookmarkTags: ['High-yield', 'Exam Eve'],
      },
    ]);

    const lines = tsv.split('\n');
    assert.equal(lines.length, 4);
    const cols = lines[3].split('\t');
    assert.equal(cols.length, 3);
    assert.match(cols[0], /Digoxin toxicity: 68-year-old woman/);
    assert.match(cols[1], /Answer: Hypokalemia/);
    assert.match(cols[1], /Takeaway: Low K\+ increases digoxin binding\./);
    assert.match(cols[1], /Note: Check K\+ and Mg2\+\./);
    assert.equal(
      cols[2],
      'recall subject::pharmacology source::confident_miss source::saved source::noted bookmark::high-yield bookmark::exam_eve',
    );
  });
});
