"use client";
import { useActionState } from "react";
import { signIn } from "./actions";
export default function Access() {
  const [state, act, pending] = useActionState(signIn, { step: "email" });
  return (
    <form className="accessform" action={act}>
      {state.step === "email" ? (
        <>
          <label htmlFor="email">Invited email</label>
          <input
            type="email"
            id="email"
            name="email"
            autoComplete="email"
            maxLength={254}
            required
          />
          <button className="primary" disabled={pending}>
            {pending ? "Requesting…" : "Send sign-in code"}
          </button>
        </>
      ) : (
        <>
          <input type="hidden" name="email" value={state.email} />
          <p>
            Code requested for <strong>{state.email}</strong>
          </p>
          <label htmlFor="token">Email code</label>
          <input
            id="token"
            name="token"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6,10}"
            required
          />
          <button className="primary" disabled={pending}>
            {pending ? "Verifying…" : "Sign in"}
          </button>
          <button
            type="submit"
            name="different"
            value="1"
            formNoValidate
            disabled={pending}
          >
            Start again
          </button>
        </>
      )}
      <p className="notice" role="status">
        {state.message}
      </p>
    </form>
  );
}
