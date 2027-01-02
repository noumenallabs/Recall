'use client';

import {useCallback, useEffect, useMemo, useState} from 'react';
import dynamic from 'next/dynamic';
import {useRouter} from 'next/navigation';
import {Button, buttonClassName, LinkButton} from '../ui/Button';
import {RadioGroup} from '../ui/RadioGroup';
import {useAnnouncer} from '../ui/LiveRegion';
import type {MockProfileId, RecentMockRow, ServerMockResult, ServerMockSession} from '../../lib/traps';
import {clearMockDraftBackup} from '../../lib/mock-answer-flusher';
import {clearMockSessionAnnotations} from '../../lib/question-tools';
import {useStudentActions} from './actions-context';
import {formatDay} from './format';
import {FocusHeader} from './FocusHeader';
import {LazyPanelBoundary, preloadWhenOnline} from './LazyPanelBoundary';
import {
  computeSectionRemainingMs,
  currentProfileScope,
  formatClock,
  getActiveSection,
  initialIndexForSession,
  isUntimedSession,
} from './mock-session-helpers';

const PROFILES: ReadonlyArray<{id: MockProfileId; title: string; meta: string}> = [
  {id: 'neet-pg', title: 'NEET-PG', meta: 'Up to 180 questions · 5 sections · +4 / −1 · break-even 20%'},
  {id: 'ini-cet', title: 'INI-CET', meta: 'Up to 200 questions · 4 sections · +1 / −⅓ · break-even 25%'},
];
const PROFILE_IDS: readonly MockProfileId[] = PROFILES.map((p) => p.id);

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

const loadMockExamRunner = () => import('./MockExamRunner').then((mod) => mod.MockExamRunner);
const MockExamRunnerLoading = () => (
  <div className="student-stack focus-session" role="status" aria-label="Loading timed mock">
    <section className="ui-card student-section">
      <p className="ui-small student-muted">Loading timed mock…</p>
    </section>
  </div>
);
const InitialLazyExamRunner = dynamic(loadMockExamRunner, {
  ssr: false,
  loading: MockExamRunnerLoading,
});

const loadMockScoreTrend = () => import('./charts/MockScoreTrend').then((mod) => mod.MockScoreTrend);
const MockScoreTrendLoading = () => (
  <section className="ui-card student-section" role="status" aria-label="Loading mock score trend">
    <p className="ui-small student-muted">Loading score trend…</p>
  </section>
);
const InitialLazyScoreTrend = dynamic(loadMockScoreTrend, {
  ssr: false,
  loading: MockScoreTrendLoading,
});

