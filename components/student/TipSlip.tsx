'use client';

import {useEffect, useState, useTransition} from 'react';
import {realActions} from './actions';
import type {TipId} from '../../lib/onboarding';

export type TipSlipProps = {
  tipId: TipId;
  enabled: boolean;
  preview?: boolean;
};

const TIP_COPY: Record<TipId, string> = {
  traps:
    'A trap clears after two sure, correct answers on different questions, at least a week apart. Subject practice doesn’t count.',
  progress:
    'Sure but wrong counts answers you were sure of and missed. In the exam, each one also costs marks.',
  log: 'Each answer you add becomes a trap, and its questions come first in today’s paper.',
};

const REVEAL_DELAY_MS = 3000;
const MODAL_SELECTOR = 'dialog[open], [aria-modal="true"]';

function hasOpenModal(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector(MODAL_SELECTOR) !== null;
}

export function TipSlip({tipId, enabled, preview = false}: TipSlipProps) {
  const [delayElapsed, setDelayElapsed] = useState(preview);
  const [modalOpen, setModalOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const active = (enabled || preview) && !dismissed;

  useEffect(() => {
    if (!active || preview || delayElapsed) return;
    const timer = window.setTimeout(() => {
      setDelayElapsed(true);
    }, REVEAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [active, preview, delayElapsed]);

  useEffect(() => {
    if (!active) return;

    const syncModalState = () => {
      setModalOpen(hasOpenModal());
    };

    syncModalState();

    const observer = new MutationObserver(syncModalState);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open', 'aria-modal', 'hidden'],
    });

    document.addEventListener('focusin', syncModalState);
    document.addEventListener('focusout', syncModalState);

    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', syncModalState);
      document.removeEventListener('focusout', syncModalState);
    };
  }, [active]);

  const visible = active && delayElapsed && !modalOpen;

  useEffect(() => {
    if (!visible) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (hasOpenModal()) return;
      setDismissed(true);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible]);

  if (!visible) return null;

  const runDismiss = (action: () => Promise<{ok: boolean; message?: string}>) => {
    setError(null);
    setDismissed(true);
    if (preview) return;
    startTransition(() => {
      void action()
        .then((r) => {
          if (!r.ok) {
            setDismissed(false);
            setError(r.message ?? 'Could not save that choice. Try again.');
          }
        })
        .catch(() => {
          setDismissed(false);
          setError('Could not save that choice. Check your connection and try again.');
        });
    });
  };

  const handleGotIt = () => runDismiss(() => realActions.markTipSeenAction(tipId));

  const handleTurnOff = () => runDismiss(() => realActions.muteTipsAction());

  return (
    <aside
      className="tip-slip"
      role="note"
      aria-label="Page tip"
      data-tip-id={tipId}
    >
      <p className="tip-slip__body">{TIP_COPY[tipId]}</p>
      {error ? <p className="student-error ui-small" role="alert">{error}</p> : null}
      <div className="tip-slip__actions">
        <button
          type="button"
          className="tip-slip__btn tip-slip__btn--primary"
          onClick={handleGotIt}
        >
          Got it
        </button>
        <button
          type="button"
          className="tip-slip__btn tip-slip__btn--mute"
          onClick={handleTurnOff}
        >
          Turn off tips
        </button>
      </div>
    </aside>
  );
}

export default TipSlip;
