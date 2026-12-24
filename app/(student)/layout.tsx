import {redirect} from 'next/navigation';
import type {ReactNode} from 'react';
import {LiveRegionProvider} from '../../components/ui';
import {StudentShell} from '../../components/student/StudentShell';
import {myRole} from '../../lib/traps';
import {onboardingEnabled} from '../../lib/onboarding';

export const dynamic = 'force-dynamic';

export default async function StudentLayout({children}: {children: ReactNode}) {
  const role = await myRole();
  if (role !== 'student') redirect('/');
  return (
    <LiveRegionProvider>
      <StudentShell showGuide={onboardingEnabled()}>
        <div id="main-content" tabIndex={-1}>
          {children}
        </div>
      </StudentShell>
    </LiveRegionProvider>
  );
}
