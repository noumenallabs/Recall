'use client';

import {Suspense, lazy, useCallback, useEffect, useId, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check} from 'lucide-react';
import type {GuestUpgradeState} from '../../app/actions';
import {Button} from '../ui/Button';
import {Sheet} from '../ui/Sheet';

export const GUEST_SAVE_DISMISSED_KEY = 'recall.guestSaveDismissedAt';
export const GUEST_SAVE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

const LazyGuestUpgradeForm = lazy(() =>
  import('./GuestUpgradeForm').then((mod) => ({default: mod.GuestUpgradeForm})),
);

export function isGuestSaveDismissed(
  storage?: Pick<Storage, 'getItem'> | null,
  now: number = Date.now(),
): boolean {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return false;
    const raw = store.getItem(GUEST_SAVE_DISMISSED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || ts <= 0) return false;
    return now - ts >= 0 && now - ts < GUEST_SAVE_COOLDOWN_MS;
  } catch {
    return false;
  }
}

export function dismissGuestSave(
  storage?: Pick<Storage, 'setItem'> | null,
  now: number = Date.now(),
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    store?.setItem(GUEST_SAVE_DISMISSED_KEY, String(now));
  } catch {
    // Storage can be blocked; dismissal still holds for the current view.
  }
}

export function GuestSaveSheet({
  open,
  onClose,
  onSaved,
  onPendingCodeChange,
  refreshOnDone = true,
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (email?: string) => void;
  onPendingCodeChange?: (email: string | null) => void;
  refreshOnDone?: boolean;
}) {
  const router = useRouter();
  const [hasOpened, setHasOpened] = useState(open);
  const [step, setStep] = useState<GuestUpgradeState['step']>('email');
  const [completed, setCompleted] = useState(false);
  const refreshedRef = useRef(false);

  useEffect(() => {
    if (open) setHasOpened(true);
  }, [open]);

  const handleStepChange = useCallback(
    (nextStep: GuestUpgradeState['step'], email?: string) => {
      setStep(nextStep);
      onPendingCodeChange?.(nextStep === 'code' && email ? email : null);
    },
    [onPendingCodeChange],
  );

  const handleDone = useCallback(
    (email?: string) => {
      setCompleted(true);
      onPendingCodeChange?.(null);
      onSaved?.(email);
    },
    [onPendingCodeChange, onSaved],
  );

  const handleClose = useCallback(() => {
    onClose();
    if (completed && refreshOnDone && !refreshedRef.current) {
      refreshedRef.current = true;
      router.refresh();
    }
  }, [completed, onClose, refreshOnDone, router]);

  return (
    <Sheet open={open} onClose={handleClose} title="Save progress with email">
      <div className="guest-save-sheet">
        {step !== 'done' ? (
          <p className="ui-small student-muted">
            Enter your email and we’ll send a 6-digit code. Your answers and review schedule stay right here and sync across devices.
          </p>
        ) : null}
        {hasOpened ? (
          <Suspense fallback={<p className="ui-small student-muted">Loading email sign-in…</p>}>
            <LazyGuestUpgradeForm
              refreshOnDone={false}
              onDone={handleDone}
              onClose={handleClose}
              onStepChange={handleStepChange}
            />
          </Suspense>
        ) : null}
      </div>
    </Sheet>
  );
}

export function GuestSaveBanner({preview = false}: {preview?: boolean}) {
  const headingId = useId();
  const [ready, setReady] = useState(preview);
  const [dismissed, setDismissed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (preview) return;
    setDismissed(isGuestSaveDismissed());
    setReady(true);
  }, [preview]);

  const handleDismiss = useCallback(() => {
    if (!preview) dismissGuestSave();
    setDismissed(true);
  }, [preview]);

  const handleSaved = useCallback((email?: string) => {
    setSaved(true);
    setSavedEmail(email ?? null);
    setPendingEmail(null);
  }, []);

  if (!ready || dismissed) return null;

  return (
    <>
      {saved ? (
        <section
          className="h2-card h2-guest-save h2-guest-save--saved ui-print-hide"
          aria-labelledby={headingId}
          data-testid="home-guest-save"
        >
          <div className="h2-guest-save__confirmed">
            <Check size={18} className="h2-guest-save__check" aria-hidden="true" focusable="false" />
            <h2 id={headingId} className="h2-guest-save__title">
              {savedEmail ? `Progress saved to ${savedEmail}.` : 'Progress saved.'}
            </h2>
          </div>
          <p className="h2-meta h2-guest-save__body">
            Your answers and review schedule stay right here and sync across devices.
          </p>
        </section>
      ) : (
        <section
          className="h2-card h2-guest-save ui-print-hide"
          aria-labelledby={headingId}
          data-testid="home-guest-save"
        >
          <h2 id={headingId} className="h2-guest-save__title">
            Save your progress
          </h2>
          <p className="h2-meta h2-guest-save__body">
            {pendingEmail ? (
              <>
                Code sent to <strong>{pendingEmail}</strong>. Enter your 6-digit code to finish saving.
              </>
            ) : (
              'Your review schedule is saved only in this browser. Link an email code to keep it on any device.'
            )}
          </p>
          <div className="h2-guest-save__actions">
            <Button variant="secondary" onClick={() => setSheetOpen(true)}>
              {pendingEmail ? 'Enter 6-digit code' : 'Save with email'}
            </Button>
            <Button variant="ghost" onClick={handleDismiss}>
              Dismiss
            </Button>
          </div>
        </section>
      )}
      <GuestSaveSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
        onPendingCodeChange={setPendingEmail}
      />
    </>
  );
}

export function GuestSaveSummaryStrip() {
  const headingId = useId();
  const [saved, setSaved] = useState(false);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleSaved = useCallback((email?: string) => {
    setSaved(true);
    setSavedEmail(email ?? null);
    setPendingEmail(null);
  }, []);

  return (
    <>
      {saved ? (
        <section
          className="h2-card h2-guest-save h2-guest-save--saved ui-print-hide"
          aria-labelledby={headingId}
          data-testid="summary-guest-save"
        >
          <div className="h2-guest-save__confirmed">
            <Check size={18} className="h2-guest-save__check" aria-hidden="true" focusable="false" />
            <h2 id={headingId} className="h2-guest-save__title">
              {savedEmail ? `Progress saved to ${savedEmail}.` : 'Progress saved.'}
            </h2>
          </div>
          <p className="h2-meta h2-guest-save__body">
            Your answers and review schedule stay right here and sync across devices.
          </p>
        </section>
      ) : (
        <section
          className="h2-card h2-guest-save ui-print-hide"
          aria-labelledby={headingId}
          data-testid="summary-guest-save"
        >
          <h2 id={headingId} className="h2-guest-save__title">
            Save your progress
          </h2>
          <p className="h2-meta h2-guest-save__body">
            {pendingEmail ? (
              <>
                Code sent to <strong>{pendingEmail}</strong>. Enter your 6-digit code to finish saving.
              </>
            ) : (
              'Your review schedule is saved only in this browser. Link an email code to keep it on any device.'
            )}
          </p>
          <div className="h2-guest-save__actions">
            <Button variant="secondary" onClick={() => setSheetOpen(true)}>
              {pendingEmail ? 'Enter 6-digit code' : 'Save with email'}
            </Button>
          </div>
        </section>
      )}
      <GuestSaveSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
        onPendingCodeChange={setPendingEmail}
        refreshOnDone={false}
      />
    </>
  );
}
