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
  const data = bundle?.overview ?? null;
  const profile = bundle?.profile ?? null;
  const resolved = bundle?.resolvedIssues ?? null;
  const paused = bundle?.suspended ?? null;
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  const canUpgradeEmail = guest && Boolean(authConfig()?.smtp);
  const email = !guest && user?.email ? user.email : null;
  if (!data) throw new Error('Failed to load student settings.');
  const prefs = {
    exam: profile?.exam ?? data.prefs?.exam ?? ('neetpg' as const),
    showMarks: profile?.showMarks ?? data.prefs?.showMarks ?? false,
    reminder: profile?.reminder ?? data.prefs?.reminder ?? null,
    reminderTz: profile?.reminderTz ?? 'Asia/Kolkata',
    reminderEnabled: profile?.reminderEnabled ?? false,
    reminderChannel: profile?.reminderChannel ?? ('email' as const),
    dailyNewCap: profile?.dailyNewCap ?? null,
    dailyReviewCap: profile?.dailyReviewCap ?? null,
    desiredRetention: profile?.desiredRetention ?? 90,
    leechThreshold: profile?.leechThreshold ?? 8,
    leechAction: profile?.leechAction ?? ('suspend' as const),
  };
  const pausedCount = paused?.length ?? 0;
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
