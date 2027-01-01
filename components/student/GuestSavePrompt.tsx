'use client';

import {Suspense, lazy, useCallback, useEffect, useId, useState} from 'react';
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
}: {
  open: boolean;
  onClose: () => void;
  onSaved?: (email?: string) => void;
}) {
  const handleDone = useCallback(
    (email?: string) => {
      onSaved?.(email);
      onClose();
    },
    [onClose, onSaved],
  );

  return (
    <Sheet open={open} onClose={onClose} title="Save progress with email">
      <div className="guest-save-sheet">
        <p className="ui-small student-muted">
          Enter your email and we’ll send a 6-digit code. Your answers and review schedule stay right here and sync across devices.
        </p>
        {open ? (
          <Suspense fallback={<p className="ui-small student-muted">Loading email sign-in…</p>}>
            <LazyGuestUpgradeForm onDone={handleDone} />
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

  const handleSaved = useCallback(() => {
    setSaved(true);
  }, []);

  if (!ready || dismissed || saved) return null;

  return (
    <>
      <section
        className="h2-card h2-guest-save ui-print-hide"
        aria-labelledby={headingId}
        data-testid="home-guest-save"
      >
        <h2 id={headingId} className="h2-guest-save__title">
          Save your progress
        </h2>
        <p className="h2-meta h2-guest-save__body">
          Your review schedule is saved only in this browser. Link an email code to keep it on any device.
        </p>
        <div className="h2-guest-save__actions">
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Save with email
          </Button>
          <Button variant="ghost" onClick={handleDismiss}>
            Dismiss
          </Button>
        </div>
      </section>
      <GuestSaveSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
      />
    </>
  );
}

export function GuestSaveSummaryStrip() {
  const headingId = useId();
  const [saved, setSaved] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const handleSaved = useCallback(() => {
    setSaved(true);
  }, []);

  if (saved) return null;

  return (
    <>
      <section
        className="h2-card h2-guest-save ui-print-hide"
        aria-labelledby={headingId}
        data-testid="summary-guest-save"
      >
        <h2 id={headingId} className="h2-guest-save__title">
          Save your progress
        </h2>
        <p className="h2-meta h2-guest-save__body">
          Your review schedule is saved only in this browser. Link an email code to keep it on any device.
        </p>
        <div className="h2-guest-save__actions">
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Save with email
          </Button>
        </div>
      </section>
      <GuestSaveSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onSaved={handleSaved}
      />
    </>
  );
}
