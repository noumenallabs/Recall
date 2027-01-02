'use client';

import {useActionState, useEffect, useState} from 'react';
import {signIn, type SignInState} from './actions';
import {Button} from '../components/ui/Button';
import {TextField} from '../components/ui/Field';
import {useAnnouncer} from '../components/ui/LiveRegion';
import {SUPPORT_FAQ_ITEMS, buildSupportHref} from '../lib/support';

const INITIAL: SignInState = {step: 'email'};
const RESEND_COOLDOWN_SECONDS = 30;
const SIGN_IN_CODE_FAQ = SUPPORT_FAQ_ITEMS.find((item) => item.id === 'signin-code');

export default function Access() {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [state, act, pending] = useActionState(signIn, INITIAL);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState<'submit' | 'resend' | 'different' | null>(null);

  useEffect(() => {
    if (!pending) setSubmitting(null);
  }, [pending]);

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
    if (!state.message) return;
    if (state.tone === 'error') {
      announceAssertive(state.message);
    } else {
      announcePolite(state.message);
    }
  }, [state, announceAssertive, announcePolite]);

  const emailError = state.step === 'email' && state.tone === 'error' ? state.message : undefined;
  const tokenError = state.step === 'code' && state.tone === 'error' ? state.message : undefined;
  const supportHref = buildSupportHref({subject: 'Recall sign-in code help'});
  const notice = state.message && !emailError && !tokenError ? (
    <p className="notice">{state.message}</p>
  ) : null;

  return (
    <form className="accessform" action={act} noValidate>
      {state.step === 'email' ? (
        <>
          <TextField
            id="email"
            name="email"
            type="email"
            label="Invited email"
            defaultValue={state.email ?? ''}
            autoComplete="email"
            maxLength={254}
            required
            error={emailError}
          />
          <div className="accessform__actions">
            <Button type="submit" variant="primary" loading={pending}>
              {pending ? 'Requesting…' : 'Send sign-in code'}
            </Button>
          </div>
          {notice}
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state.email ?? ''} />
          <p>
            Code requested for <strong>{state.email}</strong>
          </p>
          <TextField
            key={state.sentAt ?? 'code'}
            id="token"
            name="token"
            label="Email code"
            hint="6 to 10 digits from your sign-in email."
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            required
            error={tokenError}
          />
          <div className="accessform__actions">
            <Button
              type="submit"
              variant="primary"
              loading={pending && submitting !== 'resend' && submitting !== 'different'}
              disabled={pending}
              onClick={() => setSubmitting('submit')}
            >
              {pending && submitting !== 'resend' && submitting !== 'different' ? 'Verifying…' : 'Sign in'}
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
              loading={pending && submitting === 'different'}
              disabled={pending}
              onClick={() => setSubmitting('different')}
            >
              Use a different email
            </Button>
          </div>
          {notice}
          <details className="access-help">
            <summary className="access-alt__summary ui-small">Didn’t get a code?</summary>
            <div className="access-alt__body">
              {SIGN_IN_CODE_FAQ ? (
                <p className="ui-small student-muted">{SIGN_IN_CODE_FAQ.answer}</p>
              ) : null}
              <p className="ui-small">
                <a href={supportHref} className="access-back__link">Contact support</a>
              </p>
            </div>
          </details>
        </>
      )}
    </form>
  );
}
