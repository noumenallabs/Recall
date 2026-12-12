import type {Metadata} from 'next';
import {requireStudent, overview} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {onboardingEnabled} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const [data, user] = await Promise.all([overview(), verifiedUser()]);
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  if (!data) redirect('/');
  const prefs = data.prefs ?? {exam: 'neetpg' as const, showMarks: false, reminder: null};
  return (
    <main className="student-main rd-settings-page">
      <h1 className="rd-h1">Settings</h1>
      <p className="rd-meta rd-settings-sub">Changes save as you make them.</p>
      <SettingsForm
        initial={prefs}
        showOnboarding={onboardingEnabled()}
        guest={guest}
        signOutSlot={<SignOutForm action={signOut} guest={guest} />}
      />
    </main>
  );
}
