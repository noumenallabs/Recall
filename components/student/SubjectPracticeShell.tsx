"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { BankConcept, BankSourceCounts } from "../../lib/traps";
import type { SetSize } from "../../lib/paged-run";
import { practiceHref } from "../../lib/bank-links";
import { Button, LinkButton } from "../ui/Button";
import { useAnnouncer } from "../ui/LiveRegion";
import { useStudentActions } from "./actions-context";
import { SetSizePicker } from "./SetSizePicker";
import { ConceptExplorer } from "./charts/ConceptExplorer";

const fmt = (x: number) => x.toLocaleString("en-IN");

export function SubjectPracticeShell({
  subject,
  concepts,
  poolCounts,
  initialSetSize,
  overview,
  preview = false,
}: {
  subject: string;
  concepts: BankConcept[];
  poolCounts: BankSourceCounts | null;
  initialSetSize: SetSize;
  overview?: ReactNode;
  preview?: boolean;
}) {
  const router = useRouter();
  const { actions: act } = useStudentActions();
  const { announceAssertive, announcePolite } = useAnnouncer();

  const [setSize, setSetSize] = useState<SetSize>(initialSetSize);
  const [localCounts, setLocalCounts] = useState<BankSourceCounts | null>(
    poolCounts,
  );
  const [localConcepts, setLocalConcepts] = useState<BankConcept[]>(concepts);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [keepSchedules, setKeepSchedules] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [resetNotice, setResetNotice] = useState<{
    tone: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setLocalCounts(poolCounts);
  }, [poolCounts]);

  useEffect(() => {
    setLocalConcepts(concepts);
  }, [concepts]);

  const fallbackTotal = localConcepts.reduce((s, c) => s + c.total, 0);
  const fallbackAnswered = localConcepts.reduce((s, c) => s + c.answered, 0);
  const fallbackWrong = localConcepts.reduce((s, c) => s + c.wrong, 0);

  const totalCount = localCounts ? localCounts.all : fallbackTotal;
  const unseenCount = localCounts
    ? localCounts.unseen
    : Math.max(0, fallbackTotal - fallbackAnswered);
  const wrongCount = localCounts ? localCounts.wrong : fallbackWrong;
  const hasProgress = fallbackAnswered > 0 || unseenCount < totalCount;
  const canStartNewPass = totalCount > 0 && hasProgress;

  async function confirmNewPass() {
    if (resetting) return;
    setResetting(true);
    setResetNotice(null);
    try {
      const r = await act.resetQbankProgressAction({
        subjects: [subject],
        keepSchedules,
      });
      if (r.ok) {
        setLocalCounts((prev) =>
          prev
            ? {
                ...prev,
                unseen: prev.all,
                wrong: 0,
                guessed_right: 0,
                due_week: keepSchedules ? prev.due_week : 0,
              }
            : null,
        );
        setLocalConcepts((prev) =>
          prev.map((c) => ({ ...c, answered: 0, correct: 0, wrong: 0 })),
        );
        setConfirmOpen(false);
        const msg = `Started a new pass for ${subject}. All ${fmt(totalCount)} questions are back in your unseen pool.`;
        setResetNotice({ tone: "ok", text: msg });
        announcePolite(msg);
        if (!preview) router.refresh();
      } else {
        setResetNotice({ tone: "error", text: r.message });
        announceAssertive(r.message);
      }
    } catch {
      const msg =
        "Could not start a new pass. Check your connection and try again.";
      setResetNotice({ tone: "error", text: msg });
      announceAssertive(msg);
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="rd-subject-grid">
      <div className="rd-subject-overview">
        {overview}
        <div className="mp-subject-start">
          <SetSizePicker
            value={setSize}
            onChange={setSetSize}
            preview={preview}
          />
          <div className="student-cta-group">
            {unseenCount > 0 ? (
              <LinkButton
                href={practiceHref({ subject }, "unseen", setSize)}
                size="lg"
                className="student-cta"
              >
                New questions ({fmt(unseenCount)})
              </LinkButton>
            ) : null}
            {unseenCount === 0 && canStartNewPass ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                className="student-cta"
                aria-expanded={confirmOpen}
                onClick={() => {
                  setConfirmOpen((v) => !v);
                  setResetNotice(null);
                }}
              >
                Start new pass
              </Button>
            ) : null}
            {wrongCount > 0 ? (
              <LinkButton
                href={practiceHref({ subject }, "wrong", setSize)}
                variant={
                  unseenCount > 0 || (unseenCount === 0 && canStartNewPass)
                    ? "secondary"
                    : "primary"
                }
                size="lg"
                className="student-cta"
              >
                Fix my mistakes ({fmt(wrongCount)})
              </LinkButton>
            ) : null}
            {totalCount > 0 ? (
              <LinkButton
                href={practiceHref({ subject }, "all", setSize)}
                variant="secondary"
                size="lg"
                className="student-cta"
              >
                Random from all {fmt(totalCount)}
              </LinkButton>
            ) : null}
            {unseenCount > 0 && canStartNewPass ? (
              <Button
                type="button"
                variant="ghost"
                size="lg"
                aria-expanded={confirmOpen}
                onClick={() => {
                  setConfirmOpen((v) => !v);
                  setResetNotice(null);
                }}
              >
                Start new pass
              </Button>
            ) : null}
          </div>

          {confirmOpen ? (
            <div
              className="rd-new-pass-panel"
              role="region"
              aria-label={`Start a new pass for ${subject}`}
            >
              <p className="rd-new-pass-panel__title">
                Start a new pass for {subject}?
              </p>
              <div className="rd-reset-summary">
                <div className="rd-reset-summary__col">
                  <p className="rd-reset-summary__heading">Resets</p>
                  <ul className="rd-reset-summary__list">
                    <li>Unseen question pool ({fmt(totalCount)} questions)</li>
                    <li>Current pass progress for {subject}</li>
                    {!keepSchedules ? (
                      <li>Spaced-repetition review schedules for {subject}</li>
                    ) : null}
                  </ul>
                </div>
                <div className="rd-reset-summary__col">
                  <p className="rd-reset-summary__heading">Stays intact</p>
                  <ul className="rd-reset-summary__list">
                    <li>
                      Saved bookmarks, logged Grand Tests, mistake entries,
                      diagnostics, and settings
                    </li>
                    {keepSchedules ? (
                      <li>Spaced-repetition review schedules</li>
                    ) : null}
                  </ul>
                </div>
              </div>
              <label className="rd-reset-check">
                <input
                  type="checkbox"
                  checked={keepSchedules}
                  onChange={(e) => setKeepSchedules(e.target.checked)}
                />
                <span>Keep spaced-repetition review schedules</span>
              </label>
              <div className="rd-new-pass-panel__actions">
                <Button
                  type="button"
                  loading={resetting}
                  onClick={() => void confirmNewPass()}
                >
                  Confirm new pass
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={resetting}
                  onClick={() => setConfirmOpen(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          {resetNotice ? (
            <p
              className={
                resetNotice.tone === "error"
                  ? "student-error rd-reset-notice"
                  : "student-notice rd-reset-notice"
              }
            >
              {resetNotice.text}
            </p>
          ) : null}
        </div>
      </div>

      <div className="rd-subject-concepts">
        <ConceptExplorer
          subject={subject}
          concepts={localConcepts}
          setSize={setSize}
        />
      </div>
    </div>
  );
}
