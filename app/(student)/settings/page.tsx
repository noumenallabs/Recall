import type {Metadata} from 'next';
import {runAsStudent, settingsBundle, SUBJECTS} from '../../../lib/traps';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {onboardingEnabled} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {authConfig, verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [bundle, user] = await Promise.all([
    runAsStudent(() => settingsBundle()),
    verifiedUser(),
  ]);
  const counts = bundle?.counts ?? null;
  const profile = bundle?.profile ?? null;
  const resolved = bundle?.resolvedIssues ?? null;
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  const canUpgradeEmail = guest && Boolean(authConfig()?.smtp);
  const email = !guest && user?.email ? user.email : null;
  if (!bundle?.profile) throw new Error('Failed to load student settings.');
  const prefs = {
    exam: profile?.exam ?? ('neetpg' as const),
    showMarks: profile?.showMarks ?? false,
    reminder: profile?.reminder ?? null,
    reminderTz: profile?.reminderTz ?? 'Asia/Kolkata',
    reminderEnabled: profile?.reminderEnabled ?? false,
    reminderChannel: profile?.reminderChannel ?? ('email' as const),
    theme: profile?.theme ?? ('system' as const),
    textSize: profile?.textSize ?? ('m' as const),
    dailyNewCap: profile?.dailyNewCap ?? null,
    dailyReviewCap: profile?.dailyReviewCap ?? null,
    desiredRetention: profile?.desiredRetention ?? 90,
    leechThreshold: profile?.leechThreshold ?? 8,
    leechAction: profile?.leechAction ?? ('suspend' as const),
    focusSubjects: profile?.focusSubjects ?? null,
    newReviewMix: profile?.newReviewMix ?? ('due_first' as const),
    reviewSortOrder: profile?.reviewSortOrder ?? ('due_date' as const),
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
        today={new Date().toISOString().slice(0, 10)}
        weeklySchedule={profile?.weeklySchedule ?? null}
        pausedCount={pausedCount}
        resolvedReportsCount={resolved ?? 0}
        hasPushSubscription={profile?.hasPushSubscription ?? false}
        vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
        conceptCount={conceptCount}
        ankiPools={counts?.ankiPools}
        bookmarkTags={counts?.bookmarkTags ?? []}
        untaggedSavedCount={counts?.untaggedSavedCount ?? 0}
        subjects={SUBJECTS}
        bankSubjects={bundle.bankSubjects ?? []}
        showOnboarding={onboardingEnabled()}
        guest={guest}
        canUpgradeEmail={canUpgradeEmail}
        email={email}
        signOutSlot={<SignOutForm action={signOut} guest={guest} canUpgradeEmail={canUpgradeEmail} />}
      />
    </main>
  );
}
