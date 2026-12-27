import type { Metadata } from "next";
import { requireStudent, trapsBundle } from "../../../lib/traps";
import { onboardingEnabled } from "../../../lib/onboarding";
import { TrapsView, parseTab } from "../../../components/student/TrapsView";
import { TipSlip } from "../../../components/student/TipSlip";

export const metadata: Metadata = { title: "My tests" };

export const dynamic = "force-dynamic";

export default async function TrapsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  await requireStudent();
  const obOn = onboardingEnabled();
  const [query, bundle] = await Promise.all([searchParams, trapsBundle(obOn)]);
  const data = bundle?.overview ?? null;
  const mocks = bundle?.recentMocks ?? null;
  const ob = bundle?.onboarding ?? null;
  if (!data) throw new Error("Failed to load test overview.");
  const tab = parseTab(typeof query.tab === "string" ? query.tab : undefined);
  const showTip = Boolean(
    obOn && ob && !ob.tipsMuted && !ob.seenTips.includes("traps"),
  );
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      {showTip ? <TipSlip tipId="traps" enabled /> : null}
      <TrapsView overview={data} recentMocks={mocks ?? []} tab={tab} />
    </main>
  );
}
