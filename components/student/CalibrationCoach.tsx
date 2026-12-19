'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ConceptRow, SubjectScore } from '../../lib/traps';
import { subjectPracticeHref } from '../../lib/bank-links';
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
}

const EXAM_OPTIONS: ReadonlyArray<{ id: ExamType; label: string }> = [
  { id: 'neet-pg', label: 'NEET-PG (+4 / -1)' },
  { id: 'ini-cet', label: 'INI-CET (+1 / -⅓)' },
];

export function CalibrationCoach({
  subjects,
  blindSpots,
  totalAnswered,
  concepts = [],
}: CalibrationCoachProps) {
  const [exam, setExam] = useState<ExamType>('neet-pg');
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const analysis = useMemo(
    () => analyzeCalibration({ subjects, blindSpots, totalAnswered }),
    [subjects, blindSpots, totalAnswered]
  );

  const simulation = useMemo(
    () => simulateNegativeMarking(analysis.totalSureWrong, exam),
    [analysis.totalSureWrong, exam]
  );

  const topSubjects = analysis.topOverconfidentSubjects.slice(0, 5);

  function handleExportAnki() {
    if (concepts.length === 0) return;
    const tsv = buildAnkiTsv(concepts);
    const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'recall-traps-anki.tsv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setExportNotice(
      `Exported ${concepts.length} ${concepts.length === 1 ? 'card' : 'cards'} to Anki (.tsv).`
    );
  }

  return (
    <section className="home-paper student-stack" aria-label="Calibration coach">
      <div className="home-row">
        <div>
          <h2 className="home-h3">Calibration coach</h2>
          <p className="home-muted">Track sure-but-wrong answers and their negative-marking cost.</p>
        </div>
        <div className="platform-chips" role="group" aria-label="Exam marking scheme">
          {EXAM_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className="platform-chip"
              aria-pressed={exam === option.id}
              onClick={() => setExam(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <p role="status" className={analysis.hasAlert ? 'student-error' : 'home-muted'}>
        <strong>{analysis.calibrationSummary}</strong>
      </p>

      <div style={{ margin: '4px 0' }}>
        <CalibrationGauge
          gainMarks={Math.max(0, simulation.potentialSwingVsRight - simulation.marksLostVsSkip)}
          penaltyMarks={simulation.marksLostVsSkip}
          width={280}
          height={38}
        />
      </div>

      <div className="goal-ring-row">
        <span className="goal-ring-row__pill">
          Confident errors: <strong>{simulation.wrongCount}</strong> ({analysis.overallOverconfidencePct}%)
        </span>
        <span className="goal-ring-row__pill">
          Marks lost vs. skipping: <strong>{simulation.marksLostVsSkip > 0 ? `-${simulation.marksLostVsSkip}` : '0'}</strong>
        </span>
        <span className="goal-ring-row__pill">
          Swing vs. right: <strong>{simulation.potentialSwingVsRight}</strong>
        </span>
      </div>

      {topSubjects.length > 0 ? (
        <ul className="student-list">
          {topSubjects.map((item) => {
            // A rate needs answers to divide by: a subject known only from logged traps gets the count alone.
            const overPct = item.answered > 0 ? Math.round((item.sureWrongCount / item.answered) * 100) : null;
            const href = subjectPracticeHref(item.subject, { confidentMissOnly: true });
            return (
              <li key={item.subject}>
                <Link
                  href={href}
                  className="student-item student-item--link calib-subject"
                  aria-label={`Practise ${item.subject} sure-but-wrong questions (${item.sureWrongCount} sure-wrong)`}
                >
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
                    <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="home-actions">
        <Link href="/blind" className="ui-btn ui-btn--secondary">
          Redo sure-but-wrong
        </Link>
        {concepts.length > 0 ? (
          <button type="button" className="ui-btn ui-btn--ghost" onClick={handleExportAnki}>
            Export traps to Anki (.tsv)
          </button>
        ) : null}
        {exportNotice ? <span role="status" className="ui-small home-muted">{exportNotice}</span> : null}
      </div>
    </section>
  );
}

export default CalibrationCoach;
