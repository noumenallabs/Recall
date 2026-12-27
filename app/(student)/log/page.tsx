import type { Metadata } from "next";
import { onboardingState, requireStudent, SUBJECTS } from "../../../lib/traps";
import { onboardingEnabled } from "../../../lib/onboarding";
import { LogFlow } from "../../../components/student/LogFlow";
import { TipSlip } from "../../../components/student/TipSlip";

export const metadata: Metadata = { title: "Log a miss" };

export const dynamic = "force-dynamic";

export default async function LogPage() {
  await requireStudent();
  const obOn = onboardingEnabled();
  const ob = obOn ? await onboardingState() : null;
  const showTip = Boolean(
    obOn && ob && !ob.tipsMuted && !ob.seenTips.includes("log"),
  );
  return (
    <main id="main-content" tabIndex={-1} className="student-main rd-log-page">
      <LogFlow
        subjects={SUBJECTS}
        tipSlot={showTip ? <TipSlip tipId="log" enabled /> : null}
      />
    </main>
  );
}
