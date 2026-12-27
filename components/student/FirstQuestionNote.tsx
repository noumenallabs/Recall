"use client";

import { useState } from "react";
import type { Confidence } from "../ui/ConfidenceStrip";

export type FirstQuestionNoteProps = {
  /** An answer is picked, so the next step is saying how sure. */
  picked?: boolean;
  revealed: boolean;
  correct: boolean;
  confidence: Confidence | null;
};

export function FirstQuestionNote({
  picked = false,
  revealed,
  correct,
  confidence,
}: FirstQuestionNoteProps) {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  if (!revealed) {
    return (
      <aside
        className="first-q-note"
        role="note"
        aria-label="First question guide"
        aria-live="polite"
      >
        {picked ? (
          <p className="first-q-note__text">
            Now, how sure are you? Then check your answer.
          </p>
        ) : (
          <>
            <p className="first-q-note__text">Pick an answer.</p>
            <p className="first-q-note__text">Then say how sure you are.</p>
          </>
        )}
      </aside>
    );
  }

  return (
    <aside
      className="first-q-note"
      role="note"
      aria-label="First question guide"
    >
      <p className="first-q-note__text">
        Missed questions come back tomorrow. Ones you knew come back later,
        further apart.
      </p>
      {confidence === "sure" && !correct ? (
        <p className="first-q-note__blind">
          Sure but wrong: this one is a trap, and it comes back tomorrow.
        </p>
      ) : null}
      <button
        type="button"
        className="first-q-note__dismiss"
        onClick={() => setDismissed(true)}
      >
        Got it
      </button>
    </aside>
  );
}
