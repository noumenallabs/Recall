"use client";

import { useState } from "react";
import { Button, LinkButton } from "../ui/Button";
import { clearRecallStorage } from "./ProfileScope";
import { Chevron } from "./Chevron";

type Action = (formData: FormData) => void | Promise<void>;

/**
 * Sign-out form. Clears this browser's study drafts before the server action runs. A guest must
 * confirm first, because leaving a guest profile cannot be resumed from another browser.
 */
export function SignOutForm({
  action,
  guest,
  canUpgradeEmail = false,
}: {
  action: Action;
  guest: boolean;
  canUpgradeEmail?: boolean;
}) {
  const [asking, setAsking] = useState(false);

  if (!guest) {
    return (
      <form action={action} onSubmit={() => clearRecallStorage()}>
        <button type="submit" className="rd-set-row rd-set-row--rule">
          <span className="rd-set-row__main">
            <span className="rd-set-row__title">Sign out</span>
          </span>
          <Chevron />
        </button>
      </form>
    );
  }

  return (
    <>
      <button
        type="button"
        className="rd-set-row rd-set-row--rule"
        aria-expanded={asking}
        onClick={() => setAsking((v) => !v)}
      >
        <span className="rd-set-row__main">
          <span className="rd-set-row__title">Leave this guest profile</span>
        </span>
        <Chevron open={asking} />
      </button>
      {asking ? (
        <div className="rd-set-expand">
          <p className="ui-small student-muted">
            {canUpgradeEmail
              ? "Your progress stays saved on Recall, but this browser is the only way back to it. Save your progress with an email first to keep access on any device, or leave without linking."
              : "Your progress stays saved on Recall, but this browser is the only way back to it. Once you leave, you can’t return to it. Download your study history first if you want a copy."}
          </p>
          <div className="student-cta-group rd-set-cta-group">
            {canUpgradeEmail ? (
              <LinkButton
                href="/sign-in"
                variant="primary"
                size="lg"
                className="student-cta"
              >
                Save progress with email
              </LinkButton>
            ) : null}
            <form action={action} onSubmit={() => clearRecallStorage()}>
              <Button
                type="submit"
                variant="danger-ghost"
                size="lg"
                className="student-cta"
              >
                Leave guest profile
              </Button>
            </form>
            <Button
              variant="secondary"
              size="lg"
              className="student-cta"
              onClick={() => setAsking(false)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
