'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {ChevronLeft, Lock} from 'lucide-react';
import {Button, ConfidenceStrip, LinkButton, OptionButton, Palette, Sheet, type Confidence} from '../ui';
import type {MockProfileId, RecentMockRow, ServerMockItem, ServerMockResult, ServerMockSession} from '../../lib/traps';
import {
  aggregateSaveStatus,
  clampActiveSection,
  computeResumeIndex,
  normalizeMockSections,
  type ItemSaveState,
} from '../../lib/mock-flow-helpers';
import {createMockAnswerFlusher, type MockAnswerFlusher} from '../../lib/mock-answer-flusher';
import {chooseOption, previewActions, realActions, type StudentActions} from './actions';
import {formatDay} from './format';

const PROFILES: ReadonlyArray<{id: MockProfileId; title: string; meta: string}> = [
  {id: 'neet-pg', title: 'NEET-PG', meta: 'Up to 180 questions · 5 sections · +4 / −1 · break-even 20%'},
  {id: 'ini-cet', title: 'INI-CET', meta: 'Up to 200 questions · 4 sections · +1 / −⅓ · break-even 25%'},
];

const letter = (i: number) => String.fromCharCode(65 + i);

const POS_STORAGE_PREFIX = 'recall.mock.pos.';

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function computeInitialRemainingMs(s: ServerMockSession | null): number {
  if (!s) return 0;
  const serverDelta = Date.parse(s.deadlineAt) - Date.parse(s.serverNow);
  return Math.max(0, Number.isFinite(serverDelta) ? serverDelta : 0);
}

function computeInitialTimerConfig(s: ServerMockSession | null): {deadlineEpoch: number; initialRemainingMs: number} {
  const initialRemainingMs = computeInitialRemainingMs(s);
  return {
    deadlineEpoch: s ? Date.now() + initialRemainingMs : 0,
    initialRemainingMs,
  };
}

export type MockFlowActions = Pick<
  StudentActions,
  'startMockAction' | 'saveMockAnswerAction' | 'saveMockAnswersAction' | 'lockMockSectionAction' | 'submitMockAction'
>;

