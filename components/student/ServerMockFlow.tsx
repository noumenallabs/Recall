'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Lock} from 'lucide-react';
import {Button, ConfidenceStrip, LinkButton, OptionButton, Palette, RadioGroup, useAnnouncer, type Confidence} from '../ui';
import type {MockProfileId, RecentMockRow, ServerMockItem, ServerMockResult, ServerMockSection, ServerMockSession} from '../../lib/traps';
import {createMockAnswerFlusher, type MockAnswerFlusher} from '../../lib/mock-answer-flusher';
import {
  displayPercentile,
  formatOrdinalPercentile,
  formatRankBand,
  hasLiveCohort,
  mockProfileLabel,
} from '../../lib/mock-standing';
import {MockTrendChart} from './charts/MockTrendChart';
import {chooseOption, realActions} from './actions';
import {formatDay} from './format';

const PROFILES: ReadonlyArray<{id: MockProfileId; title: string; meta: string}> = [
  {id: 'neet-pg', title: 'NEET-PG', meta: 'Up to 180 questions · 5 sections · +4 / −1 · break-even 20%'},
  {id: 'ini-cet', title: 'INI-CET', meta: 'Up to 200 questions · 4 sections · +1 / −⅓ · break-even 25%'},
];
const PROFILE_IDS: readonly MockProfileId[] = PROFILES.map((p) => p.id);

const letter = (i: number) => String.fromCharCode(65 + i);
const FIVE_MIN_MS = 5 * 60 * 1000;
const ONE_MIN_MS = 60 * 1000;

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function getActiveSection(s: ServerMockSession): ServerMockSection {
  if (s.sections.length > 0) {
    const idx = Math.max(0, Math.min(s.activeSectionIndex ?? 0, s.sections.length - 1));
    return s.sections[idx];
  }
  return {
    index: 0,
    label: 'Section 1',
    startIndex: 0,
    endIndex: s.items.length,
    deadlineAt: s.deadlineAt,
    locked: false,
  };
}

function computeSectionRemainingMs(s: ServerMockSession): number {
  const sec = getActiveSection(s);
  const deadline = sec.deadlineAt ?? s.deadlineAt;
  const delta = Date.parse(deadline) - Date.parse(s.serverNow);
  return Number.isFinite(delta) ? Math.max(0, delta) : 0;
}

function initialIndexForSession(s: ServerMockSession): number {
  const sec = getActiveSection(s);
  if (
    typeof s.lastVisitedIndex === 'number' &&
    s.lastVisitedIndex >= sec.startIndex &&
    s.lastVisitedIndex < sec.endIndex
  ) {
    return s.lastVisitedIndex;
  }
  return sec.startIndex;
}

