'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type {
  ConfidenceLevel,
  MissReason,
  PilotArm,
  RecallBootstrapPayload,
  ReportType,
  StudentProfile,
} from '../../lib/recall/types';
import { LogMissSheet } from './LogMissSheet';

interface RecallContextValue {
  data: RecallBootstrapPayload | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  openLogMiss: (prefillUnitId?: string) => void;
  closeLogMiss: () => void;
  logMissOpen: boolean;
  prefillUnitId: string | null;
  submitAttempt: (payload: {
    questionId: string;
    unitId: string;
    chosenIndex: number;
    confidence: ConfidenceLevel;
    latencyMs: number;
    mode: 'today' | 'practice' | 'diagnostic' | 'holdout';
    reason?: MissReason;
    confusedWithUnitId?: string;
  }) => Promise<{
    correct: boolean;
    outcomeMessage: string;
    nextDueLabel: string;
    attemptId: string;
  }>;
  updateAttemptReason: (
    attemptId: string,
    reason: MissReason,
    confusedWithUnitId?: string
  ) => Promise<void>;
  logExternalMiss: (payload: {
    unitId: string | null;
    customTopic?: string;
    sourceLabel: string;
    sessionTag?: string;
    reason?: MissReason;
    confusedWithUnitId?: string;
    privateNote?: string;
    secondsToSave?: number;
  }) => Promise<{ statusMessage: string; duplicateToday: boolean; arm: PilotArm }>;
  updateProfile: (patch: Partial<StudentProfile>) => Promise<void>;
  toggleBookmark: (itemId: string) => Promise<void>;
  submitReport: (payload: {
    itemId: string;
    unitId: string;
    type: ReportType;
    text: string;
    suggestedSource?: string;
  }) => Promise<void>;
  completeDiagnostic: () => Promise<void>;
  completePilotTest: (
    susScore: number
  ) => Promise<{ systemAccuracy: number; controlAccuracy: number }>;
  submitReview: (payload: {
    itemId: string;
    unitId: string;
    decision: 'approve' | 'request_changes' | 'reject';
    checklist: Record<string, string>;
    comment?: string;
    secondsSpent: number;
  }) => Promise<void>;
  toggleQuarantine: (itemId: string, quarantined: boolean) => Promise<void>;
  activateRelease: (notes: string) => Promise<void>;
  rollbackRelease: (releaseId: string) => Promise<void>;
  resetDemoData: (mode: 'seeded' | 'fresh') => Promise<void>;
  notify: (message: string) => void;
}

const RecallContext = createContext<RecallContextValue | null>(null);

