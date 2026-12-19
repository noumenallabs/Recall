import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {progressBundle, requireStudent} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {ProgressView} from '../../../components/student/ProgressView';
import {TipSlip} from '../../../components/student/TipSlip';

export const metadata: Metadata = {title: 'Mark sheet'};

export const dynamic = 'force-dynamic';

export default async function ProgressPage() {
  await requireStudent();
  const obOn = onboardingEnabled();
  const bundle = await progressBundle(obOn);
  const data = bundle?.progress ?? null;
  const h = bundle?.home ?? null;
  const ob = bundle?.onboarding ?? null;
  const ov = bundle?.overview ?? null;
  const act = bundle?.activity ?? null;
  const readiness = bundle?.readiness ?? null;
  if (!data || !h) redirect('/');
  const showTip = Boolean(obOn && ob && !ob.tipsMuted && !ob.seenTips.includes('progress'));
  return (
    <main className="student-main">
      {showTip ? <TipSlip tipId="progress" enabled /> : null}
      <ProgressView
        progress={data}
        home={h}
        exam={ov?.prefs?.exam ?? 'neetpg'}
        activityDays={act}
        readiness={readiness}
        concepts={ov?.concepts ?? []}
      />
    </main>
  );
}
