import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {activity, home, onboardingState, progress, requireStudent, studentPrefs, subjectReadiness} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {ProgressView} from '../../../components/student/ProgressView';
import {TipSlip} from '../../../components/student/TipSlip';

export const metadata: Metadata = {title: 'Mark sheet'};

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
  await requireStudent();
  const obOn = onboardingEnabled();
  const [data, h, ob, prefs, act, readiness] = await Promise.all([
    progress(),
    home(),
    obOn ? onboardingState() : Promise.resolve(null),
    studentPrefs(),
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
        exam={prefs?.exam ?? 'neetpg'}
        activityDays={act}
        readiness={readiness}
      />
    </main>
  );
}
