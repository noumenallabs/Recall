import type {Metadata} from 'next';
import {onboardingState, requireStudent, SUBJECTS} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {LogFlow} from '../../../components/student/LogFlow';
import {TipSlip} from '../../../components/student/TipSlip';

export const metadata: Metadata = {title: 'Log a GT'};

export const dynamic = 'force-dynamic';

export default async function LogPage() {
  await requireStudent();
  const obOn = onboardingEnabled();
  const ob = obOn ? await onboardingState() : null;
  const showTip = Boolean(obOn && ob && !ob.tipsMuted && !ob.seenTips.includes('log'));
  return (
    <main className="student-main">
      <h1 className="student-h1">Log a GT</h1>
      {showTip ? <TipSlip tipId="log" enabled /> : null}
      <LogFlow subjects={SUBJECTS} />
    </main>
  );
}
