"use client";

import { useActionState, useEffect, useState } from "react";
import { signIn, type SignInState } from "./actions";
import { Button } from "../components/ui/Button";
import { TextField } from "../components/ui/Field";
import { useAnnouncer } from "../components/ui/LiveRegion";

const INITIAL: SignInState = { step: "email" };

export default function Access() {
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [state, act, pending] = useActionState(signIn, INITIAL);
  const [submitting, setSubmitting] = useState<"submit" | "different" | null>(
    null,
  );

  useEffect(() => {
    if (!pending) setSubmitting(null);
  }, [pending]);

  useEffect(() => {
    if (!state.message) return;
    if (state.tone === "error") {
      announceAssertive(state.message);
    } else {
      announcePolite(state.message);
    }
  }, [state, announceAssertive, announcePolite]);

  const emailError =
    state.step === "email" && state.tone === "error"
      ? state.message
      : undefined;
  const tokenError =
    state.step === "code" && state.tone === "error" ? state.message : undefined;
  const notice =
    state.message && !emailError && !tokenError ? (
      <p className="notice">{state.message}</p>
    ) : null;

  return (
    <form className="accessform" action={act} noValidate>
      {state.step === "email" ? (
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
            <Button type="submit" variant="primary" loading={pending}>
              {pending ? "Requesting…" : "Send sign-in code"}
            </Button>
          </div>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state.email ?? ""} />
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
            <Button
              type="submit"
              variant="primary"
              loading={pending && submitting !== "different"}
              disabled={pending}
              onClick={() => setSubmitting("submit")}
            >
              {pending && submitting !== "different" ? "Verifying…" : "Sign in"}
            </Button>
            <Button
              type="submit"
              name="different"
              value="1"
              formNoValidate
              variant="secondary"
              loading={pending && submitting === "different"}
              disabled={pending}
              onClick={() => setSubmitting("different")}
            >
              Start again
            </Button>
          </div>
        </>
      )}
      {notice}
    </form>
  );
}
