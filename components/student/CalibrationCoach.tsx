'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { ConceptRow, SubjectScore } from '../../lib/traps';
import {
  analyzeCalibration,
  buildAnkiTsv,
  simulateNegativeMarking,
  type ExamType,
} from '../../lib/calibration';
import { CalibrationGauge, SubjectBulletBar } from '../svg/Charts';

export interface CalibrationCoachProps {
  subjects: SubjectScore[];
  blindSpots: { count: number; subjects: { subject: string; count: number }[] };
  totalAnswered: number;
  concepts?: ConceptRow[];
  exam?: 'neetpg' | 'inicet' | ExamType;
  showMarks?: boolean;
}

const EXAM_OPTIONS: ReadonlyArray<{ id: ExamType; label: string }> = [
  { id: 'neet-pg', label: 'NEET-PG (+4 / -1)' },
  { id: 'ini-cet', label: 'INI-CET (+1 / -⅓)' },
];

function toCalibrationExam(value?: 'neetpg' | 'inicet' | ExamType): ExamType {
  return value === 'inicet' || value === 'ini-cet' ? 'ini-cet' : 'neet-pg';
}

export function CalibrationCoach({
  subjects,
  blindSpots,
  totalAnswered,
  concepts = [],
  exam: savedExam = 'neet-pg',
  showMarks = true,
}: CalibrationCoachProps) {
  const defaultExam = toCalibrationExam(savedExam);
  const [examOverride, setExamOverride] = useState<{ base: ExamType; value: ExamType } | null>(null);
  const exam = examOverride && examOverride.base === defaultExam ? examOverride.value : defaultExam;
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportingApkg, setExportingApkg] = useState(false);

  const analysis = useMemo(
    () => analyzeCalibration({ subjects, blindSpots, totalAnswered }),
    [subjects, blindSpots, totalAnswered]
  );

  const simulation = useMemo(
    () => simulateNegativeMarking(analysis.totalSureWrong, exam),
    [analysis.totalSureWrong, exam]
  );

  const topSubjects = analysis.topOverconfidentSubjects.slice(0, 5);

  function triggerDownload(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function handleExportAnkiTsv() {
    if (concepts.length === 0) return;
    setExportError(null);
    const tsv = buildAnkiTsv(concepts);
    const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
    triggerDownload(blob, 'recall-traps-anki.tsv');
    setExportNotice(
      `Exported ${concepts.length} ${concepts.length === 1 ? 'card' : 'cards'} to Anki (.tsv).`
    );
  }

  async function handleExportAnkiApkg() {
    if (concepts.length === 0 || exportingApkg) return;
    setExportingApkg(true);
    setExportNotice(null);
    setExportError(null);
    try {
      const response = await fetch('/api/anki/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ concepts, deckName: 'Recall Traps' }),
      });
      if (!response.ok) {
        throw new Error('Could not build .apkg deck.');
      }
      const blob = await response.blob();
      triggerDownload(blob, 'recall-traps.apkg');
      setExportNotice(
        `Exported ${concepts.length} ${concepts.length === 1 ? 'card' : 'cards'} as a packaged Anki deck (.apkg).`
      );
    } catch {
      setExportError('Could not generate the .apkg package right now. You can still export as .tsv.');
    } finally {
      setExportingApkg(false);
    }
  }

  return (
    <div className="home-paper student-stack">
      <div className="home-row">
        <div>
          <p className="home-muted">
            {showMarks
              ? 'Track sure-but-wrong answers and their negative-marking cost.'
              : 'Track sure-but-wrong answers across subjects.'}
          </p>
        </div>
        <div className="platform-chips" role="group" aria-label="Exam marking scheme">
          {EXAM_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className="platform-chip"
              aria-pressed={exam === option.id}
              onClick={() => setExamOverride({ base: defaultExam, value: option.id })}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p role="status" className={analysis.hasAlert ? 'student-error' : 'home-muted'}>
        <strong>{analysis.calibrationSummary}</strong>
      </p>

      {showMarks ? (
        <div style={{ margin: '4px 0' }}>
          <CalibrationGauge
            gainMarks={Math.max(0, simulation.potentialSwingVsRight - simulation.marksLostVsSkip)}
            penaltyMarks={simulation.marksLostVsSkip}
            width={280}
            height={38}
          />
        </div>
      ) : null}

      <div className="goal-ring-row">
        <span className="goal-ring-row__pill">
          Confident errors: <strong>{simulation.wrongCount}</strong> ({analysis.overallOverconfidencePct}%)
        </span>
        {showMarks ? (
          <>
            <span className="goal-ring-row__pill">
              Marks lost vs. skipping: <strong>{simulation.marksLostVsSkip > 0 ? `-${simulation.marksLostVsSkip}` : '0'}</strong>
            </span>
            <span className="goal-ring-row__pill">
              Swing vs. right: <strong>{simulation.potentialSwingVsRight}</strong>
            </span>
          </>
        ) : null}
      </div>

      {topSubjects.length > 0 ? (
        <ul className="student-list">
          {topSubjects.map((item) => {
            // A rate needs answers to divide by: a subject known only from logged traps gets the count alone.
            const overPct = item.answered > 0 ? Math.round((item.sureWrongCount / item.answered) * 100) : null;
            return (
              <li key={item.subject} className="student-item calib-subject">
                <div className="student-item__main">
                  <p className="student-row__title">{item.subject}</p>
                  <p className="ui-small student-muted">
                    {item.answered > 0
                      ? `${item.answered} answered · ${item.accuracyPct}% accuracy`
                      : 'From logged traps only'}
                  </p>
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  {overPct !== null ? (
                    <SubjectBulletBar
                      value={overPct}
                      max={100}
                      marker={10}
                      tone={overPct >= 10 ? 'pen' : 'blue'}
                      width={100}
                      height={14}
                      label={`${item.subject} confident error rate ${overPct}% (10% alert threshold)`}
                    />
                  ) : null}
                  <span className="msheet-pen">
                    {item.sureWrongCount} sure-wrong
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="home-actions">
        <Link href="/practice?queue=confident_misses" className="ui-btn ui-btn--secondary">
          Redo sure-but-wrong
        </Link>
        {concepts.length > 0 ? (
          <>
            <button
              type="button"
              className="ui-btn ui-btn--secondary"
              disabled={exportingApkg}
              onClick={() => void handleExportAnkiApkg()}
            >
              {exportingApkg ? 'Building .apkg…' : 'Export to Anki (.apkg)'}
            </button>
            <button type="button" className="ui-btn ui-btn--ghost" onClick={handleExportAnkiTsv}>
              Export traps to Anki (.tsv)
            </button>
          </>
        ) : null}
        {exportNotice ? <span role="status" className="ui-small home-muted">{exportNotice}</span> : null}
        {exportError ? <span role="alert" className="ui-small student-error">{exportError}</span> : null}
      </div>
    </div>
  );
}
