import type {Metadata} from 'next';
import Link from 'next/link';
import {requireStudent, overview, resolvedIssuesCount, studyProfile, suspendedItems, SUBJECTS} from '../../../lib/traps';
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
  const [data, profile, user, resolved, paused] = await Promise.all([
    overview(),
    studyProfile(),
    verifiedUser(),
    resolvedIssuesCount(),
    suspendedItems(),
  ]);
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  const canUpgradeEmail = guest && Boolean(authConfig()?.smtp);
  const email = !guest && user?.email ? user.email : null;
  if (!data) redirect('/');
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
        pausedCount={pausedCount}
        hasPushSubscription={profile?.hasPushSubscription ?? false}
        vapidPublicKey={process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null}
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
