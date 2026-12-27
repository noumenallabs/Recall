import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  authConfig,
  errorCode,
  readinessDetail,
  releaseReadiness,
  type ReadinessDetail,
  type ReleaseReadiness,
} from "../../lib/session";
import "./readiness.css";

export const metadata: Metadata = { title: "Release readiness" };

export const dynamic = "force-dynamic";
const quantity = (n: number, label: string) =>
  n + " " + label + (n === 1 ? "" : "s");
async function read(): Promise<ReleaseReadiness | undefined | null> {
  if (!authConfig()) return null;
  try {
    return await releaseReadiness();
  } catch (e) {
    if (errorCode(e) === "42501") return null;
    return undefined;
  }
}
async function detail(): Promise<ReadinessDetail | undefined> {
  try {
    return (await readinessDetail()) ?? undefined;
  } catch {
    return undefined;
  }
}
const REASON: Record<string, string> = {
  held_clinical: "Held for clinical review",
  held_editorial: "Held for editorial rewrite",
  duplicate: "Possible duplicate",
  image_ref: "Refers to an image students cannot see",
  key_doubtful: "Key in doubt",
  multi_key: "More than one defensible answer",
  chatgpt_clinical_gate: "External clinical check pending",
  invalid_flags: "Malformed flags",
};
export default async function Readiness() {
  const report = await read();
  if (report === null) notFound();
  const more = report ? await detail() : undefined;
  return (
    <>
      <a href="#readiness" className="skip">
        Skip to release readiness
      </a>
      <header className="top">
        <div className="mark">
          <span aria-hidden="true">R</span>
          <strong>Recall</strong>
        </div>
        <Link href="/review">Review queue</Link>
      </header>
      <main id="readiness" className="readiness">
        <p className="eyebrow">PRIVATE · MEDICAL LEAD</p>
        <h1>Release readiness</h1>
        <p>
          See what’s ready and what’s missing. This screen cannot approve or
          publish content.
        </p>
        {report === undefined ? (
          <p role="alert">
            The readiness data couldn’t load. Refresh to try again.
          </p>
        ) : (
          <>
            <dl className="readiness-counts">
              <div>
                <dt>In review</dt>
                <dd>{report.in_review}</dd>
              </div>
              <div>
                <dt>Changes requested</dt>
                <dd>{report.rejected}</dd>
              </div>
              <div>
                <dt>Approved versions</dt>
                <dd>{report.approved}</dd>
              </div>
              <div>
                <dt>Approved, rights pending</dt>
                <dd>{report.missing_rights}</dd>
              </div>
              <div>
                <dt>Eligible for lead release</dt>
                <dd>{report.eligible}</dd>
              </div>
              <div>
                <dt>In the active release</dt>
                <dd>{report.released}</dd>
              </div>
            </dl>
            <p className="readiness-note">
              These totals overlap: approved versions include the eligible ones,
              and eligible versions include those in the active release. The
              differences are below.
            </p>
            {more ? (
              <section aria-labelledby="differences">
                <h2 id="differences">How they differ</h2>
                <ul>
                  <li>
                    {quantity(more.eligibleNotReleased, "eligible version")} not
                    yet in the active release.
                  </li>
                  <li>
                    {quantity(more.approvedHeld, "approved version")} with
                    rights evidence held back by a release hold.
                  </li>
                  <li>
                    {quantity(more.releasedNowBlocked, "released version")} that
                    now carry a release hold.
                  </li>
                  <li>
                    {quantity(more.supersededInRelease, "released item")} whose
                    current version has changed since release (students still
                    see the released version).
                  </li>
                  {more.transferProposals > 0 && (
                    <li>
                      {quantity(
                        more.transferProposals,
                        "approved transfer proposal",
                      )}
                      , never released directly.
                    </li>
                  )}
                </ul>
                {more.holdReasons.length > 0 && (
                  <>
                    <h3>Why approved versions are held</h3>
                    <ul>
                      {more.holdReasons.map((r) => (
                        <li key={r.reason}>
                          {REASON[r.reason] ?? r.reason}: {r.count}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {Object.keys(more.byKind).length > 0 && (
                  <p>
                    {Object.entries(more.byKind)
                      .map(
                        ([k, v]) =>
                          `${k === "note" ? "Notes" : "Questions"}: ${v.released} of ${v.approved} approved are released`,
                      )
                      .join(" · ")}
                    .
                  </p>
                )}
              </section>
            ) : (
              <p role="status">
                The breakdown couldn’t load. The totals above are still current.
              </p>
            )}
            <section aria-labelledby="remaining">
              <h2 id="remaining">Before a student pilot</h2>
              <p>
                {quantity(report.notes, "note")} and{" "}
                {quantity(report.questions, "question")} in the content queue.{" "}
                {quantity(
                  report.verified_reviewers,
                  "verified subject reviewer",
                )}
                .
              </p>
              <p>
                Eligibility is specific to the reviewed version and its rights
                evidence. A signed pilot gate and a separate release decision
                are still required.
              </p>
            </section>
          </>
        )}
      </main>
    </>
  );
}
