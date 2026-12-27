"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signOut, submitReview } from "./actions";
import type { ReviewEntry } from "../lib/queue";
import { TextareaField } from "../components/ui/Field";

const fixtures: ReviewEntry[] = [
  {
    id: "M0-001",
    versionId: "fixture-1",
    type: "Question",
    tier: "B",
    title: "Worked example: review a single-best-answer item",
    flag: "Evidence anchor missing",
    text: "This fictional item exercises the checklist and decision flow. It contains no clinical claim, question, or patient information.",
    anchors: [],
  },
  {
    id: "M0-002",
    versionId: "fixture-2",
    type: "Concept note",
    tier: "C",
    title: "Worked example: check a concept note",
    flag: "Scope check needed",
    text: "This fictional item checks the card layout and editor feedback. No educational content is present.",
    anchors: [],
  },
];
const checks = [
  "The evidence supports each claim.",
  "The item is clear and unambiguous.",
  "The source and reuse status are appropriate.",
];

// Drafts live in this tab only (sessionStorage), per exact version, and are cleared on save or sign-out.
const DRAFT = "recall-review-draft:";
function clearDrafts() {
  try {
    for (const k of Object.keys(sessionStorage))
      if (k.startsWith(DRAFT)) sessionStorage.removeItem(k);
  } catch {}
}
type Pagination = {
  tier: string | null;
  unit: string | null;
  anchor: string | null;
  before: string | null;
  after: string | null;
};
function queueUrl(
  tier: string | null,
  unit: string | null,
  direction?: "before" | "after",
  anchor?: string,
) {
  const params = new URLSearchParams();
  if (tier) params.set("tier", tier);
  if (unit) params.set("unit", unit);
  if (direction && anchor) params.set(direction, anchor);
  return params.size ? "/review?" + params : "/review";
}
export default function ReviewDesk({
  items = fixtures,
  preview = false,
  showReadiness = false,
  pagination,
}: {
  items?: ReviewEntry[];
  preview?: boolean;
  showReadiness?: boolean;
  pagination?: Pagination;
}) {
  const [selection, pick] = useState<string | null>(null),
    [done, record] = useState<string[]>([]),
    [skipped, skip] = useState<string[]>([]),
    [notice, msg] = useState("");
  const outstanding = items.filter((x) => !done.includes(x.versionId));
  // Skipped items stay in the queue, after the ones not yet looked at.
  const available = [
    ...outstanding.filter((x) => !skipped.includes(x.versionId)),
    ...outstanding.filter((x) => skipped.includes(x.versionId)),
  ];
  const item = available.find((x) => x.versionId === selection) ?? available[0];
  function select(id: string) {
    pick(id);
    msg("");
  }
  function defer(entry: ReviewEntry) {
    const next = available.find(
      (x) => x.versionId !== entry.versionId && !skipped.includes(x.versionId),
    );
    skip((list) => [
      ...list.filter((v) => v !== entry.versionId),
      entry.versionId,
    ]);
    pick(next?.versionId ?? null);
    msg(
      `Skipped item ${entry.id.slice(0, 8)} for now. Nothing was recorded; it stays in your queue.`,
    );
  }
  async function decide(
    entry: ReviewEntry,
    decision: "approve" | "reject",
    checklist: boolean[],
    rationale: string,
    seconds: number,
  ) {
    const result = preview
      ? {
          ok: true,
          message:
            decision === "approve"
              ? "Approval recorded for this fixture only. Nothing was published."
              : "Changes requested for this fixture only. Nothing was published.",
        }
      : await submitReview({
          versionId: entry.versionId,
          decision,
          checklist,
          rationale,
          seconds,
        });
    if (result.ok) {
      record((list) => [...list, entry.versionId]);
      try {
        sessionStorage.removeItem(DRAFT + entry.versionId);
      } catch {}
      msg(
        `${result.message} (${decision === "approve" ? "Approved" : "Changes requested"}: item ${entry.id.slice(0, 8)}, version ${entry.versionId.slice(0, 8)}.)`,
      );
    }
    return result;
  }
  return (
    <>
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <header className="top review-top">
        <div className="mark">
          <span aria-hidden="true">R</span>
          <strong>Recall</strong>
        </div>
        <div className="topright">
          <span className="badge workspace-mode">
            {preview ? "Local fixture preview" : "Private review desk"}
          </span>
          {showReadiness && (
            <Link href="/readiness" className="badge">
              Release readiness
            </Link>
          )}
          {!preview && (
            <form className="signout" action={signOut} onSubmit={clearDrafts}>
              <button>Sign out</button>
            </form>
          )}
        </div>
      </header>
      <main id="workspace">
        <div className="intro">
          <p className="eyebrow">CONTENT OPERATIONS / M0</p>
          <h1>Review desk</h1>
          <p>Evaluate the evidence before anything reaches a student.</p>
        </div>
        <p role="status" className={notice ? "success" : "sr-only"}>
          {notice}
        </p>
        <div className="workspace">
          <aside aria-label="Review queue">
            <div className="asidetop">
              <h2>Review queue</h2>
              <span>
                {outstanding.length} {pagination ? "on this page" : "open"}
              </span>
            </div>
            {pagination && (
              <>
                <form className="queue-controls" method="get" action="/review">
                  <label className="tier-filter">
                    Risk tier{" "}
                    <select name="tier" defaultValue={pagination.tier ?? ""}>
                      <option value="">All</option>
                      {["A", "B", "C"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <label className="tier-filter">
                    Concept code{" "}
                    <input
                      name="unit"
                      defaultValue={pagination.unit ?? ""}
                      placeholder="All concepts, or e.g. MED-wenckebach"
                      pattern="[A-Z]{2,3}[0-9]{2}|[A-Z]{3}-[a-z0-9\-]{1,72}"
                      maxLength={76}
                    />
                  </label>
                  <button type="submit">Apply</button>
                </form>
                {(pagination.anchor || pagination.after) && (
                  <nav className="queue-nav" aria-label="Queue pages">
                    {pagination.before && (
                      <Link
                        href={queueUrl(
                          pagination.tier,
                          pagination.unit,
                          "before",
                          pagination.before,
                        )}
                        prefetch={false}
                      >
                        Previous page
                      </Link>
                    )}
                    {pagination.anchor && !pagination.before && (
                      <Link
                        href={queueUrl(pagination.tier, pagination.unit)}
                        prefetch={false}
                      >
                        First page
                      </Link>
                    )}
                    {pagination.after && (
                      <Link
                        href={queueUrl(
                          pagination.tier,
                          pagination.unit,
                          "after",
                          pagination.after,
                        )}
                        prefetch={false}
                      >
                        Next page
                      </Link>
                    )}
                  </nav>
                )}
              </>
            )}
            {available.length > 0 && (
              <>
                <div className="mobile-picker">
                  <label htmlFor="review-item">Item to review</label>
                  <select
                    id="review-item"
                    value={item?.versionId}
                    onChange={(e) => select(e.target.value)}
                  >
                    {available.map((x) => (
                      <option key={x.versionId} value={x.versionId}>
                        Tier {x.tier} · {x.type} · {x.title}
                        {skipped.includes(x.versionId) ? " (skipped)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="wide-queue">
                  {available.map((x) => (
                    <button
                      className="queue"
                      type="button"
                      key={x.versionId}
                      aria-pressed={item?.versionId === x.versionId}
                      onClick={() => select(x.versionId)}
                    >
                      <span>
                        {x.id.slice(0, 8)} · {x.type}
                      </span>
                      <strong>{x.title}</strong>
                      <small>
                        Tier {x.tier} ·{" "}
                        {skipped.includes(x.versionId)
                          ? "Skipped for now"
                          : "Needs review"}
                      </small>
                    </button>
                  ))}
                </div>
              </>
            )}
          </aside>
          {item ? (
            <ReviewItem
              key={item.versionId}
              item={item}
              preview={preview}
              decide={decide}
              defer={available.length > 1 ? defer : undefined}
            />
          ) : (
            <article className="review-empty">
              <h2>
                {pagination?.anchor
                  ? "No items on this page"
                  : pagination?.tier || pagination?.unit
                    ? "No matching items"
                    : "You’re caught up"}
              </h2>
              <p className="review-state">
                {pagination?.anchor
                  ? "Try another page or risk tier."
                  : pagination?.tier || pagination?.unit
                    ? "Change the concept code or risk tier."
                    : "No more items are waiting for your review."}
              </p>
            </article>
          )}
        </div>
      </main>
    </>
  );
}
type Decide = (
  entry: ReviewEntry,
  decision: "approve" | "reject",
  checks: boolean[],
  reason: string,
  seconds: number,
) => Promise<{ ok: boolean; message: string }>;
function ReviewItem({
  item,
  preview,
  decide,
  defer,
}: {
  item: ReviewEntry;
  preview: boolean;
  decide: Decide;
  defer?: (entry: ReviewEntry) => void;
}) {
  const [tick, time] = useState(0),
    [list, set] = useState<boolean[]>([false, false, false]),
    [reason, note] = useState(""),
    [error, msg] = useState(""),
    [checklistError, setChecklistError] = useState(""),
    [reasonError, setReasonError] = useState(""),
    [pending, busy] = useState(false);
  const start = useRef(0),
    locked = useRef(false),
    checkRefs = useRef<Array<HTMLInputElement | null>>([]);
  useEffect(() => {
    start.current = Date.now();
    const id = setInterval(
      () => time(Math.floor((Date.now() - start.current) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  }, []);
  // Restore an interrupted draft for this exact version, then keep it saved as the reviewer types.
  const restored = useRef(false);
  useEffect(() => {
    try {
      const d = JSON.parse(
        sessionStorage.getItem(DRAFT + item.versionId) ?? "null",
      );
      if (
        d &&
        typeof d.reason === "string" &&
        Array.isArray(d.list) &&
        d.list.length === 3
      ) {
        note(d.reason);
        set(d.list.map(Boolean));
      }
    } catch {}
    restored.current = true;
  }, [item.versionId]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      if (reason || list.some(Boolean))
        sessionStorage.setItem(
          DRAFT + item.versionId,
          JSON.stringify({ reason, list }),
        );
      else sessionStorage.removeItem(DRAFT + item.versionId);
    } catch {}
  }, [item.versionId, reason, list]);
  async function submit(decision: "approve" | "reject") {
    if (locked.current) return;
    const missingCheckIndex =
      decision === "approve" ? list.findIndex((v) => !v) : -1;
    const nextChecklistError =
      missingCheckIndex >= 0
        ? "Confirm all 3 checklist items before approving."
        : "";
    const nextReasonError = !reason.trim()
      ? decision === "approve"
        ? "Enter a decision rationale before approving."
        : "Enter a decision rationale explaining what needs to change."
      : "";
    if (nextChecklistError || nextReasonError) {
      setChecklistError(nextChecklistError);
      setReasonError(nextReasonError);
      msg(
        nextChecklistError && nextReasonError
          ? "Complete all 3 checklist items and enter a decision rationale before approving."
          : nextChecklistError || nextReasonError,
      );
      if (missingCheckIndex >= 0) checkRefs.current[missingCheckIndex]?.focus();
      else document.getElementById("reason")?.focus();
      return;
    }
    setChecklistError("");
    setReasonError("");
    locked.current = true;
    busy(true);
    msg("");
    try {
      const result = await decide(
        item,
        decision,
        list,
        reason,
        Math.min(14400, Math.floor((Date.now() - start.current) / 1000)),
      );
      if (!result.ok) msg(result.message);
    } catch {
      msg("The review could not be saved. Try again.");
    } finally {
      locked.current = false;
      busy(false);
    }
  }
  return (
    <article aria-label="Selected review item">
      <div className="itemtop">
        <div>
          <p className="eyebrow">
            {preview ? item.id : "ITEM " + item.id.slice(0, 8)} / VERSION{" "}
            {preview ? "01" : item.versionId.slice(0, 8)}
          </p>
          <p className="badge" data-tier={item.tier}>
            Risk tier {item.tier} · {item.type}
          </p>
          <h2>{item.title}</h2>
        </div>
        <span className="timer">
          <span className="sr-only">Elapsed review time: </span>
          {Math.floor(tick / 60)}:{String(tick % 60).padStart(2, "0")}
        </span>
      </div>
      <div className="fixture">
        <strong>{item.flag}</strong>
        {preview && <p>{item.text}</p>}
      </div>
      {!preview && (
        <>
          <section className="reading" aria-label="Item under review">
            {item.blocks?.slice(0, 1).map((b) => (
              <div key={b.label}>
                <h3>{b.label}</h3>
                <p>{b.text}</p>
              </div>
            ))}
            {!!item.options?.length && (
              <>
                <h3>Answer choices</h3>
                <ol className="option-list">
                  {item.options.map((o) => (
                    <li key={o.label}>
                      <span aria-hidden="true">{o.label}</span>
                      <p>{o.text}</p>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {item.blocks?.slice(1).map((b) => (
              <div key={b.label}>
                <h3>{b.label}</h3>
                <p>{b.text}</p>
              </div>
            ))}
            <details open={!item.blocks?.length}>
              <summary>
                {item.blocks?.length
                  ? "Full version payload"
                  : "Item payload (no recognized content fields)"}
              </summary>
              <pre className="entrybody">{item.text}</pre>
            </details>
            {item.anchors.length > 0 && (
              <>
                <h3>Evidence</h3>
                <ul className="anchorlist">
                  {item.anchors.map((a, i) => (
                    <li key={i}>
                      <a href={a.url} target="_blank" rel="noopener noreferrer">
                        {a.label}
                      </a>
                      {a.locator && <small> · {a.locator}</small>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit("approve");
        }}
        noValidate
        aria-busy={pending}
      >
        <fieldset
          disabled={pending}
          aria-describedby={
            checklistError ? "checklist-hint checklist-error" : "checklist-hint"
          }
        >
          <legend>Review checklist</legend>
          <p id="checklist-hint" className="ui-field__hint">
            Confirm all 3 checks to approve. Decision rationale is required for
            all decisions.
          </p>
          {checks.map((x, i) => (
            <label className="check" key={x}>
              <input
                ref={(el) => {
                  checkRefs.current[i] = el;
                }}
                type="checkbox"
                checked={list[i]}
                aria-invalid={checklistError && !list[i] ? true : undefined}
                onChange={(e) => {
                  const next = list.map((v, j) =>
                    j === i ? e.target.checked : v,
                  );
                  set(next);
                  if (checklistError && next.every(Boolean)) {
                    setChecklistError("");
                    if (!reasonError) msg("");
                  }
                }}
              />
              {x}
            </label>
          ))}
          {checklistError && (
            <p id="checklist-error" className="ui-field__error">
              {checklistError}
            </p>
          )}
          <TextareaField
            id="reason"
            className="rationale-field"
            label="Decision rationale"
            required
            rows={3}
            maxLength={4000}
            value={reason}
            onChange={(e) => {
              const val = e.target.value;
              note(val);
              if (reasonError && val.trim()) {
                setReasonError("");
                if (!checklistError) msg("");
              }
            }}
            placeholder="Describe what you checked or what needs to change."
            error={reasonError || undefined}
          />
        </fieldset>
        <div className="actions">
          {defer && (
            <button
              type="button"
              onClick={() => defer(item)}
              disabled={pending}
            >
              Skip for now
            </button>
          )}
          <button
            type="button"
            onClick={() => void submit("reject")}
            disabled={pending}
          >
            Request changes
          </button>
          <button className="primary" type="submit" disabled={pending}>
            {pending
              ? "Saving…"
              : preview
                ? "Approve fixture"
                : "Approve version"}
          </button>
        </div>
        {error && (
          <p className="notice ui-field__error" role="alert">
            {error}
          </p>
        )}
        <p className="notice">
          {preview
            ? "Preview only. Decisions are not stored or published."
            : "Your decision applies only to this version. It does not publish the item."}
        </p>
      </form>
    </article>
  );
}
