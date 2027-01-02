import {Suspense} from 'react';
import {redirect} from 'next/navigation';
import Today from '../components/student/Today';
import {HomeSkeleton} from '../components/student/LoadingSkeletons';
import Landing from '../components/Landing';
import {authConfig, verifiedSession} from '../lib/session';
import {errorCode, homeBundle, myRole, type HomeBundle} from '../lib/traps';
import {onboardingEnabled} from '../lib/onboarding';
import {StudentShell} from '../components/student/StudentShell';
import {buttonClassName} from '../components/ui/Button';
import {buildSupportHref} from '../lib/support';
import {AccessShell} from './shell';

export const dynamic = 'force-dynamic';
type Search = Promise<Record<string, string | string[] | undefined>>;

function StudentHomeContent({bundle, obOn, isAnonymous, canUpgradeEmail}: {
 bundle: HomeBundle | null;
 obOn: boolean;
 isAnonymous: boolean;
 canUpgradeEmail: boolean;
}) {
 const trapSummary = bundle?.trapSummary ?? null;
 const prog = bundle?.progress ?? null;
 const h = bundle?.home ?? null;
 const act = bundle?.activity ?? null;
 const ob = bundle?.onboarding ?? null;
 const queues = bundle?.queues ?? null;
 const resolvedIssues = bundle?.resolvedIssues ?? null;
 const profile = bundle?.profile ?? null;
 if (!prog || !h) {
  throw new Error('Failed to load student home.');
 }
 const firstWeek = obOn && ob ? {items: ob.firstWeek, dismissed: ob.firstWeekDismissedAt !== null} : null;
 const exam = profile?.exam ?? ob?.exam ?? 'neetpg';
 const targetSitting = profile?.targetSitting ?? ob?.targetSitting ?? null;
 const dailyMinutes = profile?.dailyMinutes ?? ob?.dailyMinutes ?? 60;
 const weeklySchedule = profile?.weeklySchedule ?? null;
 const focusSubjects = profile?.focusSubjects ?? ob?.focusSubjects ?? null;
 const setupDismissed = Boolean(ob?.completedAt || ob?.skippedAt);
 return (
  <Today
   trapSummary={trapSummary}
   progress={prog}
   home={h}
   activityDays={act}
   firstWeek={firstWeek}
   queues={queues}
   resolvedIssues={resolvedIssues ?? 0}
   exam={exam}
   targetSitting={targetSitting}
   dailyMinutes={dailyMinutes}
   weeklySchedule={weeklySchedule}
   focusSubjects={focusSubjects}
   setupDismissed={setupDismissed}
   mockActive={bundle?.mockActive ?? false}
   mockState={bundle?.mockState ?? null}
   isAnonymous={isAnonymous}
   canUpgradeEmail={canUpgradeEmail}
  />
 );
}

export default async function Home({searchParams}: {searchParams: Search}) {
 // Keep reviewer and email sign-in client components outside this route's JS graph.
 if (process.env.LOCAL_FIXTURE_PREVIEW === '1') redirect('/review');
 const config = authConfig();
 if (!config) return <AccessShell title="Recall isn’t available here"><p>This deployment has no private configuration, so it shows no content.</p></AccessShell>;
 const session = await verifiedSession();
 if (!session) {
  if (!config.guest) redirect('/sign-in');
  return <Landing failed={(await searchParams).guest === 'failed'} allowSignIn={Boolean(config.smtp)} />;
 }
 const obOn = onboardingEnabled();
 let bundle: HomeBundle | null = null;
 let nonStudent = session.role !== undefined && session.role !== 'student';
 if (!nonStudent) {
  try {
   bundle = await homeBundle(obOn);
  } catch (error) {
   if (errorCode(error) !== '42501') throw error;
   nonStudent = true;
  }
 }
 if (!nonStudent) {
  const isAnonymous = Boolean(config.guest && (session.user as {isAnonymous?: boolean}).isAnonymous === true);
  return (
   <StudentShell showGuide={obOn}>
    <main id="main-content" tabIndex={-1} className="student-main">
     <Suspense fallback={<HomeSkeleton />}>
      <StudentHomeContent
       bundle={bundle}
       obOn={obOn}
       isAnonymous={isAnonymous}
       canUpgradeEmail={isAnonymous && Boolean(config.smtp)}
      />
     </Suspense>
    </main>
   </StudentShell>
  );
 }
 const role = await myRole();
 if (role !== 'reviewer' && role !== 'lead_reviewer') {
  const supportHref = buildSupportHref({subject: 'Recall account access request'});
  return (
   <AccessShell title="Access required">
    <p>Your account isn’t set up for Recall yet. Contact the pilot team.</p>
    <div className="access-actions">
     <a href={supportHref} className={buttonClassName('primary')}>Contact support</a>
     <form action={(await import('./actions')).signOut} className="signout"><button>Sign out</button></form>
    </div>
   </AccessShell>
  );
 }
 // Old reviewer bookmarks used home query parameters. Only forward known queue fields.
 const q = await searchParams;
 const query = new URLSearchParams();
 for (const name of ['tier', 'unit', 'before', 'after']) {
  const value = q[name];
  if (typeof value === 'string') query.set(name, value);
 }
 redirect(query.size ? `/review?${query}` : '/review');
}
