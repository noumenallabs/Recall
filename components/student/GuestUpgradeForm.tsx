'use client';

import {useActionState, useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {upgradeGuestEmail, type GuestUpgradeState} from '../../app/actions';
import {Button} from '../ui/Button';
import {clearRecallStorage} from './ProfileScope';

const INITIAL: GuestUpgradeState = {step: 'email'};

export function GuestUpgradeForm({
  redirectTo = null,
  onDone,
}: {
  redirectTo?: '/' | null;
  onDone?: (email?: string) => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(upgradeGuestEmail, INITIAL);

  useEffect(() => {
    if (state.step === 'done' && !redirectTo) {
      onDone?.(state.email);
      router.refresh();
    }
  }, [state.step, state.email, redirectTo, onDone, router]);

  if (state.step === 'done') {
    return (
      <p className="ui-small" role="status">
        {state.message ?? `Progress saved to ${state.email}.`}
      </p>
    );
  }

  return (
    <form className="accessform" action={action}>
      {redirectTo ? <input type="hidden" name="redirectTo" value={redirectTo} /> : null}

      {state.step === 'email' ? (
        <>
          <label htmlFor="upgrade-email">Email address</label>
          <input
            type="email"
            id="upgrade-email"
            name="email"
            autoComplete="email"
            maxLength={254}
            required
          />
          <Button type="submit" variant="primary" size="lg" loading={pending}>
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
          <label htmlFor="upgrade-token">6-digit code</label>
          <input
            id="upgrade-token"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            required
          />
          <Button type="submit" variant="primary" size="lg" loading={pending}>
            {pending ? 'Verifying…' : 'Verify and save progress'}
          </Button>
          <Button
            type="submit"
            name="different"
            value="1"
            formNoValidate
            variant="secondary"
            size="lg"
            disabled={pending}
          >
            Use a different email
          </Button>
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
          <div className="student-cta-group" style={{marginTop: 8}}>
            {state.canMerge ? (
              <Button
                type="submit"
                name="mode"
                value="merge"
                variant="primary"
                size="lg"
                className="student-cta"
                disabled={pending}
                onClick={() => clearRecallStorage()}
              >
                {pending ? 'Merging…' : 'Merge guest progress into this account'}
              </Button>
            ) : null}
            <Button
              type="submit"
              name="mode"
              value="switch"
              variant={state.canMerge ? 'secondary' : 'primary'}
              size="lg"
              className="student-cta"
              disabled={pending}
              onClick={() => clearRecallStorage()}
            >
              {pending ? 'Switching…' : 'Switch without merging'}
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

      {state.message && state.step !== 'conflict' ? (
        <p
          className={`ui-small ${state.tone === 'error' ? 'student-error' : 'student-muted'}`}
          role="status"
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
