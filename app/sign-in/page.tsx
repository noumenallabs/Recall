import type {Metadata} from 'next';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {authConfig, verifiedUser} from '../../lib/session';
import Access from '../access';
import {AccessShell} from '../shell';
import {MakerMark} from '../../components/brand/MakerMark';
import {GuestUpgradeForm} from '../../components/student/GuestUpgradeForm';

export const metadata: Metadata = {title: 'Sign in'};

export const dynamic = 'force-dynamic';

export default async function SignIn() {
 const config = authConfig();
 if (!config?.smtp) redirect('/');
 const user = await verifiedUser();
 const isGuest = Boolean(config.guest && (user as {isAnonymous?: boolean} | null)?.isAnonymous);
 if (user && !isGuest) redirect('/');

 if (isGuest) {
  return <AccessShell title="Save your progress">
   <p className="access-byline">by <MakerMark /></p>
   <p>Link an email address to keep your answers, logged mistakes, and study schedule across devices.</p>
   <GuestUpgradeForm redirectTo="/" />
   <details className="access-alt" style={{marginTop: 24}}>
    <summary className="ui-small" style={{cursor: 'pointer'}}>Sign in to a different invited account</summary>
    <div style={{marginTop: 12}}>
     <p className="ui-small student-muted">Signing in to another account leaves this guest session behind without linking it.</p>
     <Access />
    </div>
   </details>
   <p className="ui-small" style={{marginTop: 16}}><Link href="/">Back to Recall</Link></p>
  </AccessShell>;
 }

 return <AccessShell title="Sign in to Recall">
  <p className="access-byline">by <MakerMark /></p>
  <p>{config.guest
   ? 'Enter your linked or invited email to get a sign-in code.'
   : 'Recall is invite-only during the pilot. Enter your invited email to get a sign-in code.'}</p>
  <Access />
 </AccessShell>;
}
