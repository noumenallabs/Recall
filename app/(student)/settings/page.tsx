import type {Metadata} from 'next';
import {requireStudent, settingsBundle} from '../../../lib/traps';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {onboardingEnabled, sittingMonthOptions} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {authConfig, verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const [bundle, user] = await Promise.all([
    settingsBundle(),
    verifiedUser(),
  ]);
  if (!bundle) throw new Error('Failed to load student settings.');
  const counts = bundle.counts;
  const profile = bundle.profile;
  const resolved = bundle.resolvedIssues;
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
      <p className="rd-set-meta rd-settings-sub">Changes save as you make them.</p>
      <SettingsForm
        initial={prefs}
        initialTargetSitting={profile?.targetSitting ?? null}
        dailyMinutes={profile?.dailyMinutes ?? 60}
        sittingOptions={sittingMonthOptions()}
        pausedCount={pausedCount}
        resolvedReportsCount={resolved ?? 0}
        hasPushSubscription={profile?.hasPushSubscription ?? false}
        vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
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
