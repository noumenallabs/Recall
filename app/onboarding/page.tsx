'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useRecall } from '../../components/recall/RecallProvider';
import type { ExamTarget, StudyStage } from '../../lib/recall/types';

const RESOURCES = ['Marrow', 'PrepLadder', 'Cerebellum', 'DAMS', 'Anki', 'Textbooks', 'Other'];

export default function OnboardingPage() {
  const router = useRouter();
  const { data, updateProfile, notify } = useRecall();

  const [step, setStep] = useState(data?.profile.onboardingStep ?? 1);
  const [email, setEmail] = useState(data?.profile.email ?? 'ananya.rao@recall-pilot.local');
  const [examTarget, setExamTarget] = useState<ExamTarget>(data?.profile.examTarget ?? 'Both');
  const [examDate, setExamDate] = useState(data?.profile.examDate ?? '2027-05-16');
  const [stage, setStage] = useState<StudyStage>(data?.profile.stage ?? 'Intern');
  const [dailyMinutes, setDailyMinutes] = useState<10 | 20 | 30 | 45>(
    data?.profile.dailyMinutes ?? 20
  );
  const [resources, setResources] = useState<string[]>(
    data?.profile.resourcesUsed ?? ['Marrow', 'PrepLadder', 'Anki']
  );
  const [coreConsent, setCoreConsent] = useState(true);
  const [pilotConsent, setPilotConsent] = useState(true);
  const [aiConsent, setAiConsent] = useState(false);

  const goStep = async (nextStep: number) => {
    setStep(nextStep);
    await updateProfile({
      email,
      examTarget,
      examDate: examDate || null,
      stage,
      dailyMinutes,
      resourcesUsed: resources,
      onboardingStep: nextStep,
      consents: {
        core: coreConsent,
        pilotResearch: pilotConsent,
        aiProcessing: aiConsent,
        updatedAt: new Date().toISOString(),
      },
    });
  };

  const finish = async (dest: '/diagnostic' | '/today') => {
    await updateProfile({
      email,
      examTarget,
      examDate: examDate || null,
      stage,
      dailyMinutes,
      resourcesUsed: resources,
      onboardingCompleted: true,
      onboardingStep: 7,
      consents: {
        core: coreConsent,
        pilotResearch: pilotConsent,
        aiProcessing: aiConsent,
        updatedAt: new Date().toISOString(),
      },
    });
    notify('Setup saved.');
    router.push(dest);
  };

  const toggleResource = (r: string) => {
    setResources((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  };

  return (
    <main
      style={{
        minHeight: '100dvh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div className="rc-card-lg rc-stack" style={{ width: '100%', maxWidth: 520, gap: 20 }}>
        <div className="rc-between">
          <div className="rc-row" style={{ gap: 8 }}>
            <span className="rc-brand-mark">R</span>
            <strong>Recall</strong>
          </div>
          <span className="rc-mono" style={{ fontSize: '0.82rem', color: 'var(--text-3)' }}>
            Step {step} / 7
          </span>
        </div>

        {/* Thin step bar */}
        <div style={{ height: 3, background: 'var(--surface-2)', borderRadius: 999 }}>
          <div
            style={{
              height: '100%',
              width: `${Math.round((step / 7) * 100)}%`,
              background: 'var(--accent)',
              borderRadius: 999,
            }}
          />
        </div>

        {step === 1 && (
          <div className="rc-stack">
            <h1 className="rc-h1">Turn every mistake into something you won&apos;t miss again.</h1>
            <p style={{ margin: 0, color: 'var(--text-2)' }}>
              Takes under 3 minutes. Works alongside Marrow, PrepLadder, Cerebellum, and Anki.
            </p>
            <label className="rc-stack" style={{ gap: 6 }}>
              <span className="rc-eyebrow">Email address (OTP sign-in)</span>
              <input
                className="rc-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button type="button" className="rc-btn rc-btn-primary" onClick={() => void goStep(2)}>
              Continue <ArrowRight size={16} />
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="rc-stack">
            <h1 className="rc-h2">Which exam are you preparing for?</h1>
            <div className="rc-row">
              {(['NEET PG', 'INI-CET', 'Both'] as ExamTarget[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={examTarget === t}
                  onClick={() => setExamTarget(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <label className="rc-stack" style={{ gap: 6 }}>
              <span className="rc-eyebrow">Target exam date (optional)</span>
              <input
                className="rc-input"
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
              />
            </label>
          </div>
        )}

        {step === 3 && (
          <div className="rc-stack">
            <h1 className="rc-h2">What is your current stage?</h1>
            <div className="rc-stack" style={{ gap: 8 }}>
              {(['Final year', 'Intern', 'Post-intern', 'Repeat attempt'] as StudyStage[]).map(
                (s) => (
                  <button
                    key={s}
                    type="button"
                    className="rc-option"
                    data-state={stage === s ? 'selected' : 'idle'}
                    onClick={() => setStage(s)}
                  >
                    <span style={{ fontWeight: 600 }}>{s}</span>
                  </button>
                )
              )}
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="rc-stack">
            <h1 className="rc-h2">Daily revision cap</h1>
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '0.9rem' }}>
              Recall fits your highest-priority misses into this window. Editable anytime from Today.
            </p>
            <div className="rc-grid-2">
              {([10, 20, 30, 45] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  className="rc-option"
                  data-state={dailyMinutes === m ? 'selected' : 'idle'}
                  onClick={() => setDailyMinutes(m)}
                >
                  <span className="rc-mono" style={{ fontWeight: 600 }}>
                    {m} min
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 5 && (
          <div className="rc-stack">
            <h1 className="rc-h2">What resources do you use now?</h1>
            <p style={{ margin: 0, color: 'var(--text-2)', fontSize: '0.9rem' }}>
              These become your one-tap source chips when logging a miss.
            </p>
            <div className="rc-row">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  type="button"
                  className="rc-toggle-chip"
                  data-selected={resources.includes(r)}
                  onClick={() => toggleResource(r)}
                >
                  {resources.includes(r) && <Check size={14} />}
                  {r}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 6 && (
          <div className="rc-stack">
            <h1 className="rc-h2">Data &amp; pilot consent</h1>
            <label className="rc-card-muted rc-row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={coreConsent}
                onChange={(e) => setCoreConsent(e.target.checked)}
              />
              <span style={{ fontSize: '0.88rem' }}>
                <strong>Core scheduling (required):</strong> Store my attempts, confidence ratings, and private miss notes.
              </span>
            </label>
            <label className="rc-card-muted rc-row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={pilotConsent}
                onChange={(e) => setPilotConsent(e.target.checked)}
              />
              <span style={{ fontSize: '0.88rem' }}>
                <strong>Cardiovascular pilot (required):</strong> Hold back half of my missed concepts for 30 days to measure real transfer.
              </span>
            </label>
            <label className="rc-card-muted rc-row" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(e) => setAiConsent(e.target.checked)}
              />
              <span style={{ fontSize: '0.88rem' }}>
                <strong>AI processing (optional, off by default):</strong> Not required for any study session.
              </span>
            </label>
          </div>
        )}

        {step === 7 && (
          <div className="rc-stack">
            <h1 className="rc-h2">Cardiovascular diagnostic</h1>
            <p style={{ margin: 0, color: 'var(--text-2)' }}>
              50 original cardiovascular questions in sets of 10. Stop anytime and resume where you left off.
            </p>
            <div className="rc-row">
              <button
                type="button"
                className="rc-btn rc-btn-primary"
                onClick={() => void finish('/diagnostic')}
              >
                Start diagnostic now <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="rc-btn"
                onClick={() => void finish('/today')}
              >
                Go to Today
              </button>
            </div>
          </div>
        )}

        {step > 1 && step < 7 && (
          <div className="rc-between" style={{ paddingTop: 6 }}>
            <button
              type="button"
              className="rc-btn rc-btn-ghost"
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              <ArrowLeft size={16} /> Back
            </button>
            <button
              type="button"
              className="rc-btn rc-btn-primary"
              disabled={step === 6 && (!coreConsent || !pilotConsent)}
              onClick={() => void goStep(step + 1)}
            >
              Next <ArrowRight size={16} />
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
