'use client';

import {useActionState, useEffect} from 'react';
import {signIn, type SignInState} from './actions';
import {TextField} from '../components/ui/Field';
import {useAnnouncer} from '../components/ui/LiveRegion';

const INITIAL: SignInState = {step: 'email'};

export default function Access() {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [state, act, pending] = useActionState(signIn, INITIAL);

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
            autoComplete="email"
            maxLength={254}
            required
            error={emailError}
          />
          <div className="accessform__actions">
            <button type="submit" className="primary" disabled={pending}>
              {pending ? 'Requesting…' : 'Send sign-in code'}
            </button>
          </div>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state.email ?? ''} />
          <p>
            Code requested for <strong>{state.email}</strong>
          </p>
          <TextField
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
            <button type="submit" className="primary" disabled={pending}>
              {pending ? 'Verifying…' : 'Sign in'}
            </button>
            <button type="submit" name="different" value="1" formNoValidate disabled={pending}>
              Start again
            </button>
          </div>
        </>
      )}
      {notice}
    </form>
  );
}