export function RecallProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<RecallBootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logMissOpen, setLogMissOpen] = useState(false);
  const [prefillUnitId, setPrefillUnitId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/recall', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load Recall data');
      const json = (await res.json()) as RecallBootstrapPayload;
      setData(json);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Recall server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Apply theme and text scale to <html>
  useEffect(() => {
    if (!data) return;
    document.documentElement.setAttribute('data-theme', data.profile.theme || 'system');
    document.documentElement.setAttribute('data-text-scale', data.profile.textScale || 'md');
  }, [data]);

  // Global keyboard shortcut: L opens Log a miss sheet, Escape closes it
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && logMissOpen) {
        setLogMissOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (!isTyping && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        setPrefillUnitId(null);
        setLogMissOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [logMissOpen]);

  const postAction = useCallback(async (action: string, payload: Record<string, unknown>) => {
    const res = await fetch(`/api/recall/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`Action ${action} failed`);
    const json = await res.json();
    if (json.state) {
      setData(json.state as RecallBootstrapPayload);
    }
    return json;
  }, []);

  const openLogMiss = useCallback((unitId?: string) => {
    setPrefillUnitId(unitId ?? null);
    setLogMissOpen(true);
  }, []);

  const closeLogMiss = useCallback(() => {
    setLogMissOpen(false);
    setPrefillUnitId(null);
  }, []);

  const submitAttempt: RecallContextValue['submitAttempt'] = useCallback(
    async (payload) => {
      const json = await postAction('attempt', payload);
      return {
        correct: Boolean(json.correct),
        outcomeMessage: String(json.outcomeMessage ?? ''),
        nextDueLabel: String(json.nextDueLabel ?? 'tomorrow'),
        attemptId: String(json.attemptId ?? ''),
      };
    },
    [postAction]
  );

  const updateAttemptReason: RecallContextValue['updateAttemptReason'] = useCallback(
    async (attemptId, reason, confusedWithUnitId) => {
      await postAction('attempt-reason', { attemptId, reason, confusedWithUnitId });
    },
    [postAction]
  );

  const logExternalMiss: RecallContextValue['logExternalMiss'] = useCallback(
    async (payload) => {
      const json = await postAction('miss', payload);
      return {
        statusMessage: String(json.statusMessage ?? 'Saved.'),
        duplicateToday: Boolean(json.duplicateToday),
        arm: (json.arm as PilotArm) ?? 'UNASSIGNED',
      };
    },
    [postAction]
  );

  const updateProfile: RecallContextValue['updateProfile'] = useCallback(
    async (patch) => {
      await postAction('profile', patch as Record<string, unknown>);
    },
    [postAction]
  );

  const toggleBookmark: RecallContextValue['toggleBookmark'] = useCallback(
    async (itemId) => {
      await postAction('bookmark', { itemId });
    },
    [postAction]
  );

  const submitReport: RecallContextValue['submitReport'] = useCallback(
    async (payload) => {
      await postAction('report', payload);
      notify('Thanks. A doctor will look at this within 48 hours.');
    },
    [postAction, notify]
  );

  const completeDiagnostic = useCallback(async () => {
    await postAction('diagnostic-complete', {});
  }, [postAction]);

  const completePilotTest = useCallback(
    async (susScore: number) => {
      const json = await postAction('pilot-complete', { susScore });
      return {
        systemAccuracy: Number(json.systemAccuracy ?? 0),
        controlAccuracy: Number(json.controlAccuracy ?? 0),
      };
    },
    [postAction]
  );

  const submitReview: RecallContextValue['submitReview'] = useCallback(
    async (payload) => {
      await postAction('review', payload);
      notify(`Review recorded for ${payload.itemId}.`);
    },
    [postAction, notify]
  );

  const toggleQuarantine: RecallContextValue['toggleQuarantine'] = useCallback(
    async (itemId, quarantined) => {
      await postAction('quarantine', { itemId, quarantined });
      notify(quarantined ? `${itemId} quarantined immediately.` : `${itemId} cleared from quarantine.`);
    },
    [postAction, notify]
  );

  const activateRelease: RecallContextValue['activateRelease'] = useCallback(
    async (notes) => {
      await postAction('release', { notes });
      notify('New clinical release activated.');
    },
    [postAction, notify]
  );

  const rollbackRelease: RecallContextValue['rollbackRelease'] = useCallback(
    async (releaseId) => {
      await postAction('release', { rollbackToId: releaseId });
      notify('Rolled back active release.');
    },
    [postAction, notify]
  );

  const resetDemoData: RecallContextValue['resetDemoData'] = useCallback(
    async (mode) => {
      await postAction('reset', { mode });
      notify(mode === 'fresh' ? 'Reset to fresh onboarding state.' : 'Restored demo pilot state.');
    },
    [postAction, notify]
  );

  return (
    <RecallContext.Provider
      value={{
        data,
        loading,
        error,
        refresh,
        openLogMiss,
        closeLogMiss,
        logMissOpen,
        prefillUnitId,
        submitAttempt,
        updateAttemptReason,
        logExternalMiss,
        updateProfile,
        toggleBookmark,
        submitReport,
        completeDiagnostic,
        completePilotTest,
        submitReview,
        toggleQuarantine,
        activateRelease,
        rollbackRelease,
        resetDemoData,
        notify,
      }}
    >
      {children}
      <LogMissSheet />
      {toast && (
        <div className="rc-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </RecallContext.Provider>
  );
}

export function useRecall(): RecallContextValue {
  const ctx = useContext(RecallContext);
  if (!ctx) throw new Error('useRecall must be used within RecallProvider');
  return ctx;
}
