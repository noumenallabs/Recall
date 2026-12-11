import {redirect} from 'next/navigation';
import type {ReactNode} from 'react';
import {AppBar, BottomNav, TopNav} from '../../components/ui';
import {PwaManager} from '../../components/ui/PwaManager';
import {myRole} from '../../lib/traps';

export const dynamic = 'force-dynamic';

export default async function StudentLayout({children}: {children: ReactNode}) {
  let role;
  try {
    role = await myRole();
  } catch {
    redirect('/');
  }
  if (role !== 'student') redirect('/');
  return (
    <>
      <AppBar as="p" title="Recall" right={<TopNav />} className="student-bar" />
      <PwaManager />
      {children}
      <BottomNav />
    </>
  );
}
