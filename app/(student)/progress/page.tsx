import {Suspense} from 'react';
import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {activity, home, onboardingState, overview, progress, requireStudent, studyProfile, subjectReadiness} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {computeMissedDays} from '../../../lib/countdown-planner';
import {ProgressView} from '../../../components/student/ProgressView';
import {ProgressSkeleton} from '../../../components/student/LoadingSkeletons';
import {TipSlip} from '../../../components/student/TipSlip';

export const metadata: Metadata = {title: 'Mark sheet'};

export const dynamic = 'force-dynamic';

async function ProgressContent() {
  const obOn = onboardingEnabled();
  const [data, h, ob, ov, act, readiness, profile] = await Promise.all([
    progress(),
    home(),
    onboardingState(),
    overview(),
    activity(60),
    subjectReadiness(),
    studyProfile(),
  ]);
  if (!data || !h) redirect('/');
  const showTip = Boolean(obOn && ob && !ob.tipsMuted && !ob.seenTips.includes('progress'));
  const examDate = profile?.targetSitting ?? ob?.targetSitting ?? null;
  const dailyMinutes = profile?.dailyMinutes ?? ob?.dailyMinutes ?? 60;
  const missedDays = profile?.missedDays ?? data.missedDays ?? computeMissedDays(act, h.today);
  return (
    <>
      {showTip ? <TipSlip tipId="progress" enabled /> : null}
      <ProgressView
        progress={data}
        home={h}
        exam={profile?.exam ?? ov?.prefs?.exam ?? 'neetpg'}
        showMarks={profile?.showMarks ?? ov?.prefs?.showMarks ?? false}
        examDate={examDate}
        dailyMinutes={dailyMinutes}
        missedDays={missedDays}
        activityDays={act}
        readiness={readiness}
        concepts={ov?.concepts ?? []}
      />
    </>
  );
}

export default async function ProgressPage() {
  await requireStudent();
  return (
    <main className="student-main">
      <Suspense fallback={<ProgressSkeleton />}>
        <ProgressContent />
      </Suspense>
    </main>
  );
}