export function MockCountdownTimer({
  deadlineEpoch,
  initialRemainingMs,
  onExpire,
}: {
  deadlineEpoch: number;
  initialRemainingMs: number;
  onExpire: () => void;
}) {
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, initialRemainingMs));
  const [lowTimeAnnounced, setLowTimeAnnounced] = useState(false);
  const onExpireRef = useRef(onExpire);
  const expiredRef = useRef(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    const initialLeft = Math.max(0, deadlineEpoch - Date.now());
    if (initialRemainingMs <= 0 || initialLeft === 0) {
      setRemainingMs(0);
      if (!expiredRef.current) {
        expiredRef.current = true;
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
          onExpireRef.current();
        }
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [deadlineEpoch, initialRemainingMs]);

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
  recent = [],
  initialSession = null,
  preview = false,
  actions: actionsProp,
}: {
  defaultProfile?: MockProfileId;
  recent?: ReadonlyArray<RecentMockRow>;
  initialSession?: ServerMockSession | null;
  preview?: boolean;
  actions?: MockFlowActions;
}) {
  const actions = actionsProp ?? (preview ? previewActions : realActions);
  const router = useRouter();
  const initialSections = useMemo(
    () => (initialSession ? normalizeMockSections(initialSession.sections, initialSession.items.length) : []),
    [initialSession],
  );
  const initialSectionIdx = clampActiveSection(initialSession?.activeSection, initialSections);
  const initialResumeIdx = initialSession
    ? computeResumeIndex(initialSession.items, initialSections[initialSectionIdx])
    : 0;

  const [profile, setProfile] = useState<MockProfileId>(initialSession?.profileId ?? defaultProfile);
  const [session, setSession] = useState<ServerMockSession | null>(initialSession);
  const [items, setItems] = useState<ServerMockItem[]>(initialSession?.items ?? []);
  const [activeSectionIndex, setActiveSectionIndex] = useState<number>(initialSectionIdx);
  const [currentIndex, setCurrentIndex] = useState<number>(initialResumeIdx);
  const [timerConfig, setTimerConfig] = useState<{deadlineEpoch: number; initialRemainingMs: number}>(() =>
    computeInitialTimerConfig(initialSession),
  );
  const [result, setResult] = useState<ServerMockResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [confirmLockSection, setConfirmLockSection] = useState(false);
  const [saveStates, setSaveStates] = useState<Record<number, ItemSaveState>>({});
  const [saveErrors, setSaveErrors] = useState<Record<number, string>>({});

  const itemsRef = useRef<ServerMockItem[]>(items);
  itemsRef.current = items;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const saveStatesRef = useRef<Record<number, ItemSaveState>>(saveStates);
  saveStatesRef.current = saveStates;
  const flusherRef = useRef<MockAnswerFlusher | null>(null);
  const flusherSessionIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const prevIndexRef = useRef<number | null>(initialSession ? initialResumeIdx : null);

  const sections = useMemo(
    () => (session ? normalizeMockSections(session.sections, items.length) : []),
    [session, items.length],
  );
  const activeSection = sections[activeSectionIndex] ?? sections[0];
  const isFinalSection = sections.length <= 1 || activeSectionIndex >= sections.length - 1;

  function updateSaveState(itemIndex: number, nextState: ItemSaveState, errorMsg?: string) {
    setSaveStates((prev) => {
      const updated = {...prev, [itemIndex]: nextState};
      saveStatesRef.current = updated;
      return updated;
    });
    setSaveErrors((prev) => {
      if (nextState === 'failed') {
        return {...prev, [itemIndex]: errorMsg || 'Could not save answer.'};
      }
      if (!(itemIndex in prev)) return prev;
      const copy = {...prev};
      delete copy[itemIndex];
      return copy;
    });
  }

  function ensureFlusher(sessionId: string): MockAnswerFlusher {
    if (flusherRef.current && flusherSessionIdRef.current === sessionId) {
      return flusherRef.current;
    }
    flusherRef.current?.dispose();
    const next = createMockAnswerFlusher({
      saveBatch: async (answers) => {
        const indices = answers.map((a) => a.itemIndex);
        for (const idx of indices) {
          updateSaveState(idx, 'saving');
        }
        const r = await actionsRef.current.saveMockAnswersAction({sessionId, answers});
        if (r.ok) {
          for (const idx of indices) {
            updateSaveState(idx, 'saved');
          }
          return {ok: true};
        }
        const msg = r.message || 'Could not save your latest answers. Check your connection and try again.';
        for (const idx of indices) {
          updateSaveState(idx, 'failed', msg);
        }
        return {ok: false, message: msg};
      },
    });
    flusherRef.current = next;
    flusherSessionIdRef.current = sessionId;
    return next;
  }

  useEffect(() => {
    if (!session) {
      flusherRef.current?.dispose();
      flusherRef.current = null;
      flusherSessionIdRef.current = null;
      return;
    }
    ensureFlusher(session.sessionId);
    return () => {
      flusherRef.current?.dispose();
      flusherRef.current = null;
      flusherSessionIdRef.current = null;
    };
  }, [session?.sessionId]);

  // Restore exact tab-local question position on reload if it falls within the active section.
  useEffect(() => {
    if (!initialSession) return;
    setTimerConfig(computeInitialTimerConfig(initialSession));
    try {
      const raw = window.sessionStorage.getItem(`${POS_STORAGE_PREFIX}${initialSession.sessionId}`);
      if (raw !== null) {
        const parsed = Number.parseInt(raw, 10);
        const restored = computeResumeIndex(initialSession.items, initialSections[initialSectionIdx], parsed);
        setCurrentIndex(restored);
      }
    } catch {
      // sessionStorage may be unavailable in restricted contexts
    }
  }, [initialSession, initialSections, initialSectionIdx]);

  // Persist current question index for same-tab refresh resume.
  useEffect(() => {
    if (!session) return;
    try {
      window.sessionStorage.setItem(`${POS_STORAGE_PREFIX}${session.sessionId}`, String(currentIndex));
    } catch {
      // ignore storage errors
    }
  }, [session, currentIndex]);

  // Browser tab-close / reload guard while an exam session is active.
  useEffect(() => {
    if (!session) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [session]);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const r = await actions.startMockAction(profile);
    setBusy(false);
    if (!r.ok || !r.data) {
      setError(r.ok ? 'Could not start mock.' : r.message);
      return;
    }
    const s = r.data;
    setTimerConfig(computeInitialTimerConfig(s));
    const nextSections = normalizeMockSections(s.sections, s.items.length);
    const nextSectionIdx = clampActiveSection(s.activeSection, nextSections);
    const resumeIdx = computeResumeIndex(s.items, nextSections[nextSectionIdx]);
    ensureFlusher(s.sessionId);
    submittingRef.current = false;
    prevIndexRef.current = resumeIdx;
    setSaveStates({});
    saveStatesRef.current = {};
    setSaveErrors({});
    setSession(s);
    setItems(s.items);
    itemsRef.current = s.items;
    setActiveSectionIndex(nextSectionIdx);
    setCurrentIndex(resumeIdx);
    setResult(null);
    setConfirmSubmit(false);
    setConfirmExit(false);
    setConfirmLockSection(false);
  }

  function goToQuestion(nextIndex: number) {
    setCurrentIndex(nextIndex);
    void flusherRef.current?.flushNow();
  }

  async function retryFailedSaves(): Promise<boolean> {
    setError(null);
    const flushed = await flusherRef.current?.drain();
    return Boolean(!flushed || flushed.ok);
  }

  async function flushPendingSaves(): Promise<{ok: boolean; message?: string}> {
    const flushed = await flusherRef.current?.drain();
    if (!flushed) return {ok: true};
    return flushed;
  }

  async function lockCurrentSection() {
    if (!session || busy || isFinalSection) return;
    setBusy(true);
    setError(null);
    const flushed = await flushPendingSaves();
    if (!flushed.ok) {
      setBusy(false);
      setConfirmLockSection(false);
      setError(
        flushed.message ||
          'Some answers in this section could not be saved. Use Retry save before locking the section.',
      );
      return;
    }
    const r = await actions.lockMockSectionAction(session.sessionId, activeSectionIndex);
    setBusy(false);
    if (!r.ok) {
      setError(r.message || 'Could not lock section. Please try again.');
      return;
    }
    const nextSectionIdx = clampActiveSection(r.data?.activeSection ?? activeSectionIndex + 1, sections);
    setActiveSectionIndex(nextSectionIdx);
    const nextSection = sections[nextSectionIdx];
    if (nextSection) {
      setCurrentIndex(nextSection.startIndex);
    }
    setConfirmLockSection(false);
  }

  async function finishMock(reason: 'manual' | 'timer' = 'manual') {
    if (!session || submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setError(null);
    const flushed = await flushPendingSaves();
    if (!flushed.ok) {
      if (reason === 'manual' || flushed.message !== 'The time limit for this mock has passed.') {
        submittingRef.current = false;
        setBusy(false);
        setConfirmSubmit(false);
        setError(
          flushed.message || 'Some answers could not be saved. Use Retry save before submitting your mock.',
        );
        return;
      }
    }
    const submitAction = actionsProp
      ? actionsProp.submitMockAction
      : preview
        ? previewActions.submitMockAction
        : realActions.submitMockAction;
    const r = await submitAction(session.sessionId);
    submittingRef.current = false;
    setBusy(false);
    if (!r.ok || !r.data) {
      setError(r.ok ? 'Could not submit mock.' : r.message);
      return;
    }
    try {
      window.sessionStorage.removeItem(`${POS_STORAGE_PREFIX}${session.sessionId}`);
    } catch {
      // ignore storage errors
    }
    flusherRef.current?.dispose();
    flusherRef.current = null;
    flusherSessionIdRef.current = null;
    setResult(r.data);
    setSession(null);
    setConfirmSubmit(false);
    setConfirmExit(false);
    setConfirmLockSection(false);
    setSaveStates({});
    saveStatesRef.current = {};
    setSaveErrors({});
  }

  const saveSummary = useMemo(() => aggregateSaveStatus(saveStates), [saveStates]);

  const sectionItems = useMemo(() => {
    if (!activeSection) return [];
    return items.slice(activeSection.startIndex, activeSection.endIndex);
  }, [items, activeSection]);

  useEffect(() => {
    if (!session) {
      prevIndexRef.current = null;
      return;
    }
    if (prevIndexRef.current !== null && prevIndexRef.current !== currentIndex) {
      void flusherRef.current?.flushNow();
    }
    prevIndexRef.current = currentIndex;
  }, [session, currentIndex]);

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
  const paletteItems = useMemo(
    () =>
      sectionItems.map((it, localIdx) => ({
        index: it.itemIndex,
        label: String(localIdx + 1),
        answered: it.selectedIndices.length > 0,
        marked: it.marked,
      })),
    [sectionItems],
  );

  const sectionAnsweredCount = useMemo(
    () => sectionItems.filter((it) => it.selectedIndices.length > 0).length,
    [sectionItems],
  );
  const sectionMarkedCount = useMemo(
    () => sectionItems.filter((it) => it.marked).length,
    [sectionItems],
  );
  const totalAnsweredCount = useMemo(
    () => items.filter((it) => it.selectedIndices.length > 0).length,
    [items],
  );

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

    return (
      <div className="student-stack">
        <div className="mp-mock-lobby-nav">
          <LinkButton href="/" variant="ghost">
            <ChevronLeft size={16} aria-hidden="true" focusable="false" />
            Back to Home
          </LinkButton>
        </div>

        <header className="student-section">
          <p className="ui-small student-muted">{result.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · Server-graded</p>
          <h1 className="student-h1">Where the marks went</h1>
          <p className="ui-num">
            <strong>{fmtMarks(result.score)} / {fmtMarks(result.maxScore)}</strong> · {result.correct} right, {result.wrong} wrong, {result.skipped} skipped.
          </p>
        </header>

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

        {result.wrong > 0 ? (
          <LinkButton href={`/mock/review/${result.sessionId}`} variant="secondary">
            Review wrong answers
          </LinkButton>
        ) : null}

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

  // Active exam screen (§7.1 — Focus Mode)
  if (session && activeSection && items[currentIndex]) {
    const item = items[currentIndex];
    const profileLabel = session.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG';
    const sectionStart = activeSection.startIndex;
    const sectionEnd = activeSection.endIndex;
    const sectionLen = Math.max(1, sectionEnd - sectionStart);
    const posInSection = Math.max(1, Math.min(sectionLen, currentIndex - sectionStart + 1));
    const saveStatusLabel =
      saveSummary.status === 'failed'
        ? 'Unsaved changes'
        : saveSummary.status === 'saving'
          ? 'Saving...'
          : 'All answers saved';
    const failedCount = saveSummary.failedIndices.length;
    const firstFailedError = failedCount > 0 ? saveErrors[saveSummary.failedIndices[0]] : null;

    function updateCurrent(patch: Partial<ServerMockItem>) {
      const current = itemsRef.current[currentIndex] ?? item;
      const next = {...current, ...patch, visited: true};
      const updated = itemsRef.current.map((it, idx) => (idx === currentIndex ? next : it));
      itemsRef.current = updated;
      setItems(updated);
      updateSaveState(next.itemIndex, 'saving');
      if (session) {
        ensureFlusher(session.sessionId).markDirty({
          itemIndex: next.itemIndex,
          selectedIndices: next.selectedIndices,
          confidence: next.confidence,
          marked: next.marked,
          visited: true,
        });
      }
    }

    return (
      <div className="student-stack focus-session mp-mock-shell">
        <header className="mp-mock-bar" data-purpose="exam-focus-header">
          <div className="mp-mock-bar__left">
            <button
              type="button"
              className="mp-mock-exit"
              onClick={() => setConfirmExit(true)}
            >
              <ChevronLeft size={16} aria-hidden="true" focusable="false" />
              <span>Exit exam</span>
            </button>
            <span className="mp-mock-divider" aria-hidden="true" />
            <h1 className="ui-small ui-num mp-mock-bar__title">
              <strong className="mp-mock-meta__exam">{profileLabel}</strong>
              <span className="mp-mock-meta__sep" aria-hidden="true">·</span>
              <span className="mp-mock-meta__sec">
                Section {activeSectionIndex + 1} of {sections.length}
              </span>
              <span className="mp-mock-meta__sep" aria-hidden="true">·</span>
              <span>Q {posInSection} of {sectionLen}</span>
              {item.subject ? (
                <>
                  <span className="mp-mock-meta__sep" aria-hidden="true">·</span>
                  <span className="mp-mock-meta__subj">{item.subject}</span>
                </>
              ) : null}
            </h1>
          </div>

          <div className="mp-mock-bar__right">
            <span
              className="mp-mock-save"
              data-state={saveSummary.status}
              role="status"
              aria-live="polite"
            >
              <span className="mp-mock-save__dot" aria-hidden="true" />
              <span>{saveStatusLabel}</span>
            </span>
            <MockCountdownTimer
              key={session.sessionId}
              deadlineEpoch={timerConfig.deadlineEpoch}
              initialRemainingMs={timerConfig.initialRemainingMs}
              onExpire={() => void finishMock('timer')}
            />
          </div>
        </header>

        {sections.length > 1 ? (
          <nav
            aria-label="Exam sections"
            className="mp-mock-sections"
            style={{gridTemplateColumns: `repeat(${sections.length}, minmax(0, 1fr))`}}
          >
            {sections.map((sec, idx) => {
              const state = idx < activeSectionIndex ? 'completed' : idx === activeSectionIndex ? 'active' : 'locked';
              return (
                <div
                  key={sec.index}
                  className="mp-mock-section-tab"
                  data-state={state}
                  aria-current={state === 'active' ? 'step' : undefined}
                >
                  {state !== 'active' ? (
                    <Lock size={13} aria-hidden="true" focusable="false" />
                  ) : null}
                  <span className="mp-mock-section-tab__full">{sec.label}</span>
                  <span className="mp-mock-section-tab__short">S{idx + 1}</span>
                </div>
              );
            })}
          </nav>
        ) : null}

        {failedCount > 0 ? (
          <div className="mp-mock-banner" role="alert">
            <div className="mp-mock-banner__text">
              <strong>
                {failedCount === 1
                  ? '1 answer could not be saved.'
                  : `${failedCount} answers could not be saved.`}
              </strong>{' '}
              <span>
                {firstFailedError ? `${firstFailedError} ` : ''}
                Your selections remain on screen until retry succeeds.
              </span>
            </div>
            <Button
              variant="secondary"
              loading={saveSummary.savingCount > 0}
              onClick={() => void retryFailedSaves()}
            >
              Retry save
            </Button>
          </div>
        ) : null}

        {error ? <p className="student-error" role="alert">{error}</p> : null}

        <div className="mp-quiz-split">
          <div className="mp-quiz-split__left">
            <h2 className="student-stem">{item.stem}</h2>
          </div>
          <div className="mp-quiz-split__right">
            <div
              role={item.selectionKind === 'multiple' ? 'group' : 'radiogroup'}
              aria-label="Options"
              className="student-options"
            >
              {item.options.map((opt, idx) => (
                <OptionButton
                  key={idx}
                  letter={letter(idx)}
                  state={item.selectedIndices.includes(idx) ? 'selected' : 'idle'}
                  role={item.selectionKind === 'multiple' ? 'checkbox' : 'radio'}
                  aria-checked={item.selectedIndices.includes(idx)}
                  onClick={() =>
                    updateCurrent({
                      selectedIndices: chooseOption(item.selectedIndices, idx, item.selectionKind === 'multiple'),
                    })
                  }
                >
                  {opt}
                </OptionButton>
              ))}
            </div>

            <div className="student-question__confidence">
              <p className="ui-small"><strong>How sure are you?</strong></p>
              <ConfidenceStrip
                label="How sure are you?"
                value={item.confidence}
                disabled={item.selectedIndices.length === 0}
                onChange={(val: Confidence) => updateCurrent({confidence: val})}
              />
            </div>

            <div className="mp-mock-actions">
              <div className="mp-mock-actions__group">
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
              </div>
              <div className="mp-mock-actions__group">
                <Button
                  variant="secondary"
                  disabled={currentIndex <= sectionStart}
                  onClick={() => goToQuestion(Math.max(sectionStart, currentIndex - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="secondary"
                  disabled={currentIndex >= sectionEnd - 1}
                  onClick={() => goToQuestion(Math.min(sectionEnd - 1, currentIndex + 1))}
                >
                  Next
                </Button>
              </div>
            </div>
          </div>
        </div>

        <section className="ui-card student-section" aria-label="Paper navigation">
          <div className="mp-mock-palette-head">
            <h2 className="ui-heading">
              {sections.length > 1
                ? `${activeSection.label} palette (locked sections cannot be reopened)`
                : 'Question palette'}
            </h2>
          </div>

          <Palette
            key={activeSectionIndex}
            items={paletteItems}
            currentIndex={currentIndex}
            onSelect={setCurrentIndex}
          />

          <div className="mp-mock-palette-foot">
            {!isFinalSection ? (
              <Button
                size="lg"
                className="student-cta"
                disabled={busy}
                onClick={() => setConfirmLockSection(true)}
              >
                Lock {activeSection.label} &amp; continue
              </Button>
            ) : (
              <Button
                size="lg"
                className="student-cta"
                disabled={busy}
                onClick={() => setConfirmSubmit(true)}
              >
                Submit mock
              </Button>
            )}
          </div>
        </section>

        <Sheet
          open={confirmExit}
          onClose={() => setConfirmExit(false)}
          title="Exit exam?"
        >
          <div className="student-stack">
            <p className="ui-small">
              Your saved answers stay intact and you can resume from Timed mock. The exam timer keeps running while you are away.
            </p>
            {failedCount > 0 ? (
              <p className="student-error" role="alert">
                {failedCount === 1
                  ? '1 answer has not been saved yet. Retry save before leaving so you do not lose it.'
                  : `${failedCount} answers have not been saved yet. Retry save before leaving so you do not lose them.`}
              </p>
            ) : null}
            <div className="student-actions-row">
              <Button onClick={() => setConfirmExit(false)}>Stay in exam</Button>
              <Button
                variant="secondary"
                onClick={() => {
                  setConfirmExit(false);
                  router.push('/');
                }}
              >
                Exit to Home
              </Button>
            </div>
          </div>
        </Sheet>

        <Sheet
          open={confirmLockSection}
          onClose={() => setConfirmLockSection(false)}
          title={`Lock ${activeSection.label}?`}
        >
          <div className="student-stack">
            <p className="ui-small ui-num">
              <strong>{sectionAnsweredCount} of {sectionLen}</strong> answered
              {sectionMarkedCount > 0 ? ` · ${sectionMarkedCount} marked for review` : ''}.
            </p>
            <p className="ui-small student-muted">
              Once locked, you cannot return to {activeSection.label}. You will move straight to{' '}
              {sections[activeSectionIndex + 1]?.label ?? `Section ${activeSectionIndex + 2}`}.
            </p>
            <div className="student-actions-row">
              <Button loading={busy} onClick={() => void lockCurrentSection()}>
                Lock {activeSection.label}
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setConfirmLockSection(false)}>
                Keep working
              </Button>
            </div>
          </div>
        </Sheet>

        <Sheet
          open={confirmSubmit}
          onClose={() => setConfirmSubmit(false)}
          title="Submit mock exam?"
        >
          <div className="student-stack">
            <p className="ui-small ui-num">
              <strong>{totalAnsweredCount} of {items.length}</strong> questions answered across the paper.
            </p>
            <p className="ui-small student-muted">
              Your paper will be graded on the server immediately and cannot be reopened.
            </p>
            <div className="student-actions-row">
              <Button loading={busy} onClick={() => void finishMock('manual')}>
                Yes, grade my paper
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => setConfirmSubmit(false)}>
                Keep working
              </Button>
            </div>
          </div>
        </Sheet>
      </div>
    );
  }

  // Pre-start lobby screen
  return (
    <div className="student-stack">
      <div className="mp-mock-lobby-nav">
        <LinkButton href="/" variant="ghost">
          <ChevronLeft size={16} aria-hidden="true" focusable="false" />
          Back to Home
        </LinkButton>
      </div>

      <header className="student-section">
        <h1 className="student-h1">Timed mock</h1>
        <p className="ui-small student-muted">
          Graded on the server after you submit. Answer keys never reach the browser while you take the paper.
        </p>
      </header>

      {error ? <p className="student-error" role="alert">{error}</p> : null}

      <section className="ui-card student-section" aria-label="Choose mock exam">
        <h2 className="ui-heading">Exam format</h2>
        <div className="onboard__choices" role="radiogroup" aria-label="Exam profile">
          {PROFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              className="onboard-card"
              aria-checked={profile === p.id}
              data-selected={profile === p.id ? 'true' : undefined}
              onClick={() => setProfile(p.id)}
            >
              <span className="onboard-card__title">{p.title}</span>
              <span className="onboard-card__meta">{p.meta}</span>
            </button>
          ))}
        </div>
        <Button size="lg" className="student-cta" loading={busy} onClick={() => void start()}>
          Start timed mock
        </Button>
      </section>

      {recent.length > 0 ? (
        <section className="student-section" aria-label="Recent mocks">
          <h2 className="ui-heading">Recent mocks</h2>
          <ul className="student-list">
            {recent.map((m) => (
              <li key={m.sessionId} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">
                    {m.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · {formatDay(m.submittedAt.slice(0, 10))}
                  </span>
                  <span className="ui-small student-muted ui-num">
                    {m.correct} right, {m.wrong} wrong, {m.skipped} skipped
                  </span>
                </div>
                <span className="ui-num">
                  <strong>{fmtMarks(m.score)}</strong> / {fmtMarks(m.maxScore)}
                </span>
                {m.wrong > 0 ? (
                  <LinkButton href={`/mock/review/${m.sessionId}`} variant="ghost">
                    Review
                  </LinkButton>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