export function ServerMockFlow({
  defaultProfile = 'neet-pg',
  initialSession = null,
  recent = [],
  preview: _preview = false,
}: {
  defaultProfile?: MockProfileId;
  initialSession?: ServerMockSession | null;
  recent?: ReadonlyArray<RecentMockRow>;
  preview?: boolean;
}) {
  const {actions: act} = useStudentActions();
  const router = useRouter();
  const {announceAssertive} = useAnnouncer();
  const [profile, setProfile] = useState<MockProfileId>(initialSession?.profileId ?? defaultProfile);
  const [session, setSession] = useState<ServerMockSession | null>(initialSession);
  const [recentList, setRecentList] = useState<RecentMockRow[]>(() => [...recent]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeMockConflict, setActiveMockConflict] = useState(false);
  const [confirmDiscardConflict, setConfirmDiscardConflict] = useState(false);
  const [discardingConflict, setDiscardingConflict] = useState(false);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [LazyExamRunner, setLazyExamRunner] = useState(() => InitialLazyExamRunner);
  const [LazyScoreTrend, setLazyScoreTrend] = useState(() => InitialLazyScoreTrend);

  useEffect(() => {
    if (typeof window !== 'undefined' && recent.length > 0) {
      const scope = currentProfileScope();
      for (const row of recent) {
        clearMockDraftBackup(window.localStorage, row.sessionId, scope);
      }
    }
  }, [recent]);

  useEffect(() => {
    if (session?.pausedAt) {
      preloadWhenOnline(loadMockExamRunner);
    }
  }, [session?.pausedAt]);

  const prefetchRunner = useCallback(() => {
    preloadWhenOnline(loadMockExamRunner);
  }, []);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setActiveMockConflict(false);
    setConfirmDiscardConflict(false);
    const r = await act.startMockAction(profile);
    setBusy(false);
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not start mock.' : r.message;
      const isConflict = !r.ok && 'activeMockConflict' in r && Boolean(r.activeMockConflict);
      setError(msg);
      setActiveMockConflict(isConflict);
      announceAssertive(msg);
      return;
    }
    setConfirmDiscard(false);
    setSession(r.data);
  }

  const resumeMock = useCallback(async () => {
    if (!session || busy) return;
    setBusy(true);
    setError(null);
    const r = await act.resumeMockAction(session.sessionId);
    setBusy(false);
    if (!r.ok || !r.data) {
      const msg = r.ok ? 'Could not resume session.' : r.message;
      setError(msg);
      announceAssertive(msg);
      return;
    }
    setConfirmDiscard(false);
    setSession(r.data);
    announceAssertive('Session resumed.');
  }, [act, announceAssertive, busy, session]);

  const discardPausedMock = useCallback(async () => {
    if (!session || busy) return;
    const targetSession = session;
    setBusy(true);
    setError(null);
    const r = await act.discardMockAction(targetSession.sessionId);
    setBusy(false);
    if (!r.ok) {
      setError(r.message);
      announceAssertive(r.message);
      return;
    }
    if (typeof window !== 'undefined') {
      clearMockDraftBackup(window.localStorage, targetSession.sessionId, currentProfileScope());
      clearMockSessionAnnotations(window.sessionStorage, targetSession.sessionId);
    }
    setSession(null);
    setConfirmDiscard(false);
    announceAssertive('Session discarded.');
  }, [act, announceAssertive, busy, session]);

  const handleSessionChange = useCallback((next: ServerMockSession) => {
    setError(null);
    setConfirmDiscard(false);
    setSession(next);
  }, []);

  const handleSubmitted = useCallback((submitted: ServerMockResult, activeSession: ServerMockSession) => {
    setRecentList((prev) => {
      const nextRow: RecentMockRow = {
        sessionId: submitted.sessionId,
        profileId: submitted.profileId,
        customBlock: submitted.customBlock ?? activeSession.customBlock ?? null,
        startedAt: activeSession.startedAt,
        submittedAt: submitted.submittedAt,
        score: submitted.score,
        maxScore: submitted.maxScore,
        correct: submitted.correct,
        wrong: submitted.wrong,
        skipped: submitted.skipped,
        totalItems: submitted.totalItems,
      };
      return [nextRow, ...prev.filter((row) => row.sessionId !== submitted.sessionId)];
    });
    setConfirmDiscard(false);
    // The paper is closed: stop the timer and hide the questions while the report loads.
    setSession(null);
    setSubmittedId(submitted.sessionId);
    router.push(`/mock/result/${submitted.sessionId}`);
  }, [router]);

  const handleDiscarded = useCallback(() => {
    setError(null);
    setConfirmDiscard(false);
    setSession(null);
  }, []);

  const isPaused = Boolean(session?.pausedAt);
  const activeSection = useMemo(() => (session ? getActiveSection(session) : null), [session]);

  if (submittedId) {
    return (
      <section className="ui-card student-section" role="status">
        <p>Your mock is submitted. Opening your score report…</p>
        <LinkButton href={`/mock/result/${submittedId}`} variant="secondary">
          Open score report
        </LinkButton>
      </section>
    );
  }

  // Active exam screen (§7.1)
  if (session && !isPaused) {
    return (
      <LazyPanelBoundary
        key={`runner-${session.sessionId}`}
        label="Exam runner"
        onRetry={() =>
          setLazyExamRunner(() =>
            dynamic(loadMockExamRunner, {ssr: false, loading: MockExamRunnerLoading}),
          )
        }
      >
        <LazyExamRunner
          key={session.sessionId}
          session={session}
          onSessionChange={handleSessionChange}
          onSubmitted={handleSubmitted}
          onDiscarded={handleDiscarded}
        />
      </LazyPanelBoundary>
    );
  }

  // Pre-start & paused session screen
  const pausedItems = session?.items ?? [];
  const pausedIndex = session ? initialIndexForSession(session) : 0;
  const pausedRemainingMs = session && isPaused ? computeSectionRemainingMs(session) : 0;
  const pausedElapsedMs = session && isPaused ? pausedItems.reduce((sum, it) => sum + Math.max(0, it.elapsedMs ?? 0), 0) : 0;
  const pausedAnswered = session && isPaused ? pausedItems.filter((it) => it.selectedIndices.length > 0).length : 0;
  const pausedIsCustom = Boolean(session?.customBlock);
  const pausedIsUntimed = Boolean(session && isPaused && isUntimedSession(session, activeSection));
  const pausedSectionSize = activeSection ? activeSection.endIndex - activeSection.startIndex : pausedItems.length;
  const pausedPosInSection = activeSection ? Math.max(1, pausedIndex - activeSection.startIndex + 1) : 1;

  return (
    <div className="student-stack focus-session">
      <FocusHeader label={pausedIsUntimed ? 'Untimed exam' : 'Timed mock'} exitHref="/traps" />
      <header className="student-section">
        <h1 className="student-h1">{session && isPaused ? 'Session paused' : 'Timed mock'}</h1>
        <p className="ui-small student-muted">
          {session && isPaused
            ? pausedIsUntimed
              ? 'Your saved answers are intact. Resume when you are ready, or discard this session to start a new one.'
              : 'Your timer is frozen on the server and your saved answers are intact. Resume when you are ready, or discard this session to start a new one.'
            : 'Graded on the server after you submit. Section timers lock permanently when time runs out, and answer keys never reach the browser while you take the paper.'}
        </p>
      </header>

      {error ? (
        activeMockConflict ? (
          <div className="rd-builder-conflict" role="alert">
            <p className="ui-small student-error">{error}</p>
            {!confirmDiscardConflict ? (
              <div className="rd-builder-conflict__actions">
                <a href="/mock" className={buttonClassName('secondary')}>
                  Resume active mock
                </a>
                <Button
                  variant="danger-ghost"
                  disabled={discardingConflict}
                  onClick={() => setConfirmDiscardConflict(true)}
                >
                  Discard session
                </Button>
              </div>
            ) : (
              <div className="mp-confirm-box">
                <p className="ui-small">
                  Discard your active or paused mock session? It won’t appear in Recent mocks or score trends.
                </p>
                <div className="student-actions-row">
                  <Button
                    variant="danger-ghost"
                    loading={discardingConflict}
                    onClick={async () => {
                      setDiscardingConflict(true);
                      const res = await act.discardMockAction(null);
                      setDiscardingConflict(false);
                      if (!res.ok) {
                        setError(res.message);
                        setConfirmDiscardConflict(false);
                        announceAssertive(res.message);
                        return;
                      }
                      setError(null);
                      setActiveMockConflict(false);
                      setConfirmDiscardConflict(false);
                      announceAssertive('Session discarded.');
                    }}
                  >
                    Yes, discard session
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={discardingConflict}
                    onClick={() => setConfirmDiscardConflict(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="student-error" role="alert">{error}</p>
        )
      ) : null}

      {session && isPaused && activeSection ? (
        <section className="ui-card student-section mp-paused-card" aria-label="Paused session">
          <div className="mp-paused-card__head">
            <p className="ui-small student-muted">
              {pausedIsCustom ? 'Custom block · ' : ''}
              {session.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'}
              {pausedIsCustom && session.customBlock?.subjectSummary
                ? ` · ${session.customBlock.subjectSummary}`
                : !pausedIsCustom
                  ? ` · ${activeSection.label} of ${session.sections.length}`
                  : ''}
            </p>
            <h2 className="ui-heading">
              {pausedIsCustom ? 'Suspended custom block' : `Suspended ${session.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} mock`}
            </h2>
          </div>

          <dl className="mp-paused-card__stats ui-num">
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">{pausedIsUntimed ? 'Time elapsed' : 'Time remaining'}</dt>
              <dd className="mp-paused-card__value">{formatClock(pausedIsUntimed ? pausedElapsedMs : pausedRemainingMs)}</dd>
            </div>
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">Answered</dt>
              <dd className="mp-paused-card__value">
                {pausedAnswered} / {pausedItems.length}
              </dd>
            </div>
            <div className="mp-paused-card__stat">
              <dt className="ui-small student-muted">Current question</dt>
              <dd className="mp-paused-card__value">
                Q {pausedPosInSection} of {pausedSectionSize}
              </dd>
            </div>
          </dl>

          <div className="mp-paused-card__actions">
            <Button
              size="lg"
              className="student-cta"
              loading={busy}
              onMouseEnter={prefetchRunner}
              onFocus={prefetchRunner}
              onClick={() => void resumeMock()}
            >
              Resume session
            </Button>
            {!confirmDiscard ? (
              <Button
                variant="danger-ghost"
                disabled={busy}
                onClick={() => setConfirmDiscard(true)}
              >
                Discard session
              </Button>
            ) : (
              <div className="mp-confirm-box" role="alert">
                <p className="ui-small">
                  Discard this suspended {pausedIsCustom ? 'custom block' : 'mock'}? It will be cleared permanently and won’t appear in Recent mocks or score trends.
                </p>
                <div className="student-actions-row">
                  <Button variant="danger-ghost" loading={busy} onClick={() => void discardPausedMock()}>
                    Yes, discard session
                  </Button>
                  <Button variant="secondary" disabled={busy} onClick={() => setConfirmDiscard(false)}>
                    Keep paused
                  </Button>
                </div>
              </div>
            )}
          </div>
        </section>
      ) : (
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
          <Button
            size="lg"
            className="student-cta"
            loading={busy}
            onMouseEnter={prefetchRunner}
            onFocus={prefetchRunner}
            onClick={() => void start()}
          >
            Start timed mock
          </Button>
        </section>
      )}

      {recentList.length >= 2 ? (
        <LazyPanelBoundary
          key="mock-score-trend"
          label="Mock score trend"
          onRetry={() =>
            setLazyScoreTrend(() =>
              dynamic(loadMockScoreTrend, {ssr: false, loading: MockScoreTrendLoading}),
            )
          }
        >
          <LazyScoreTrend mocks={recentList} showEmptyState={false} className="ui-card" />
        </LazyPanelBoundary>
      ) : null}

      {recentList.length > 0 ? (
        <section className="student-section" aria-label="Recent mocks">
          <h2 className="ui-heading">Recent mocks</h2>
          <ul className="student-list">
            {recentList.map((m) => (
              <li key={m.sessionId} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">
                    {m.customBlock ? 'Custom block · ' : ''}
                    {m.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · {formatDay(m.submittedAt.slice(0, 10))}
                  </span>
                  <span className="ui-small student-muted ui-num">
                    {m.customBlock?.subjectSummary ? `${m.customBlock.subjectSummary} · ${m.totalItems} Q · ` : ''}
                    {m.correct} right, {m.wrong} wrong, {m.skipped} skipped
                  </span>
                </div>
                <span className="ui-num">
                  <strong>{fmtMarks(m.score)}</strong> / {fmtMarks(m.maxScore)}
                </span>
                <div className="mp-recent-actions">
                  <LinkButton href={`/mock/result/${m.sessionId}`} variant="secondary">
                    Score report
                  </LinkButton>
                  <LinkButton href={`/mock/review/${m.sessionId}`} variant="ghost">
                    Review
                  </LinkButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