export function MockCountdownTimer({
  deadlineEpoch,
  initialRemainingMs,
  onExpire,
}: {
  deadlineEpoch: number;
  initialRemainingMs: number;
  onExpire: () => void;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, initialRemainingMs));
  const [lowTimeAnnounced, setLowTimeAnnounced] = useState(false);
  const onExpireRef = useRef(onExpire);
  const expiredRef = useRef(false);
  const prevRemainingMsRef = useRef<number>(Math.max(0, initialRemainingMs));
  const announcedMilestonesRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    expiredRef.current = false;
    const initialLeft = Math.max(0, deadlineEpoch - Date.now());
    setRemainingMs(initialLeft);
    if (initialRemainingMs <= 0 || initialLeft === 0) {
      setRemainingMs(0);
      if (!expiredRef.current) {
        expiredRef.current = true;
        announceAssertive('Time expired. Submitting your mock exam.');
        onExpireRef.current();
      }
      return;
    }
    const id = window.setInterval(() => {
      const left = Math.max(0, deadlineEpoch - Date.now());
      setRemainingMs(left);
      if (left === 0) {
        window.clearInterval(id);
        if (!expiredRef.current) {
          expiredRef.current = true;
          announceAssertive('Time expired. Submitting your mock exam.');
          onExpireRef.current();
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadlineEpoch, initialRemainingMs, announceAssertive]);

  useEffect(() => {
    const prev = prevRemainingMsRef.current;
    prevRemainingMsRef.current = remainingMs;
    if (
      prev > FIVE_MIN_MS &&
      remainingMs <= FIVE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(FIVE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(FIVE_MIN_MS);
      announcePolite('5 minutes remaining.');
    } else if (
      prev > ONE_MIN_MS &&
      remainingMs <= ONE_MIN_MS &&
      remainingMs > 0 &&
      !announcedMilestonesRef.current.has(ONE_MIN_MS)
    ) {
      announcedMilestonesRef.current.add(ONE_MIN_MS);
      announcePolite('1 minute remaining.');
    }
  }, [remainingMs, announcePolite]);

  const urgent = remainingMs < 5 * 60 * 1000;

  useEffect(() => {
    if (urgent && !lowTimeAnnounced) {
      setLowTimeAnnounced(true);
    }
  }, [urgent, lowTimeAnnounced]);

  return (
    <>
      <span
        className="mp-mock-timer ui-num"
        role="timer"
        aria-live="off"
        data-urgent={urgent ? 'true' : undefined}
      >
        <span className="sr-only">Time remaining: </span>
        {urgent ? (
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="mp-mock-timer__icon"
          >
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        ) : null}
        <span>{formatClock(remainingMs)}</span>
        {urgent ? <span className="mp-mock-timer__badge">Low time</span> : null}
      </span>
      <span className="sr-only" role="status">
        {lowTimeAnnounced ? 'Less than 5 minutes remaining.' : ''}
      </span>
    </>
  );
}

export function ServerMockFlow({
  defaultProfile = 'neet-pg',
  initialSession = null,
  initialResult = null,
  recent = [],
}: {
  defaultProfile?: MockProfileId;
  initialSession?: ServerMockSession | null;
  initialResult?: ServerMockResult | null;
  recent?: ReadonlyArray<RecentMockRow>;
}) {
  const {announceAssertive} = useAnnouncer();
  const [profile, setProfile] = useState<MockProfileId>(initialSession?.profileId ?? defaultProfile);
  const [session, setSession] = useState<ServerMockSession | null>(initialSession);
  const [items, setItems] = useState<ServerMockItem[]>(() => initialSession?.items ?? []);
  const [currentIndex, setCurrentIndex] = useState<number>(() => (initialSession ? initialIndexForSession(initialSession) : 0));
  const [timerConfig, setTimerConfig] = useState<{deadlineEpoch: number; initialRemainingMs: number}>(() => {
    if (!initialSession) return {deadlineEpoch: 0, initialRemainingMs: 0};
    const left = computeSectionRemainingMs(initialSession);
    return {deadlineEpoch: Date.now() + left, initialRemainingMs: left};
  });
  const [result, setResult] = useState<ServerMockResult | null>(initialResult);
  const [recentList, setRecentList] = useState<RecentMockRow[]>(() => [...recent]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmAdvance, setConfirmAdvance] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const itemsRef = useRef<ServerMockItem[]>(initialSession?.items ?? []);
  const flusherRef = useRef<MockAnswerFlusher | null>(null);
  const transitionInFlightRef = useRef(false);
  const prevIndexRef = useRef<number | null>(initialSession ? initialIndexForSession(initialSession) : null);

  const initFlusher = useCallback((sessionId: string) => {
    flusherRef.current?.dispose();
    flusherRef.current = createMockAnswerFlusher({
      saveBatch: (answers) => realActions.saveMockAnswersAction({sessionId, answers}),
    });
  }, []);

  useEffect(() => {
    if (initialSession && !flusherRef.current) {
      initFlusher(initialSession.sessionId);
    }
    return () => {
      flusherRef.current?.dispose();
      flusherRef.current = null;
    };
  }, [initFlusher, initialSession]);

  const applySession = useCallback((s: ServerMockSession) => {
    const left = computeSectionRemainingMs(s);
    const nextIdx = initialIndexForSession(s);
    initFlusher(s.sessionId);
    itemsRef.current = s.items;
    prevIndexRef.current = nextIdx;
    setTimerConfig({deadlineEpoch: Date.now() + left, initialRemainingMs: left});
    setSession(s);
    setItems(s.items);
    setCurrentIndex(nextIdx);
    setResult(null);
    setConfirmAdvance(false);
    setConfirmSubmit(false);
  }, [initFlusher]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await realActions.startMockAction(profile);
    setBusy(false);
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not start mock.' : r.message;
      setError(msg);
      announceAssertive(msg);
      return;
    }
    applySession(r.data);
  }

  const isDeadlineError = (msg?: string) =>
    msg === 'The time limit for this mock has passed.' || msg === 'The time limit for this section has passed.';

  const finishMock = useCallback(async (reason: 'manual' | 'timer' = 'manual') => {
    if (!session || transitionInFlightRef.current) return;
    transitionInFlightRef.current = true;
    setBusy(true);
    setError(null);
    const flushed = await flusherRef.current?.drain();
    if (flushed && !flushed.ok) {
      if (reason === 'manual' || !isDeadlineError(flushed.message)) {
        transitionInFlightRef.current = false;
        setBusy(false);
        setError(flushed.message || 'Could not save your latest answers. Check your connection and try again.');
        return;
      }
    }
    const r = await realActions.submitMockAction(session.sessionId);
    setBusy(false);
    transitionInFlightRef.current = false;
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not submit mock.' : r.message;
      setError(msg);
      announceAssertive(msg);
      return;
    }
    flusherRef.current?.dispose();
    flusherRef.current = null;
    const submittedRow: RecentMockRow = {
      sessionId: r.data.sessionId,
      profileId: r.data.profileId,
      startedAt: session.startedAt,
      submittedAt: r.data.submittedAt,
      score: r.data.score,
      maxScore: r.data.maxScore,
      correct: r.data.correct,
      wrong: r.data.wrong,
      skipped: r.data.skipped,
      totalItems: r.data.totalItems,
      standing: r.data.standing ?? null,
    };
    setRecentList((prev) => [submittedRow, ...prev.filter((m) => m.sessionId !== submittedRow.sessionId)].slice(0, 12));
    setResult(r.data);
    setSession(null);
    setConfirmAdvance(false);
    setConfirmSubmit(false);
  }, [session]);

  const advanceSection = useCallback(async (reason: 'manual' | 'timer' = 'manual') => {
    if (!session || transitionInFlightRef.current) return;
    transitionInFlightRef.current = true;
    setBusy(true);
    setError(null);
    const flushed = await flusherRef.current?.drain();
    if (flushed && !flushed.ok) {
      if (reason === 'manual' || !isDeadlineError(flushed.message)) {
        transitionInFlightRef.current = false;
        setBusy(false);
        setError(flushed.message || 'Could not save your latest answers. Check your connection and try again.');
        return;
      }
    }
    const r = await realActions.advanceMockSectionAction(session.sessionId, session.activeSectionIndex);
    setBusy(false);
    transitionInFlightRef.current = false;
    if (!r.ok || !r.data) {
      setError(r.ok ? 'Could not advance to the next section.' : r.message);
      return;
    }
    applySession(r.data);
  }, [applySession, session]);

  const activeSection = useMemo(() => (session ? getActiveSection(session) : null), [session]);

  const handleTimerExpire = useCallback(() => {
    if (!session) return;
    if (session.activeSectionIndex < session.sections.length - 1) {
      void advanceSection('timer');
    } else {
      void finishMock('timer');
    }
  }, [advanceSection, finishMock, session]);

  useEffect(() => {
    if (!session || !activeSection) {
      prevIndexRef.current = null;
      return;
    }
    if (prevIndexRef.current !== null && prevIndexRef.current !== currentIndex) {
      const target = itemsRef.current[currentIndex];
      if (target) {
        const visitedTarget = {...target, visited: true};
        const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? visitedTarget : it));
        itemsRef.current = updated;
        setItems(updated);
        flusherRef.current?.markDirty({
          itemIndex: visitedTarget.itemIndex,
          selectedIndices: visitedTarget.selectedIndices,
          confidence: visitedTarget.confidence,
          marked: visitedTarget.marked,
          visited: true,
        });
      }
      void flusherRef.current?.flushNow();
    }
    prevIndexRef.current = currentIndex;
  }, [activeSection, session, currentIndex]);

  useEffect(() => {
    if (!session) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flusherRef.current?.flushNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [session]);

  const paletteItems = useMemo(() => {
    if (!activeSection) return [];
    return items
      .filter((it) => it.itemIndex >= activeSection.startIndex && it.itemIndex < activeSection.endIndex)
      .map((it) => ({
        index: it.itemIndex,
        label: String(it.itemIndex + 1),
        answered: it.selectedIndices.length > 0 && it.confidence !== null,
        marked: it.marked,
      }));
  }, [activeSection, items]);

  // Result screen: "Where the marks went" (§7.2)
  if (result) {
    const confRows = [
      {label: 'Sure', stat: result.byConfidence.sure},
      {label: 'Unsure', stat: result.byConfidence.unsure},
      {label: 'Guess', stat: result.byConfidence.guess},
      {label: 'Unmarked', stat: result.byConfidence.unmarked},
    ].filter((r) => r.stat.right + r.stat.wrong > 0);
    const guessRatePct = result.guessAccuracy.rate !== null ? Math.round(result.guessAccuracy.rate * 100) : null;
    const breakEvenPct = Math.round(result.guessAccuracy.breakEvenRate * 100);
    const standing = result.standing ?? null;
    const liveCohort = hasLiveCohort(standing);
    const resultRow: RecentMockRow = {
      sessionId: result.sessionId,
      profileId: result.profileId,
      startedAt: result.submittedAt,
      submittedAt: result.submittedAt,
      score: result.score,
      maxScore: result.maxScore,
      correct: result.correct,
      wrong: result.wrong,
      skipped: result.skipped,
      totalItems: result.totalItems,
      standing,
    };
    const trendMocks = [resultRow, ...recentList.filter((m) => m.sessionId !== result.sessionId)];
    const fallbackPct = result.maxScore > 0 ? Math.max(0, Math.min(100, Math.round((result.score / result.maxScore) * 1000) / 10)) : 0;

    return (
      <div className="student-stack">
        <header className="student-section">
          <p className="ui-small student-muted">{mockProfileLabel(result.profileId)} · Server-graded</p>
          <h1 className="student-h1">Where the marks went</h1>
          <p className="ui-num">
            <strong>{fmtMarks(result.score)} / {fmtMarks(result.maxScore)}</strong> · {result.correct} right, {result.wrong} wrong, {result.skipped} skipped.
          </p>
        </header>

        <section className="mp-standing-card" aria-labelledby="mock-standing-heading">
          <div className="mp-standing-card__head">
            <h2 id="mock-standing-heading" className="ui-heading">Mock standing</h2>
          </div>
          <div className="mp-standing-card__grid">
            <div className="mp-standing-card__col">
              {standing?.isFullLength && standing.calibratedPercentile !== null ? (
                <>
                  <div className="mp-standing-metrics">
                    <div className="mp-standing-metric">
                      <span className="mp-standing-metric__hero ui-num">
                        {formatOrdinalPercentile(liveCohort ? standing.cohortPercentile : standing.calibratedPercentile)}
                      </span>
                      <span className="ui-small student-muted">
                        {liveCohort ? `Live Recall cohort (N = ${standing.cohortSize.toLocaleString('en-US')})` : 'Estimated percentile'}
                      </span>
                    </div>
                    {standing.estimatedRankLow !== null && standing.estimatedRankHigh !== null ? (
                      <div className="mp-standing-metric">
                        <span className="mp-standing-metric__rank ui-num">
                          {formatRankBand(standing.estimatedRankLow, standing.estimatedRankHigh)}
                        </span>
                        <span className="ui-small student-muted">
                          {mockProfileLabel(result.profileId)} rank band
                        </span>
                      </div>
                    ) : null}
                  </div>
                  {liveCohort ? (
                    <div className="mp-standing-cohort ui-small ui-num">
                      <span>Cohort median <strong>{fmtMarks(standing.cohortMedianScore)}</strong></span>
                      <span>Top 10% <strong>{fmtMarks(standing.cohortTop10Score)}</strong></span>
                      <span>Calibrated <strong>{formatOrdinalPercentile(standing.calibratedPercentile)}</strong></span>
                    </div>
                  ) : null}
                  <p className="ui-small student-muted mp-standing-note">
                    {standing.calibrationLabel ?? `Estimated from ${mockProfileLabel(result.profileId)} score curve`}
                    {liveCohort
                      ? ` · Rolling 90-day Recall cohort (${standing.cohortSize.toLocaleString('en-US')} submissions).`
                      : ' · Live cohort unlocks at 50 submissions.'}
                  </p>
                </>
              ) : (
                <>
                  <div className="mp-standing-metrics">
                    <div className="mp-standing-metric">
                      <span className="mp-standing-metric__hero ui-num">
                        {standing?.normalizedPct ?? fallbackPct}%
                      </span>
                      <span className="ui-small student-muted">Normalized score</span>
                    </div>
                  </div>
                  <p className="ui-small student-muted mp-standing-note">
                    Full-length mocks (at least 50% of exam items) unlock estimated percentile and rank band.
                  </p>
                </>
              )}
            </div>

            <div className="mp-standing-card__col">
              {trendMocks.length >= 2 ? (
                <MockTrendChart mocks={trendMocks} variant="compact" limit={5} heading="Recent mock trend" />
              ) : (
                <div className="mp-standing-empty-trend">
                  <h3 className="mp-trend__title">Recent mock trend</h3>
                  <p className="ui-small student-muted">
                    First timed mock recorded. Complete another timed mock to track your score and percentile trend.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="ui-card student-section" aria-label="Marks by confidence">
          <h2 className="ui-heading">By confidence</h2>
          <table className="student-table">
            <thead>
              <tr>
                <th scope="col">Confidence</th>
                <th scope="col">Right</th>
                <th scope="col">Wrong</th>
                <th scope="col">Net marks</th>
              </tr>
            </thead>
            <tbody>
              {confRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="ui-num">{row.stat.right}</td>
                  <td className={`ui-num${row.label === 'Sure' && row.stat.wrong > 0 ? ' msheet-pen' : ''}`}>
                    {row.stat.wrong}
                  </td>
                  <td className="ui-num">{row.stat.marks >= 0 ? `+${fmtMarks(row.stat.marks)}` : fmtMarks(row.stat.marks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <LinkButton href={`/mock/review/${result.sessionId}`} variant="secondary">
          Review paper
        </LinkButton>

        {result.confidentMisses.count > 0 ? (
          <section className="ui-card student-section" aria-label="Confident misses">
            <h2 className="ui-heading">Sure, but wrong</h2>
            <p className="ui-num">
              <strong>{result.confidentMisses.count}</strong> {result.confidentMisses.count === 1 ? 'question' : 'questions'} cost{' '}
              <strong className="msheet-pen">−{fmtMarks(result.confidentMisses.marksLost)}</strong> marks.
            </p>
            <ul className="student-list">
              {result.confidentMisses.items.slice(0, 8).map((it) => (
                <li key={it.itemId} className="student-row">
                  <span className="student-row__title">{it.title}</span>
                  <span className="ui-small student-muted">{it.subject}</span>
                </li>
              ))}
            </ul>
            <LinkButton href={`/practice?mock=${result.sessionId}`} size="lg" className="student-cta">
              Practise these misses
            </LinkButton>
          </section>
        ) : null}

        <section className="ui-card student-section" aria-label="Guessing vs break-even">
          <h2 className="ui-heading">Guessing vs break-even</h2>
          {result.guessAccuracy.answered === 0 ? (
            <p className="ui-small student-muted">You did not mark any answers as Guess.</p>
          ) : (
            <p className="ui-small ui-num">
              <strong>{result.guessAccuracy.correct} of {result.guessAccuracy.answered}</strong> guesses right ({guessRatePct}%).
              Break-even for {result.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} is {breakEvenPct}%.
            </p>
          )}
        </section>

        {result.recurringTopics.length > 0 ? (
          <section className="ui-card student-section" aria-label="Recurring topics missed">
            <h2 className="ui-heading">Missed across multiple mocks</h2>
            <ul className="student-list">
              {result.recurringTopics.map((t) => (
                <li key={t.conceptId} className="student-row">
                  <div className="student-row__main">
                    <span className="student-row__title">{t.title}</span>
                    <span className="ui-small student-muted">{t.subject}</span>
                  </div>
                  <span className="ui-small ui-num">{t.mocksMissed} mocks</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {result.bySubject.length > 0 ? (
          <section className="ui-card student-section" aria-label="Per-subject breakdown">
            <h2 className="ui-heading">By subject</h2>
            <table className="student-table">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Right</th>
                  <th scope="col">Wrong</th>
                  <th scope="col">Skipped</th>
                </tr>
              </thead>
              <tbody>
                {result.bySubject.map((s) => (
                  <tr key={s.subject}>
                    <th scope="row">{s.subject}</th>
                    <td className="ui-num">{s.correct}</td>
                    <td className="ui-num">{s.wrong}</td>
                    <td className="ui-num">{s.skipped}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}

        <div className="student-actions-row">
          <Button variant="secondary" onClick={() => setResult(null)}>Back to Timed mock</Button>
          <LinkButton href="/progress" variant="ghost">See Mark sheet</LinkButton>
        </div>
      </div>
    );
  }

  // Active exam screen (§7.1)
  if (session && activeSection && items[currentIndex]) {
    const item = items[currentIndex];
    const sectionSize = activeSection.endIndex - activeSection.startIndex;
    const posInSection = currentIndex - activeSection.startIndex + 1;
    const hasNextSection = session.activeSectionIndex < session.sections.length - 1;
    const nextSection = hasNextSection ? session.sections[session.activeSectionIndex + 1] : null;
    const unansweredInSection = paletteItems.filter((p) => !p.answered).length;

    function goToQuestion(nextIdx: number) {
      if (!activeSection) return;
      const clamped = Math.max(activeSection.startIndex, Math.min(activeSection.endIndex - 1, nextIdx));
      if (clamped === currentIndex) return;
      setCurrentIndex(clamped);
    }

    function updateCurrent(patch: Partial<ServerMockItem>) {
      const current = itemsRef.current[currentIndex] ?? item;
      const next = {...current, ...patch, visited: true};
      const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? next : it));
      itemsRef.current = updated;
      setItems(updated);
      flusherRef.current?.markDirty({
        itemIndex: next.itemIndex,
        selectedIndices: next.selectedIndices,
        confidence: next.confidence,
        marked: next.marked,
        visited: true,
      });
    }

    return (
      <div className="student-stack focus-session" data-mock-active="true">
        <header className="mp-mock-bar">
          <h1 className="ui-small ui-num mp-mock-bar__title">
            <strong>{activeSection.label} of {session.sections.length}</strong> · Q {posInSection} of {sectionSize} (Paper Q{currentIndex + 1}/{items.length})
            {item.subject ? ` · ${item.subject}` : ''}
          </h1>
          <MockCountdownTimer
            key={session.sessionId}
            deadlineEpoch={timerConfig.deadlineEpoch}
            initialRemainingMs={timerConfig.initialRemainingMs}
            onExpire={handleTimerExpire}
          />
        </header>

        {session.sections.length > 1 ? (
          <ol className="mp-section-strip" aria-label="Exam sections">
            {session.sections.map((sec) => {
              const isLocked = Boolean(sec.locked) || sec.index < session.activeSectionIndex;
              const isActive = sec.index === session.activeSectionIndex;
              const state = isLocked ? 'locked' : isActive ? 'active' : 'upcoming';
              return (
                <li
                  key={sec.index}
                  className="mp-section-pill ui-small ui-num"
                  data-state={state}
                  aria-current={isActive ? 'step' : undefined}
                >
                  {isLocked ? <Lock size={12} aria-hidden="true" focusable="false" /> : null}
                  <span>{sec.label}</span>
                  {isLocked ? <span className="sr-only"> (locked)</span> : null}
                </li>
              );
            })}
          </ol>
        ) : null}

        {error ? <p className="student-error" role="alert">{error}</p> : null}

        <div className="mp-quiz-split">
          <div className="mp-quiz-split__left">
            <h2 className="student-stem">{item.stem}</h2>
          </div>
          <div className="mp-quiz-split__right">
            {item.selectionKind === 'multiple' ? (
              <div
                role="group"
                aria-label="Options"
                className="student-options"
              >
                {item.options.map((opt, idx) => (
                  <OptionButton
                    key={idx}
                    letter={letter(idx)}
                    state={item.selectedIndices.includes(idx) ? 'selected' : 'idle'}
                    role="checkbox"
                    aria-checked={item.selectedIndices.includes(idx)}
                    onClick={() =>
                      updateCurrent({
                        selectedIndices: chooseOption(item.selectedIndices, idx, true),
                      })
                    }
                  >
                    {opt}
                  </OptionButton>
                ))}
              </div>
            ) : (
              <RadioGroup
                options={item.options.map((_, idx) => idx)}
                value={item.selectedIndices[0] ?? null}
                onChange={(idx) =>
                  updateCurrent({
                    selectedIndices: chooseOption(item.selectedIndices, idx, false),
                  })
                }
                aria-label="Options"
                className="student-options"
              >
                {({option: idx, checked, optionProps}) => (
                  <OptionButton
                    key={idx}
                    {...optionProps}
                    letter={letter(idx)}
                    state={checked ? 'selected' : 'idle'}
                  >
                    {item.options[idx]}
                  </OptionButton>
                )}
              </RadioGroup>
            )}

            <div className="student-question__confidence">
              <p className="ui-small"><strong>How sure are you?</strong></p>
              <ConfidenceStrip
                label="How sure are you?"
                value={item.confidence}
                disabled={item.selectedIndices.length === 0}
                onChange={(val: Confidence) => updateCurrent({confidence: val})}
              />
            </div>

            <div className="student-actions-row">
              <Button
                variant="secondary"
                aria-pressed={item.marked}
                onClick={() => updateCurrent({marked: !item.marked})}
              >
                {item.marked ? 'Marked for review' : 'Mark for review'}
              </Button>
              <Button
                variant="ghost"
                disabled={item.selectedIndices.length === 0 && item.confidence === null}
                onClick={() => updateCurrent({selectedIndices: [], confidence: null})}
              >
                Clear
              </Button>
              <Button
                variant="secondary"
                disabled={currentIndex <= activeSection.startIndex}
                onClick={() => goToQuestion(currentIndex - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={currentIndex >= activeSection.endIndex - 1}
                onClick={() => goToQuestion(currentIndex + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </div>

        <section className="ui-card student-section" aria-label={`${activeSection.label} navigation`}>
          <p className="ui-small student-muted">
            <strong>{activeSection.label} palette</strong> · Closed sections stay locked.
          </p>
          <Palette
            items={paletteItems}
            currentIndex={currentIndex}
            onSelect={setCurrentIndex}
          />
          <div className="student-actions-row">
            {hasNextSection && nextSection ? (
              !confirmAdvance ? (
                <Button
                  size="lg"
                  className="student-cta"
                  onClick={() => {
                    setConfirmAdvance(true);
                    setConfirmSubmit(false);
                  }}
                >
                  Lock &amp; go to {nextSection.label}
                </Button>
              ) : (
                <div className="mp-confirm-box" role="alert">
                  <p className="ui-small">
                    Lock {activeSection.label} permanently? You won’t be able to return to its questions
                    {unansweredInSection > 0 ? ` (${unansweredInSection} unanswered)` : ''}.
                  </p>
                  <div className="student-actions-row">
                    <Button size="lg" loading={busy} onClick={() => void advanceSection()}>
                      Yes, lock {activeSection.label}
                    </Button>
                    <Button variant="secondary" onClick={() => setConfirmAdvance(false)}>
                      Keep working
                    </Button>
                  </div>
                </div>
              )
            ) : null}

            {!confirmSubmit ? (
              <Button
                size={hasNextSection ? 'md' : 'lg'}
                variant={hasNextSection ? 'secondary' : 'primary'}
                className={hasNextSection ? undefined : 'student-cta'}
                onClick={() => {
                  setConfirmSubmit(true);
                  setConfirmAdvance(false);
                }}
              >
                Submit mock
              </Button>
            ) : (
              <>
                <Button size="lg" loading={busy} onClick={() => void finishMock('manual')}>
                  Yes, grade my paper
                </Button>
                <Button variant="secondary" onClick={() => setConfirmSubmit(false)}>
                  Keep working
                </Button>
              </>
            )}
          </div>
        </section>
      </div>
    );
  }

  // Pre-start screen
  return (
    <div className="student-stack">
      <header className="student-section">
        <h1 className="student-h1">Timed mock</h1>
        <p className="ui-small student-muted">
          Graded on the server after you submit. Section timers lock permanently when time runs out, and answer keys never reach the browser while you take the paper.
        </p>
      </header>

      {error ? <p className="student-error">{error}</p> : null}

      <section className="ui-card student-section" aria-label="Choose mock exam">
        <h2 className="ui-heading">Exam format</h2>
        <RadioGroup
          options={PROFILE_IDS}
          value={profile}
          onChange={setProfile}
          className="onboard__choices"
          aria-label="Exam profile"
        >
          {({index, checked, optionProps}) => {
            const p = PROFILES[index];
            return (
              <button
                key={p.id}
                type="button"
                {...optionProps}
                className="onboard-card"
                data-selected={checked ? 'true' : undefined}
              >
                <span className="onboard-card__title">{p.title}</span>
                <span className="onboard-card__meta">{p.meta}</span>
              </button>
            );
          }}
        </RadioGroup>
        <Button size="lg" className="student-cta" loading={busy} onClick={() => void start()}>
          Start timed mock
        </Button>
      </section>

      {recentList.length >= 2 ? (
        <section className="ui-card student-section" aria-label="Mock score and percentile trend">
          <MockTrendChart mocks={recentList} variant="full" limit={12} heading="Score and percentile trend" />
        </section>
      ) : null}

      {recentList.length > 0 ? (
        <section className="student-section" aria-label="Recent mocks">
          <h2 className="ui-heading">Recent mocks</h2>
          <ul className="student-list">
            {recentList.map((m) => {
              const pctile = displayPercentile(m.standing);
              return (
                <li key={m.sessionId} className="student-row">
                  <div className="student-row__main">
                    <span className="student-row__title">
                      {mockProfileLabel(m.profileId)} · {formatDay(m.submittedAt.slice(0, 10))}
                    </span>
                    <span className="ui-small student-muted ui-num">
                      {m.correct} right, {m.wrong} wrong, {m.skipped} skipped
                      {pctile !== null ? ` · ${formatOrdinalPercentile(pctile)} percentile` : ''}
                    </span>
                  </div>
                  <span className="ui-num">
                    <strong>{fmtMarks(m.score)}</strong> / {fmtMarks(m.maxScore)}
                  </span>
                  <LinkButton href={`/mock/review/${m.sessionId}`} variant="ghost">
                    Review
                  </LinkButton>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
