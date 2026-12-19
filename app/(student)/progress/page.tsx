import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {activity, home, onboardingState, overview, progress, requireStudent, subjectReadiness} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {ProgressView} from '../../../components/student/ProgressView';
import {TipSlip} from '../../../components/student/TipSlip';

export const metadata: Metadata = {title: 'Mark sheet'};

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
  await requireStudent();
  const obOn = onboardingEnabled();
  const [data, h, ob, ov, act, readiness] = await Promise.all([
    progress(),
    home(),
    onboardingState(),
    overview(),
    activity(60),
    subjectReadiness(),
  ]);
  if (!data || !h) redirect('/');
  const showTip = Boolean(obOn && ob && !ob.tipsMuted && !ob.seenTips.includes('progress'));
  return (
    <main className="student-main">
      {showTip ? <TipSlip tipId="progress" enabled /> : null}
      <ProgressView
        progress={data}
        home={h}
        exam={ov?.prefs?.exam ?? 'neetpg'}
        showMarks={ov?.prefs?.showMarks ?? false}
        targetSitting={ob?.targetSitting ?? null}
        activityDays={act}
        readiness={readiness}
        concepts={ov?.concepts ?? []}
      />
    </main>
  );
}
