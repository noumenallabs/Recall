import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canViewReadiness, entries, errorCode } from "../../lib/session";
import { decodeQueue } from "../../lib/queue";
import { configured, myRole } from "../../lib/traps";
import ReviewDesk from "../review-desk";
import { AccessShell } from "../shell";

export const metadata: Metadata = { title: "Review desk" };

export const dynamic = "force-dynamic";
type Search = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) =>
  typeof v === "string" ? v : null;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export default async function Review({
  searchParams,
}: {
  searchParams: Search;
}) {
  if (process.env.LOCAL_FIXTURE_PREVIEW === "1") return <ReviewDesk preview />;
  if (!configured()) redirect("/");
  const role = await myRole().catch(() => undefined);
  if (role !== "reviewer" && role !== "lead_reviewer") redirect("/");
  const q = await searchParams;
  const tier = ["A", "B", "C"].includes(one(q.tier) ?? "") ? one(q.tier) : null;
  const unit = /^[A-Z]{2,3}[0-9]{2}$|^[A-Z]{3}-[a-z0-9-]{1,72}$/.test(
    one(q.unit) ?? "",
  )
    ? one(q.unit)
    : null;
  const before = uuid.test(one(q.before) ?? "") ? one(q.before) : null;
  const after = uuid.test(one(q.after) ?? "") ? one(q.after) : null;

  let page;
  try {
    page = await entries(tier, unit, before ?? after, Boolean(before));
  } catch (error) {
    if (errorCode(error) === "42501")
      return (
        <AccessShell title="Reviewer access required">
          <p>Your reviewer credentials haven’t been verified yet.</p>
        </AccessShell>
      );
    return (
      <AccessShell title="The review queue couldn’t load">
        <p>Refresh to try again.</p>
      </AccessShell>
    );
  }
  if (!page) redirect("/");
  const readiness = await canViewReadiness().catch(() => false);
  return (
    <ReviewDesk
      items={decodeQueue(page.rows)}
      showReadiness={Boolean(readiness)}
      pagination={{
        tier,
        unit,
        anchor: before ?? after,
        before: page.before,
        after: page.after,
      }}
    />
  );
}
