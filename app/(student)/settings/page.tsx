import type {Metadata} from 'next';
import Link from 'next/link';
import {requireStudent, overview, resolvedIssuesCount, SUBJECTS} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {onboardingEnabled} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {authConfig, verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const [data, user, resolved] = await Promise.all([overview(), verifiedUser(), resolvedIssuesCount()]);
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  const canUpgradeEmail = guest && Boolean(authConfig()?.smtp);
  const email = !guest && user?.email ? user.email : null;
  if (!data) redirect('/');
  const prefs = data.prefs ?? {exam: 'neetpg' as const, showMarks: false, reminder: null};
  return (
    <main className="student-main rd-settings-page">
      <h1 className="rd-h1">Settings</h1>
      <p className="rd-meta rd-settings-sub">Changes save as you make them.</p>
      <p className="ui-small" style={{marginBottom: 16}}>
        <Link href="/settings/reports">
          Your question reports{resolved && resolved > 0 ? ` (${resolved} updated)` : ''}
        </Link>
      </p>
      <SettingsForm
        initial={prefs}
        subjects={SUBJECTS}
        concepts={data.concepts}
        showOnboarding={onboardingEnabled()}
        guest={guest}
        canUpgradeEmail={canUpgradeEmail}
        email={email}
        signOutSlot={<SignOutForm action={signOut} guest={guest} canUpgradeEmail={canUpgradeEmail} />}
      />
    </main>
  );
}
