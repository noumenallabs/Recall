import { localOnly, localSession } from "../../lib/lab/access";
import { lookup } from "../../lib/lab/store.mjs";
import { panel, profiles, reasons, sources } from "../../lib/lab/engine.mjs";
import { labAction } from "./actions";
import Link from "next/link";
import "./lab.css";
import { LabSubmit } from "./lab-submit";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = {
  title: "Recall · Pilot lab",
  robots: { index: false, follow: false },
};
const title = (s: string) => s.replaceAll("-", " ");
const stages = {
  baseline: "Diagnostic",
  daily: "Daily practice",
  assessment: "Unseen assessment",
  results: "Pilot results",
};
const steps = [
  ["baseline", "Diagnose"],
  ["daily", "Review"],
  ["assessment", "Assess"],
  ["results", "Results"],
] as const;
function Progress({
  label,
  done,
  total,
}: {
  label: string;
  done: number;
  total: number;
}) {
  return (
    <div className="lab-progress" aria-live="polite">
      <span>
        {label} · {done} of {total} answered
      </span>
      <progress aria-label={label + " progress"} value={done} max={total} />
    </div>
  );
}
export default async function Lab({
  searchParams,
}: {
  searchParams: Promise<{ practice?: string; message?: string }>;
}) {
  await localOnly();
  const query = await searchParams,
    id = await localSession(),
    record = id ? lookup(id) : null,
    view = record
      ? panel(record, typeof query.practice === "string" ? query.practice : "")
      : null;
  return (
    <div className="lab">
      <a className="skip" href="#lab-main">
        Skip to workspace
      </a>
      <header className="lab-header">
        <div>
          <strong>Recall</strong>
          <span> / Pilot lab</span>
        </div>
        <span className="lab-badge">Synthetic · Local only</span>
      </header>
      <main id="lab-main">
        <div className="lab-intro">
          <div>
            <p className="lab-kicker">NEET PG / INI-CET WORKFLOW REHEARSAL</p>
            <h1>
              {view
                ? stages[view.stage as keyof typeof stages]
                : "Try the study loop"}
            </h1>
            <p>
              {view
                ? view.profile.label + " · " + view.minutes + " min/day"
                : "Explore the full study workflow with fictional logic exercises. No real medical content, students or exam scoring."}
            </p>
          </div>
          {view && (
            <aside className="lab-day" aria-label="Fixture clock">
              <span>SIMULATED DAY</span>
              <b>{view.day}</b>
            </aside>
          )}
        </div>
        {view && (
          <ol className="lab-steps" aria-label="Rehearsal stages">
            {steps.map(([id, label], i) => (
              <li
                key={id}
                aria-current={view.stage === id ? "step" : undefined}
              >
                <span aria-hidden="true">{i + 1}</span> {label}
              </li>
            ))}
          </ol>
        )}
        {query.message && (
          <p className="lab-message" role="alert">
            {String(query.message).slice(0, 140)}
          </p>
        )}
        {!view ? (
          <section className="lab-card start-card">
            <p className="lab-kicker">START HERE</p>
            <h2>Set up a fictional learner</h2>
            <form action={labAction}>
              <input type="hidden" name="action" value="start" />
              <label htmlFor="profile">Exam profile</label>
              <select id="profile" name="profile">
                {Object.entries(profiles).map(([key, p]) => (
                  <option key={key} value={key}>
                    {p.label}
                  </option>
                ))}
              </select>
              <label htmlFor="minutes">Practice budget</label>
              <select name="minutes" id="minutes">
                <option value="10">10 minutes</option>
                <option value="20">20 minutes</option>
                <option value="30">30 minutes</option>
              </select>
              <label className="lab-check">
                <input type="checkbox" name="consent" value="1" required /> I
                understand this is fictional test data and not a student pilot.
              </label>
              <LabSubmit
                idle="Start local rehearsal"
                busy="Starting rehearsal…"
              />
            </form>
          </section>
        ) : (
          <>
            {view.stage === "daily" && query.practice && !view.question && (
              <p className="lab-message">
                That exercise is no longer due. Choose an available exercise
                from today’s review.
              </p>
            )}
            <div className="lab-content">
              <section className="lab-primarypane">
                {view.stage === "baseline" && (
                  <Progress
                    label="Diagnostic"
                    done={view.baselineDone}
                    total={view.baselineTotal}
                  />
                )}
                {view.stage === "assessment" && (
                  <Progress
                    label="Unseen items"
                    done={view.holdoutDone}
                    total={view.eligible}
                  />
                )}
                {view.last &&
                  (view.last.kind === "practice" ? (
                    <section className="lab-feedback" role="status">
                      <strong>
                        {view.last.provisional
                          ? "Correct guess · Still in review"
                          : view.last.correct
                            ? "Correct"
                            : "Not quite · Review scheduled"}
                      </strong>
                      <p>{view.last.text}</p>
                    </section>
                  ) : (
                    <p className="lab-message" role="status">
                      {view.last.text}
                    </p>
                  ))}
                {view.question ? (
                  <section className="lab-card lab-question">
                    <p className="lab-kicker">
                      {view.question.kind === "holdout"
                        ? "RESERVED ASSESSMENT ITEM"
                        : "FICTIONAL EXERCISE"}
                    </p>
                    <h2>{view.question.label}</h2>
                    <p>{view.question.stem}</p>
                    {view.question.kind === "practice" && (
                      <Link className="lab-back" href="/lab">
                        Back to due review
                      </Link>
                    )}
                    <form action={labAction}>
                      <input type="hidden" name="action" value="answer" />
                      <input type="hidden" name="id" value={view.question.id} />
                      <fieldset>
                        <legend>Choose one answer</legend>
                        {view.question.choices.map(
                          (option: string, i: number) => (
                            <label className="lab-choice" key={option}>
                              <input
                                type="radio"
                                name="choice"
                                value={i}
                                required
                              />
                              <span>{option}</span>
                            </label>
                          ),
                        )}
                      </fieldset>
                      {view.question.kind !== "holdout" && (
                        <>
                          <label htmlFor="confidence">
                            Confidence before grading
                          </label>
                          <select
                            id="confidence"
                            name="confidence"
                            required
                            defaultValue=""
                          >
                            <option value="" disabled>
                              Choose confidence…
                            </option>
                            <option value="sure">Sure</option>
                            <option value="unsure">Unsure</option>
                            <option value="guess">Guess</option>
                          </select>
                        </>
                      )}
                      <LabSubmit idle="Submit answer" busy="Saving answer…" />
                    </form>
                  </section>
                ) : null}
                {view.stage === "daily" && !view.question && (
                  <section className="lab-card">
                    <p className="lab-kicker">TODAY</p>
                    <h2>Due review</h2>
                    <p>
                      {view.due.length
                        ? view.due.length +
                          " ready within your " +
                          view.minutes +
                          "-minute plan."
                        : "You’re caught up on today’s practice."}{" "}
                      Reserved assessment items stay out of review.
                    </p>
                    {view.due[0] && (
                      <Link
                        className="lab-next"
                        href={
                          "/lab?practice=" + encodeURIComponent(view.due[0].id)
                        }
                      >
                        Start next review <span aria-hidden="true">→</span>
                      </Link>
                    )}
                    {view.due.length ? (
                      <ul className="lab-queue">
                        {view.due.map(
                          (row: {
                            id: string;
                            label?: string;
                            reason: string;
                          }) => (
                            <li key={row.id}>
                              <div>
                                <strong>{row.label}</strong>
                                <small>{row.reason}</small>
                              </div>
                              <Link
                                href={
                                  "/lab?practice=" + encodeURIComponent(row.id)
                                }
                              >
                                Practice
                              </Link>
                            </li>
                          ),
                        )}
                      </ul>
                    ) : (
                      <p>
                        Log an external miss to practise it, or advance the
                        simulated day to see what’s due next.
                      </p>
                    )}
                    {view.overflowDue > 0 && (
                      <p>
                        {view.overflowDue} other due items sit outside the
                        selected practice budget.
                      </p>
                    )}
                  </section>
                )}
                {view.stage === "results" && view.results && (
                  <section className="lab-card">
                    <p className="lab-kicker">SYNTHETIC RESULTS</p>
                    <h2>Unseen assessment complete</h2>
                    <dl className="lab-score">
                      {Object.entries(view.results).map(([arm, result]) => (
                        <div key={arm}>
                          <dt>
                            {arm === "system"
                              ? "Practice arm"
                              : "Held-back arm"}
                          </dt>
                          <dd>
                            {result.correct} / {result.total}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <p>
                      Counts are from this fictional run only. They do not
                      measure learning effectiveness.
                    </p>
                    <a href="/lab/export">Download anonymous run summary</a>
                  </section>
                )}
              </section>
              <aside
                className="lab-modulepane"
                aria-label="Practice and maintenance tools"
              >
                {view.stage === "daily" && (
                  <>
                    <section className="lab-card">
                      <p className="lab-kicker">CAPTURE</p>
                      <h2>Log an external miss</h2>
                      <form action={labAction}>
                        <input type="hidden" name="action" value="log-miss" />
                        <label htmlFor="topic">Fixture concept</label>
                        <select id="topic" name="id">
                          {view.concepts.map(
                            (c: {
                              id: string;
                              group: string;
                              label: string;
                            }) => (
                              <option key={c.id} value={c.id}>
                                {c.group} · {c.label}
                              </option>
                            ),
                          )}
                        </select>
                        <label htmlFor="source">Source type</label>
                        <select id="source" name="source">
                          {sources.map((x) => (
                            <option key={x} value={x}>
                              {title(x)}
                            </option>
                          ))}
                        </select>
                        <label htmlFor="reason">Why did you miss it?</label>
                        <select id="reason" name="reason">
                          {reasons.map((x) => (
                            <option key={x} value={x}>
                              {title(x)}
                            </option>
                          ))}
                        </select>
                        <button className="lab-primary">Add to review</button>
                      </form>
                    </section>
                    <section className="lab-card">
                      <p className="lab-kicker">TEST CONTROLS</p>
                      <h2>Rehearse the next phase</h2>
                      <form action={labAction} className="lab-inline">
                        <input type="hidden" name="action" value="advance" />
                        <button name="days" value="1">
                          +1 day
                        </button>
                        <button name="days" value="30">
                          +30 days
                        </button>
                      </form>
                      <form action={labAction}>
                        <input
                          type="hidden"
                          name="action"
                          value="start-assessment"
                        />
                        <button disabled={view.day < 30 || view.eligible === 0}>
                          Open day-30 assessment
                        </button>
                      </form>
                      <form action={labAction}>
                        <input type="hidden" name="action" value="expand" />
                        <button disabled={view.expanded}>
                          Enable expansion fixtures
                        </button>
                      </form>
                    </section>
                  </>
                )}
                <section className="lab-card">
                  <p className="lab-kicker">
                    RELEASE &amp; MAINTENANCE REHEARSAL
                  </p>
                  <h2>Corrections log</h2>
                  <p>
                    Fixture revision {view.revision}. No public release can be
                    activated here.
                  </p>
                  <form action={labAction}>
                    <input type="hidden" name="action" value="report" />
                    <label htmlFor="issue">Test issue</label>
                    <select id="issue" name="reason">
                      <option value="ambiguous-wording">
                        Ambiguous wording
                      </option>
                      <option value="broken-flow">Broken flow</option>
                      <option value="wrong-source">Wrong source</option>
                    </select>
                    <button>Log test issue</button>
                  </form>
                  {view.reports.map(
                    (r: { id: string; status: string; reason: string }) => (
                      <div className="lab-report" key={r.id}>
                        <span>
                          {r.id}: {title(r.reason)} · {r.status}
                        </span>
                        {r.status === "open" && (
                          <form action={labAction}>
                            <input
                              type="hidden"
                              name="action"
                              value="close-report"
                            />
                            <button name="id" value={r.id}>
                              Mark reviewed
                            </button>
                          </form>
                        )}
                      </div>
                    ),
                  )}
                </section>
              </aside>
            </div>
            <footer>
              <a href="/lab/export">Export synthetic run</a>
              <form action={labAction}>
                <input type="hidden" name="action" value="reset" />
                <button>Reset local run</button>
              </form>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
