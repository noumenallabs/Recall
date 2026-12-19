import {createHash} from 'node:crypto';
import type {ReactNode} from 'react';
import {BottomNav} from '../ui';
import {StudentAppBar} from '../ui/StudentAppBar';
import {PwaManager} from '../ui/PwaManager';
import {ProfileScope} from './ProfileScope';
import {OfflineQueueFlusher} from './OfflineQueueFlusher';
import {verifiedUser} from '../../lib/session';
import {onboardingEnabled} from '../../lib/onboarding';

// An opaque, stable key for this account. The raw user id never reaches the browser.
export const profileKey = (userId: string) =>
  createHash('sha256').update('recall-profile:' + userId).digest('hex').slice(0, 24);

export async function StudentShell({
  children,
  showGuide = onboardingEnabled(),
}: {
  children: ReactNode;
  showGuide?: boolean;
}) {
  const user = await verifiedUser();
  return (
    <>
      {user ? <ProfileScope profile={profileKey(user.id)} /> : null}
      <StudentAppBar showGuide={showGuide} />
      <PwaManager />
      <OfflineQueueFlusher />
      {children}
      <BottomNav />
    </>
  );
}
