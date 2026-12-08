'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, BookOpen, CheckCircle2 } from 'lucide-react';
import { AppShell } from '../../../components/recall/AppShell';
import { QuestionPlayer } from '../../../components/recall/QuestionPlayer';
import { useRecall } from '../../../components/recall/RecallProvider';
import {
  EmptyState,
  SkeletonCard,
  TrustStrip,
} from '../../../components/recall/UiPrimitives';
import type { RecallQuestion } from '../../../lib/recall/types';

export default function SessionPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data, loading } = useRecall();

  const sessionId = decodeURIComponent(params?.id ?? 'today');
  const [questions, setQuestions] = useState<RecallQuestion[]>([]);
  const [fetching, setFetching] = useState(true);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);
  const [stats, setStats] = useState({ total: 0, wrong: 0 });

  useEffect(() => {
    if (!data) return;
    let active = true;
    const load = async () => {
      setFetching(true);
      try {
        if (sessionId === 'today') {
          const qIds = data.todayPlan.items
            .map((i) => i.questionId)
            .filter((x): x is string => Boolean(x));
          const res = await fetch('/api/recall/questions?mode=today', { cache: 'no-store' });
          const json = (await res.json()) as { questions: RecallQuestion[] };
          const byId = new Map(json.questions.map((q) => [q.id, q]));
          const ordered = qIds
            .map((id) => byId.get(id))
            .filter((q): q is RecallQuestion => Boolean(q));
          if (active) setQuestions(ordered);
        } else if (sessionId === 'weak') {
          const weakUnits = data.mistakes
            .filter((m) => m.arm !== 'CONTROL' && m.status !== 'stable')
            .slice(0, 8)
            .map((m) => m.unitId);
          const res = await fetch('/api/recall/questions?mode=practice', { cache: 'no-store' });
          const json = (await res.json()) as { questions: RecallQuestion[] };
          const picked: RecallQuestion[] = [];
          for (const u of weakUnits) {
            const match = json.questions.find((q) => q.unitId === u);
            if (match) picked.push(match);
          }
          if (active) setQuestions(picked);
        } else if (sessionId.startsWith('pack:')) {
          const moduleKey = decodeURIComponent(sessionId.slice(5));
          const res = await fetch(
            `/api/recall/questions?mode=practice&scope=all&moduleKey=${encodeURIComponent(moduleKey)}&limit=25`,
            { cache: 'no-store' }
          );
          const json = (await res.json()) as { questions: RecallQuestion[] };
          if (active) setQuestions(json.questions);
        } else if (sessionId.startsWith('subject:')) {
          const subj = decodeURIComponent(sessionId.slice(8));
          const res = await fetch(
            `/api/recall/questions?mode=practice&scope=all&subject=${encodeURIComponent(subj)}&limit=25`,
            { cache: 'no-store' }
          );
          const json = (await res.json()) as { questions: RecallQuestion[] };
          if (active) setQuestions(json.questions);
        } else if (/^[A-Z0-9-]{3,16}$/i.test(sessionId)) {
          const res = await fetch(
            `/api/recall/questions?mode=practice&scope=all&unitId=${encodeURIComponent(sessionId.toUpperCase())}`,
            { cache: 'no-store' }
          );
          const json = (await res.json()) as { questions: RecallQuestion[] };
          if (active) setQuestions(json.questions);
        } else {
          const res = await fetch('/api/recall/questions?mode=practice&scope=all&limit=20', { cache: 'no-store' });
          const json = (await res.json()) as { questions: RecallQuestion[] };
          if (active) setQuestions(json.questions.slice(0, 20));
        }
      } finally {
        if (active) setFetching(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [sessionId, data?.profile.pilotTestCompleted]);

  const currentQuestion = questions[index];
  const currentConcept = useMemo(() => {
    if (!currentQuestion || !data) return undefined;
    return (
      data.concepts.find((c) => c.unitId === currentQuestion.unitId) ??
      (data.expansionConcepts ?? []).find((c) => c.unitId === currentQuestion.unitId)
    );
  }, [currentQuestion, data]);

  const handleRevealed = useCallback((isRev: boolean) => {
    setRevealed(isRev);
  }, []);

  const handleAnswered = useCallback((res: { correct: boolean }) => {
    setStats((prev) => ({
      total: prev.total + 1,
      wrong: prev.wrong + (res.correct ? 0 : 1),
    }));
  }, []);

  const handleNext = () => {
    if (index + 1 < questions.length) {
      setIndex((i) => i + 1);
      setRevealed(false);
    } else {
      setDone(true);
    }
  };

  const navKey = sessionId === 'today' ? 'today' : 'practice';

  // Desktop contextual right panel: Concept Note or Question Evidence appears after reveal
  const rightPanel =
    revealed && currentConcept ? (
      <div className="rc-card rc-stack" style={{ gap: 12 }}>
        <div className="rc-row" style={{ gap: 8 }}>
          <BookOpen size={16} style={{ color: 'var(--accent)' }} />
          <p className="rc-eyebrow">Concept note · {currentConcept.unitId}</p>
        </div>
        <h3 className="rc-h3">{currentConcept.title}</h3>
        <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>
          {currentConcept.coreIdea}
        </p>
        {currentConcept.examTrap && (
          <div
            className="rc-card-muted"
            style={{
              padding: '10px 12px',
              borderLeft: '3px solid var(--warning)',
              fontSize: '0.84rem',
            }}
          >
            <strong style={{ color: 'var(--warning)' }}>Exam trap: </strong>
            {currentConcept.examTrap}
          </div>
        )}
        <TrustStrip
          reviewers={currentConcept.reviewers}
          version={currentConcept.version}
          reviewedAt={currentConcept.reviewedAt}
          anchors={currentConcept.anchors}
        />
        <Link href={`/concept/${currentConcept.slug}`} className="rc-btn rc-btn-sm">
          Open full note <ArrowRight size={14} />
        </Link>
      </div>
    ) : revealed && currentQuestion ? (
      <div className="rc-card rc-stack" style={{ gap: 12 }}>
        <div className="rc-row" style={{ gap: 8 }}>
          <BookOpen size={16} style={{ color: 'var(--accent)' }} />
          <p className="rc-eyebrow">Question evidence · {currentQuestion.id}</p>
        </div>
        <h3 className="rc-h3">{currentQuestion.title}</h3>
        <div className="rc-row" style={{ gap: 6 }}>
          <span className="rc-chip rc-chip-accent">{currentQuestion.subject}</span>
          <span className="rc-chip">Tier {currentQuestion.tier}</span>
          {currentQuestion.moduleLabel && (
            <span className="rc-chip">
              {currentQuestion.moduleLabel.replace(/\s*\(Part \d+\)$/, '')}
            </span>
          )}
        </div>
        <TrustStrip
          reviewers={currentQuestion.reviewers}
          version={currentQuestion.version}
          reviewedAt={currentQuestion.reviewedAt}
          anchors={currentQuestion.anchors}
        />
        <Link href="/practice" className="rc-btn rc-btn-sm">
          Browse all MCQ packs <ArrowRight size={14} />
        </Link>
      </div>
    ) : (
      <div className="rc-card-muted rc-stack" style={{ gap: 6 }}>
        <p className="rc-eyebrow">Recall mode</p>
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-2)' }}>
          The concept note and source anchors appear here after you submit your confidence rating.
        </p>
      </div>
    );

  if (loading || fetching) {
    return (
      <AppShell activeNav="today">
        <SkeletonCard lines={6} />
      </AppShell>
    );
  }

  if (done) {
    return (
      <AppShell activeNav="today">
        <div className="rc-card-lg rc-stack" style={{ gap: 14 }}>
          <div className="rc-row" style={{ color: 'var(--success)' }}>
            <CheckCircle2 size={22} />
            <h1 className="rc-h2">Session complete</h1>
          </div>
          <div className="rc-grid-3">
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Items done</p>
              <div className="rc-mono" style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 4 }}>
                {stats.total}
              </div>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Repeat misses</p>
              <div className="rc-mono" style={{ fontSize: '1.5rem', fontWeight: 600, marginTop: 4 }}>
                {stats.wrong}
              </div>
            </div>
            <div className="rc-card-muted">
              <p className="rc-eyebrow">Next recall</p>
              <div style={{ fontSize: '0.96rem', fontWeight: 600, marginTop: 8 }}>
                {data?.todayPlan.nextRecallLabel ?? 'tomorrow, 7:00 am'}
              </div>
            </div>
          </div>
          <div className="rc-row">
            <Link href="/today" className="rc-btn rc-btn-primary">
              Back to Today
            </Link>
            <Link href="/mistakes" className="rc-btn">
              Review mistakes
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  if (!currentQuestion) {
    return (
      <AppShell activeNav="today">
        <EmptyState
          title="No eligible questions in this session"
          description="Either all items are caught up or this concept is held back until the Day-30 pilot test."
          action={
            <Link href="/today" className="rc-btn rc-btn-primary">
              Back to Today
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell activeNav={navKey} rightPanel={rightPanel}>
      <QuestionPlayer
        question={currentQuestion}
        concept={currentConcept}
        index={index}
        total={questions.length}
        mode={sessionId === 'today' ? 'today' : 'practice'}
        onRevealed={handleRevealed}
        onAnswered={handleAnswered}
        onNext={handleNext}
        onExit={() => router.push(navKey === 'practice' ? '/practice' : '/today')}
      />
    </AppShell>
  );
}
