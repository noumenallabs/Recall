"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { upgradeGuestEmail, type GuestUpgradeState } from "../../app/actions";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { useAnnouncer } from "../ui/LiveRegion";
import { clearRecallStorage } from "./ProfileScope";

const INITIAL: GuestUpgradeState = { step: "email" };
const RESEND_COOLDOWN_SECONDS = 30;

export function GuestUpgradeForm({
  redirectTo = null,
  onDone,
}: {
  redirectTo?: "/" | null;
  onDone?: (email?: string) => void;
}) {
  const router = useRouter();
  const { announceAssertive, announcePolite } = useAnnouncer();
  const [state, action, pending] = useActionState(upgradeGuestEmail, INITIAL);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState<
    "send" | "verify" | "resend" | "merge" | "switch" | null
  >(null);

  useEffect(() => {
    if (!pending) setSubmitting(null);
  }, [pending]);

  useEffect(() => {
    if (state.step === "code" && state.sentAt) {
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } else if (state.step !== "code") {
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
    if (state.step === "done") {
      if (state.clearStorage) {
        clearRecallStorage();
      }
      if (!redirectTo) {
        onDone?.(state.email);
        router.refresh();
      }
    }
  }, [state.step, state.email, state.clearStorage, redirectTo, onDone, router]);

  useEffect(() => {
    if (state.step === "done") {
      announcePolite(state.message ?? `Progress saved to ${state.email}.`);
      return;
    }
    if (!state.message) return;
    if (state.tone === "error") {
      announceAssertive(state.message);
    } else {
      announcePolite(state.message);
    }
  }, [state, announceAssertive, announcePolite]);

  if (state.step === "done") {
    return (
      <p className="ui-small">
        {state.message ?? `Progress saved to ${state.email}.`}
      </p>
    );
  }

  // Errors show on the field; other messages show below it. The announcer speaks both.
  const emailError =
    state.step === "email" && state.tone === "error"
      ? state.message
      : undefined;
  const tokenError =
    state.step === "code" && state.tone === "error" ? state.message : undefined;
  const feedback =
    state.message && state.step !== "conflict" && !emailError && !tokenError ? (
      <p id="upgrade-feedback" className="ui-small student-muted">
        {state.message}
      </p>
    ) : null;

  return (
    <form className="rd-account-form" action={action} noValidate>
      {redirectTo ? (
        <input type="hidden" name="redirectTo" value={redirectTo} />
      ) : null}

      {state.step === "email" ? (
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
            onClick={() => setSubmitting("send")}
          >
            {pending ? "Sending code…" : "Send verification code"}
          </Button>
        </>
      ) : null}

      {state.step === "code" ? (
        <>
          <input type="hidden" name="email" value={state.email ?? ""} />
          <p className="ui-small student-muted">
            Code requested for <strong>{state.email}</strong>
          </p>
          <TextField
            key={state.sentAt ?? "code"}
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
              loading={pending && submitting !== "resend"}
              disabled={pending}
              onClick={() => setSubmitting("verify")}
            >
              {pending && submitting !== "resend"
                ? "Verifying…"
                : "Verify and save progress"}
            </Button>
            <Button
              type="submit"
              name="resend"
              value="1"
              formNoValidate
              variant="secondary"
              loading={pending && submitting === "resend"}
              disabled={pending || cooldown > 0}
              onClick={() => setSubmitting("resend")}
            >
              {pending && submitting === "resend"
                ? "Sending…"
                : cooldown > 0
                  ? `Resend code (${cooldown}s)`
                  : "Resend code"}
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

      {state.step === "conflict" ? (
        <>
          <input type="hidden" name="email" value={state.email ?? ""} />
          <input
            type="hidden"
            name="conflictToken"
            value={state.conflictToken ?? ""}
          />
          <p className="ui-small">
            An account already exists for <strong>{state.email}</strong>.
          </p>
          {state.canMerge ? (
            <p className="ui-small student-muted">
              You can merge this guest profile’s study history into that
              account, or switch to it without merging.
            </p>
          ) : (
            <p className="ui-small student-muted">
              Guest study history cannot be merged into this account. You can
              switch to it without merging.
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
                loading={pending && submitting === "merge"}
                disabled={pending}
                onClick={() => setSubmitting("merge")}
              >
                {pending && submitting === "merge"
                  ? "Merging…"
                  : "Merge guest progress into this account"}
              </Button>
            ) : null}
            <Button
              type="submit"
              name="mode"
              value="switch"
              variant={state.canMerge ? "secondary" : "primary"}
              size="lg"
              className="student-cta"
              loading={pending && submitting === "switch"}
              disabled={pending}
              onClick={() => setSubmitting("switch")}
            >
              {pending && submitting === "switch"
                ? "Switching…"
                : "Switch without merging"}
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
