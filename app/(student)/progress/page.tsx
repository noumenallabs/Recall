import { Suspense } from "react";
import type { Metadata } from "next";
import { progressBundle, requireStudent } from "../../../lib/traps";
import { onboardingEnabled } from "../../../lib/onboarding";
import { computeMissedDays } from "../../../lib/countdown-planner";
import { ProgressView } from "../../../components/student/ProgressView";
import { ProgressSkeleton } from "../../../components/student/LoadingSkeletons";
import { TipSlip } from "../../../components/student/TipSlip";

export const metadata: Metadata = { title: "Mark sheet" };

export const dynamic = "force-dynamic";

async function ProgressContent() {
  const obOn = onboardingEnabled();
  const bundle = await progressBundle();
  const data = bundle?.progress ?? null;
  const h = bundle?.home ?? null;
  const ob = bundle?.onboarding ?? null;
  const ov = bundle?.overview ?? null;
  const act = bundle?.activity ?? null;
  const readiness = bundle?.readiness ?? null;
  const profile = bundle?.profile ?? null;
  const recentMocks = bundle?.recentMocks ?? null;
  if (!data || !h) throw new Error("Failed to load mark sheet.");
  const showTip = Boolean(
    obOn && ob && !ob.tipsMuted && !ob.seenTips.includes("progress"),
  );
  const examDate = profile?.targetSitting ?? ob?.targetSitting ?? null;
  const dailyMinutes = profile?.dailyMinutes ?? ob?.dailyMinutes ?? 60;
  const weeklySchedule = profile?.weeklySchedule ?? null;
  const missedDays =
    profile?.missedDays ??
    data.missedDays ??
    computeMissedDays(act, h.today, weeklySchedule);
  return (
    <>
      {showTip ? <TipSlip tipId="progress" enabled /> : null}
      <ProgressView
        progress={data}
        home={h}
        exam={profile?.exam ?? ov?.prefs?.exam ?? "neetpg"}
        showMarks={profile?.showMarks ?? ov?.prefs?.showMarks ?? false}
        examDate={examDate}
        dailyMinutes={dailyMinutes}
        weeklySchedule={weeklySchedule}
        missedDays={missedDays}
        dailyNewCap={profile?.dailyNewCap ?? null}
        dailyReviewCap={profile?.dailyReviewCap ?? null}
        activityDays={act}
        readiness={readiness}
        recentMocks={recentMocks}
        concepts={ov?.concepts ?? []}
      />
    </>
  );
}

export default async function ProgressPage() {
  await requireStudent();
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <Suspense fallback={<ProgressSkeleton />}>
        <ProgressContent />
      </Suspense>
    </main>
  );
}
