import type {Metadata} from 'next';
import Link from 'next/link';
import {requireStudent, resolvedIssuesCount, settingsCounts, studyProfile, SUBJECTS} from '../../../lib/traps';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {onboardingEnabled} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {authConfig, verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const [counts, profile, user, resolved] = await Promise.all([
    settingsCounts(),
    studyProfile(),
    verifiedUser(),
    resolvedIssuesCount(),
  ]);
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  const canUpgradeEmail = guest && Boolean(authConfig()?.smtp);
  const email = !guest && user?.email ? user.email : null;
  const prefs = {
    exam: profile?.exam ?? ('neetpg' as const),
    showMarks: profile?.showMarks ?? false,
    reminder: profile?.reminder ?? null,
    reminderTz: profile?.reminderTz ?? 'Asia/Kolkata',
    reminderEnabled: profile?.reminderEnabled ?? false,
    reminderChannel: profile?.reminderChannel ?? ('email' as const),
  };
  const conceptCount = counts?.conceptCount ?? 0;
  const pausedCount = counts?.pausedCount ?? 0;
  return (
    <main id="main-content" tabIndex={-1} className="student-main rd-settings-page">
      <h1 className="rd-h1">Settings</h1>
      <p className="rd-meta rd-settings-sub">Changes save as you make them.</p>
      <p className="ui-small" style={{marginBottom: 16, display: 'flex', gap: 16, flexWrap: 'wrap'}}>
        <Link href="/settings/reports">
          Your question reports{resolved && resolved > 0 ? ` (${resolved} updated)` : ''}
        </Link>
        <Link href="/settings/paused">
          Paused cards{pausedCount > 0 ? ` (${pausedCount})` : ''}
        </Link>
      </p>
      <SettingsForm
        initial={prefs}
        hasPushSubscription={profile?.hasPushSubscription ?? false}
        vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
        subjects={SUBJECTS}
        conceptCount={conceptCount}
        showOnboarding={onboardingEnabled()}
        guest={guest}
        canUpgradeEmail={canUpgradeEmail}
        email={email}
        signOutSlot={<SignOutForm action={signOut} guest={guest} canUpgradeEmail={canUpgradeEmail} />}
      />
    </main>
  );
}
