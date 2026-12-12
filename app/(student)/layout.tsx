import {createHash} from 'node:crypto';
import {redirect} from 'next/navigation';
import type {ReactNode} from 'react';
import {AppBar, BottomNav, TopNav} from '../../components/ui';
import {PwaManager} from '../../components/ui/PwaManager';
import {ProfileScope} from '../../components/student/ProfileScope';
import {myRole} from '../../lib/traps';
import {verifiedUser} from '../../lib/session';
import {onboardingEnabled} from '../../lib/onboarding';

export const dynamic = 'force-dynamic';

// An opaque, stable key for this account. The raw user id never reaches the browser.
const profileKey = (userId: string) =>
  createHash('sha256').update('recall-profile:' + userId).digest('hex').slice(0, 24);

export default async function StudentLayout({children}: {children: ReactNode}) {
  let role;
  try {
    role = await myRole();
  } catch {
    redirect('/');
  }
  if (role !== 'student') redirect('/');
  const user = await verifiedUser();
  return (
    <>
      {user ? <ProfileScope profile={profileKey(user.id)} /> : null}
      <AppBar as="p" title="Recall" right={<TopNav showGuide={onboardingEnabled()} />} className="student-bar" />
      <PwaManager />
      {children}
      <BottomNav />
    </>
  );
}
