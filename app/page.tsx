import {Suspense} from 'react';
import {redirect} from 'next/navigation';
import Today from '../components/student/Today';
import {HomeSkeleton} from '../components/student/LoadingSkeletons';
import Landing from '../components/Landing';
import {authConfig} from '../lib/session';
import {activity, home, myRole, onboardingState, progress, queueCounts, resolvedIssuesCount, todayTrapSummary} from '../lib/traps';
import {onboardingEnabled} from '../lib/onboarding';
import {BottomNav, StudentAppBar} from '../components/ui';
import {AccessShell} from './shell';

export const dynamic = 'force-dynamic';
type Search = Promise<Record<string, string | string[] | undefined>>;

async function StudentHomeContent({obOn}: {obOn: boolean}) {
 const [trapSummary, prog, h, act, ob, queues, resolvedIssues] = await Promise.all([
  todayTrapSummary(),
  progress(),
  home(),
  activity(7),
  obOn ? onboardingState() : Promise.resolve(null),
  queueCounts(),
  resolvedIssuesCount(),
 ]);
 if (!prog || !h) {
  return (
   <article className="error-view">
    <p className="eyebrow">RECALL</p>
    <h1>Today couldn’t load</h1>
    <p>Refresh to try again.</p>
   </article>
  );
 }
 const firstWeek = obOn && ob ? {items: ob.firstWeek, dismissed: ob.firstWeekDismissedAt !== null} : null;
 return (
  <Today
   trapSummary={trapSummary}
   progress={prog}
   home={h}
   activityDays={act}
   firstWeek={firstWeek}
   queues={queues}
   resolvedIssues={resolvedIssues ?? 0}
  />
 );
}

export default async function Home({searchParams}: {searchParams: Search}) {
 // Keep reviewer and email sign-in client components outside this route's JS graph.
 if (process.env.LOCAL_FIXTURE_PREVIEW === '1') redirect('/review');
 const config = authConfig();
 if (!config) return <AccessShell title="Recall isn’t available here"><p>This deployment has no private configuration, so it shows no content.</p></AccessShell>;
 let role;
 try { role = await myRole(); } catch {
  return <AccessShell title="Recall couldn’t load"><p>Refresh to try again.</p></AccessShell>;
 }
 if (role === undefined) {
  if (!config.guest) redirect('/sign-in');
  return <Landing failed={(await searchParams).guest === 'failed'} allowSignIn={Boolean(config.smtp)} />;
 }
 if (role === 'student') {
  const obOn = onboardingEnabled();
  return (
   <>
    <StudentAppBar showGuide={obOn} />
    <main id="main-content" tabIndex={-1} className="student-main">
     <Suspense fallback={<HomeSkeleton />}>
      <StudentHomeContent obOn={obOn} />
     </Suspense>
    </main>
    <BottomNav />
   </>
  );
 }
 if (role !== 'reviewer' && role !== 'lead_reviewer') {
  return <AccessShell title="Access required"><p>Your account isn’t set up for Recall yet. Contact the pilot team.</p><form action={(await import('./actions')).signOut} className="signout"><button>Sign out</button></form></AccessShell>;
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
