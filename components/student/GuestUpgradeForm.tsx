'use client';

import {useActionState, useEffect, useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {Check} from 'lucide-react';
import {upgradeGuestEmail, type GuestUpgradeState} from '../../app/actions';
import {Button} from '../ui/Button';
import {TextField} from '../ui/Field';
import {useAnnouncer} from '../ui/LiveRegion';
import {clearRecallStorage} from './ProfileScope';

const INITIAL: GuestUpgradeState = {step: 'email'};
const RESEND_COOLDOWN_SECONDS = 30;

export function GuestUpgradeForm({
  redirectTo = null,
  refreshOnDone = true,
  onDone,
  onClose,
  onStepChange,
}: {
  redirectTo?: '/' | null;
  refreshOnDone?: boolean;
  onDone?: (email?: string) => void;
  onClose?: () => void;
  onStepChange?: (step: GuestUpgradeState['step'], email?: string) => void;
}) {
  const router = useRouter();
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [state, action, pending] = useActionState(upgradeGuestEmail, INITIAL);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState<'send' | 'verify' | 'resend' | 'merge' | 'switch' | null>(null);
  const doneNotifiedRef = useRef(false);

  useEffect(() => {
    if (!pending) setSubmitting(null);
  }, [pending]);

  useEffect(() => {
    onStepChange?.(state.step, state.email);
  }, [state.step, state.email, onStepChange]);

  useEffect(() => {
    if (state.step === 'code' && state.sentAt) {
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } else if (state.step !== 'code') {
      setCooldown(0);
    }
  }, [state.step, state.sentAt]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown > 0]);

  useEffect(() => {
    if (state.step === 'done') {
      if (doneNotifiedRef.current) return;
      doneNotifiedRef.current = true;
      if (state.clearStorage) {
        clearRecallStorage();
      }
      if (!redirectTo) {
        onDone?.(state.email);
        if (refreshOnDone) {
          router.refresh();
        }
      }
    } else {
      doneNotifiedRef.current = false;
    }
  }, [state.step, state.email, state.clearStorage, redirectTo, refreshOnDone, onDone, router]);

  useEffect(() => {
    if (state.step === 'done') {
      announcePolite(state.message ?? `Progress saved to ${state.email}.`);
      return;
    }
    if (!state.message) return;
    if (state.tone === 'error') {
      announceAssertive(state.message);
    } else {
      announcePolite(state.message);
    }
  }, [state, announceAssertive, announcePolite]);

  if (state.step === 'done') {
    const headline = state.clearStorage
      ? (state.message ?? (state.email ? `Progress saved to ${state.email}.` : 'Progress saved.'))
      : state.email
        ? `Progress saved to ${state.email}.`
        : (state.message ?? 'Progress saved.');
    return (
      <div className="guest-save-done">
        <div className="guest-save-done__row">
          <Check size={20} className="guest-save-done__check" aria-hidden="true" focusable="false" />
          <p className="guest-save-done__title">{headline}</p>
        </div>
        <p className="ui-small student-muted guest-save-done__body">
          Your answers and review schedule stay right here and sync across devices.
        </p>
        {onClose ? (
          <Button type="button" variant="primary" size="lg" className="guest-save-done__btn" onClick={onClose}>
            Done
          </Button>
        ) : null}
      </div>
    );
  }

  // Errors show on the field; other messages show below it. The announcer speaks both.
  const emailError = state.step === 'email' && state.tone === 'error' ? state.message : undefined;
  const tokenError = state.step === 'code' && state.tone === 'error' ? state.message : undefined;
  const feedback =
    state.message && state.step !== 'conflict' && !emailError && !tokenError ? (
      <p id="upgrade-feedback" className="ui-small student-muted">
        {state.message}
      </p>
    ) : null;

  return (
    <form className="rd-account-form" action={action} noValidate>
      {redirectTo ? <input type="hidden" name="redirectTo" value={redirectTo} /> : null}

      {state.step === 'email' ? (
        <>
          <TextField
            id="upgrade-email"
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            maxLength={254}
            required
            error={emailError}
          />
          {feedback}
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={pending}
            onClick={() => setSubmitting('send')}
          >
            {pending ? 'Sending code…' : 'Send verification code'}
          </Button>
        </>
      ) : null}

      {state.step === 'code' ? (
        <>
          <input type="hidden" name="email" value={state.email ?? ''} />
          <p className="ui-small student-muted">
            Code requested for <strong>{state.email}</strong>
          </p>
          <TextField
            key={state.sentAt ?? 'code'}
            id="upgrade-token"
            name="token"
            label="6-digit code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            error={tokenError}
          />
          {feedback}
          <div className="accessform__actions">
            <Button
              type="submit"
              variant="primary"
              loading={pending && submitting !== 'resend'}
              disabled={pending}
              onClick={() => setSubmitting('verify')}
            >
              {pending && submitting !== 'resend' ? 'Verifying…' : 'Verify and save progress'}
            </Button>
            <Button
              type="submit"
              name="resend"
              value="1"
              formNoValidate
              variant="secondary"
              loading={pending && submitting === 'resend'}
              disabled={pending || cooldown > 0}
              onClick={() => setSubmitting('resend')}
            >
              {pending && submitting === 'resend'
                ? 'Sending…'
                : cooldown > 0
                  ? `Resend code (${cooldown}s)`
                  : 'Resend code'}
            </Button>
            <Button
              type="submit"
              name="different"
              value="1"
              formNoValidate
              variant="secondary"
              disabled={pending}
            >
              Use a different email
            </Button>
          </div>
        </>
      ) : null}

      {state.step === 'conflict' ? (
        <>
          <input type="hidden" name="email" value={state.email ?? ''} />
          <input type="hidden" name="conflictToken" value={state.conflictToken ?? ''} />
          <p className="ui-small">
            An account already exists for <strong>{state.email}</strong>.
          </p>
          {state.canMerge ? (
            <p className="ui-small student-muted">
              You can merge this guest profile’s study history into that account, or switch to it without merging.
            </p>
          ) : (
            <p className="ui-small student-muted">
              Guest study history cannot be merged into this account. You can switch to it without merging.
            </p>
          )}
          <div className="student-cta-group rd-account-form__actions">
            {state.canMerge ? (
              <Button
                type="submit"
                name="mode"
                value="merge"
                variant="primary"
                size="lg"
                className="student-cta"
                loading={pending && submitting === 'merge'}
                disabled={pending}
                onClick={() => setSubmitting('merge')}
              >
                {pending && submitting === 'merge' ? 'Merging…' : 'Merge guest progress into this account'}
              </Button>
            ) : null}
            <Button
              type="submit"
              name="mode"
              value="switch"
              variant={state.canMerge ? 'secondary' : 'primary'}
              size="lg"
              className="student-cta"
              loading={pending && submitting === 'switch'}
              disabled={pending}
              onClick={() => setSubmitting('switch')}
            >
              {pending && submitting === 'switch' ? 'Switching…' : 'Switch without merging'}
            </Button>
            <Button
              type="submit"
              name="different"
              value="1"
              formNoValidate
              variant="secondary"
              size="lg"
              className="student-cta"
              disabled={pending}
            >
              Use a different email
            </Button>
          </div>
        </>
      ) : null}
    </form>
  );
}
