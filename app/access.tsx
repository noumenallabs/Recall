'use client';

import {useActionState, useEffect, useState} from 'react';
import {signIn} from './actions';
import {Button} from '../components/ui/Button';
import {TextField} from '../components/ui/Field';

export default function Access() {
  const [state, act, pending] = useActionState(signIn, {step: 'email'});
  const [submitting, setSubmitting] = useState<'submit' | 'different' | null>(null);

  useEffect(() => {
    if (!pending) setSubmitting(null);
  }, [pending]);

  return (
    <form className="accessform" action={act}>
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
          />
          <Button type="submit" variant="primary" loading={pending}>
            {pending ? 'Requesting…' : 'Send sign-in code'}
          </Button>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state.email} />
          <p>
            Code requested for <strong>{state.email}</strong>
          </p>
          <TextField
            id="token"
            name="token"
            label="Email code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            required
          />
          <div className="accessform__actions">
            <Button
              type="submit"
              variant="primary"
              loading={pending && submitting !== 'different'}
              disabled={pending}
              onClick={() => setSubmitting('submit')}
            >
              {pending && submitting !== 'different' ? 'Verifying…' : 'Sign in'}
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
              Start again
            </Button>
          </div>
        </>
      )}
      <p className="notice" role="status">
        {state.message}
      </p>
    </form>
  );
}
