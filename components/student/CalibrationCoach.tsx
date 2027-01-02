'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown } from 'lucide-react';
import type { ConceptRow, SubjectScore } from '../../lib/traps';
import {
  analyzeCalibration,
  buildAnkiTsv,
  simulateNegativeMarking,
  type ExamType,
} from '../../lib/calibration';
import { CalibrationGauge, SubjectBulletBar } from '../svg/Charts';
import {Chip} from '../ui/Chip';
import { LazySubjectDrilldownDrawer, useExpandedSubject } from './SubjectDrilldown';

export interface CalibrationCoachProps {
  subjects: SubjectScore[];
  blindSpots: { count: number; subjects: { subject: string; count: number }[] };
  totalAnswered: number;
  concepts?: ConceptRow[];
  conceptCount?: number;
  preview?: boolean;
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
  conceptCount,
  preview = false,
  exam: savedExam = 'neet-pg',
  showMarks = true,
}: CalibrationCoachProps) {
  const [exam, setExam] = useState<ExamType>(() => toCalibrationExam(savedExam));
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportingApkg, setExportingApkg] = useState(false);
  const [exportingTsv, setExportingTsv] = useState(false);
  const { expanded, toggle, panelIdFor } = useExpandedSubject();
  const effectiveConceptCount = conceptCount ?? concepts.length;

  useEffect(() => {
    setExam(toCalibrationExam(savedExam));
  }, [savedExam]);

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

  function exportedCardCount(response: Response, fallback: number): number {
    const raw = response.headers.get('x-recall-card-count');
    if (raw === null) return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }

  async function handleExportAnkiTsv() {
    if (effectiveConceptCount === 0 || exportingTsv) return;
    setExportError(null);
    if (preview) {
      const tsv = buildAnkiTsv(concepts);
      const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
      triggerDownload(blob, 'recall-traps-anki.tsv');
      setExportNotice(
        `Exported ${effectiveConceptCount} ${effectiveConceptCount === 1 ? 'card' : 'cards'} to Anki (.tsv).`
      );
      return;
    }
    setExportingTsv(true);
    setExportNotice(null);
    try {
      const response = await fetch('/settings/export/anki?format=tsv', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Could not build .tsv export.');
      }
      const blob = await response.blob();
      triggerDownload(blob, 'recall-traps-anki.tsv');
      const count = exportedCardCount(response, effectiveConceptCount);
      setExportNotice(
        `Exported ${count} ${count === 1 ? 'card' : 'cards'} to Anki (.tsv).`
      );
    } catch {
      setExportError('Could not generate the .tsv export right now. Please try again.');
    } finally {
      setExportingTsv(false);
    }
  }

  async function handleExportAnkiApkg() {
    if (effectiveConceptCount === 0 || exportingApkg) return;
    setExportingApkg(true);
    setExportNotice(null);
    setExportError(null);
    try {
      const response = preview
        ? await fetch('/api/anki/export', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ concepts, deckName: 'Recall Traps' }),
          })
        : await fetch('/settings/export/anki', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Could not build .apkg deck.');
      }
      const blob = await response.blob();
      triggerDownload(blob, 'recall-traps.apkg');
      const count = preview ? effectiveConceptCount : exportedCardCount(response, effectiveConceptCount);
      setExportNotice(
        `Exported ${count} ${count === 1 ? 'card' : 'cards'} as a packaged Anki deck (.apkg).`
      );
    } catch {
      setExportError('Could not generate the .apkg package right now. You can still export as .tsv.');
    } finally {
      setExportingApkg(false);
    }
  }

  return (
    <div className="ms2-card ms2-coach">
      <div className="ms2-coach-head">
        <p className="ms2-meta">
          {showMarks
            ? 'Track sure-but-wrong answers and their negative-marking cost.'
            : 'Track sure-but-wrong answers across subjects.'}
        </p>
        <div className="student-chips ui-print-hide" role="group" aria-label="Exam marking scheme">
          {EXAM_OPTIONS.map((option) => (
            <Chip
              key={option.id}
              selected={exam === option.id}
              showCheck={false}
              onClick={() => setExam(option.id)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </div>

      <p
        role="status"
        className="ms2-coach-status"
        data-alert={analysis.hasAlert ? 'true' : undefined}
      >
        {analysis.calibrationSummary}
      </p>

      <div className="ms2-coach-stats" data-single={!showMarks ? 'true' : undefined}>
        <div className="ms2-coach-stat">
          <p className="ms2-coach-stat__val ui-num">{simulation.wrongCount}</p>
          <p className="ms2-coach-stat__label">
            Confident errors (<span className="ui-num">{analysis.overallOverconfidencePct}%</span>)
          </p>
        </div>
        {showMarks ? (
          <>
            <div className="ms2-coach-stat">
              <p
                className={
                  simulation.marksLostVsSkip > 0
                    ? 'ms2-coach-stat__val ms2-coach-stat__val--trap ui-num'
                    : 'ms2-coach-stat__val ui-num'
                }
              >
                {simulation.marksLostVsSkip > 0 ? `-${simulation.marksLostVsSkip}` : '0'}
              </p>
              <p className="ms2-coach-stat__label">Marks lost vs. skipping</p>
            </div>
            <div className="ms2-coach-stat">
              <p className="ms2-coach-stat__val ui-num">
                {simulation.potentialSwingVsRight > 0 ? `+${simulation.potentialSwingVsRight}` : '0'}
              </p>
              <p className="ms2-coach-stat__label">Swing vs. right</p>
            </div>
          </>
        ) : null}
      </div>

      {showMarks ? (
        <CalibrationGauge
          gainMarks={Math.max(0, simulation.potentialSwingVsRight - simulation.marksLostVsSkip)}
          penaltyMarks={simulation.marksLostVsSkip}
        />
      ) : null}

      {topSubjects.length > 0 ? (
        <div className="ms2-coach-subjects-wrap">
          <div className="ms2-coach-subj-head">
            <span className="ms2-coach-subj-head__title">By subject</span>
            <span className="ms2-coach-subj-head__key">Dashed line = 10% alert threshold</span>
          </div>
          <ul className="ms2-coach-subjects">
            {topSubjects.map((item) => {
              // A rate needs answers to divide by: a subject known only from logged traps gets the count alone.
              const overPct = item.answered > 0 ? Math.round((item.sureWrongCount / item.answered) * 100) : null;
              const isOpen = expanded === item.subject;
              const panelId = panelIdFor(item.subject);
              return (
                <li key={item.subject} className="ms2-coach-subj-item" data-expanded={isOpen ? 'true' : undefined}>
                  <button
                    type="button"
                    className="ms2-coach-subj ms2-coach-subj-trigger"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(item.subject)}
                  >
                    <div className="ms2-coach-subj__main">
                      <span className="ms2-coach-subj__name">{item.subject}</span>
                      <span className="ms2-meta ms2-coach-subj__meta ui-num">
                        {item.answered > 0
                          ? `· ${item.answered} answered · ${item.accuracyPct}% accuracy`
                          : '· From logged traps only'}
                      </span>
                    </div>
                    {overPct !== null ? (
                      <div className="ms2-coach-subj__meter">
                        <span className="ms2-coach-subj__bar">
                          <SubjectBulletBar
                            value={overPct}
                            max={100}
                            marker={10}
                            tone={overPct >= 10 ? 'pen' : 'blue'}
                            height={14}
                            label={`${item.subject} confident error rate ${overPct}% (10% alert threshold)`}
                          />
                        </span>
                        <span className="ms2-coach-subj__pct ui-num">{overPct}%</span>
                      </div>
                    ) : null}
                    <span className="ms2-coach-subj__count-wrap">
                      <span className="ms2-coach-subj__count ui-num">
                        {item.sureWrongCount} sure-wrong
                      </span>
                      <ChevronDown
                        size={18}
                        className="ms2-drill-chev"
                        data-open={isOpen ? 'true' : undefined}
                        aria-hidden="true"
                        focusable="false"
                      />
                    </span>
                  </button>
                  {isOpen ? (
                    <LazySubjectDrilldownDrawer
                      subject={item.subject}
                      panelId={panelId}
                      sureWrongCountOverride={item.sureWrongCount}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      <div className="ms2-coach-actions ui-print-hide">
        <Link href="/practice?queue=confident_misses" className="ui-btn ui-btn--secondary">
          Redo sure-but-wrong
        </Link>
        {effectiveConceptCount > 0 ? (
          <>
            <button
              type="button"
              className="ui-btn ui-btn--secondary"
              disabled={exportingApkg}
              onClick={() => void handleExportAnkiApkg()}
            >
              {exportingApkg ? 'Building .apkg…' : 'Export to Anki (.apkg)'}
            </button>
            <button
              type="button"
              className="ui-btn ui-btn--ghost"
              disabled={exportingTsv}
              onClick={() => void handleExportAnkiTsv()}
            >
              {exportingTsv ? 'Exporting .tsv…' : 'Export traps to Anki (.tsv)'}
            </button>
          </>
        ) : null}
        {exportNotice ? <span role="status" className="ms2-meta">{exportNotice}</span> : null}
        {exportError ? <span role="alert" className="ms2-coach-error">{exportError}</span> : null}
      </div>
    </div>
  );
}
