import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {authConfig} from '../../lib/session';
import {myRole} from '../../lib/traps';
import Access from '../access';
import {AccessShell} from '../shell';

export const metadata: Metadata = {title: 'Sign in'};

export const dynamic = 'force-dynamic';

export default async function SignIn() {
 const config = authConfig();
 if (!config?.smtp) redirect('/');
 if (await myRole() !== undefined) redirect('/');
 return <AccessShell title="Sign in to Recall">
  <p>Recall is invite-only during the pilot. Enter your invited email to get a sign-in code.</p>
  <Access />
 </AccessShell>;
}
