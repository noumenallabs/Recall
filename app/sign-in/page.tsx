import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {authConfig} from '../../lib/session';
import {myRole} from '../../lib/traps';
import Access from '../access';
import {AccessShell} from '../shell';
import {MakerMark} from '../../components/brand/MakerMark';
import {buttonClassName} from '../../components/ui/Button';

export const metadata: Metadata = {title: 'Sign in'};

export const dynamic = 'force-dynamic';

export default async function SignIn() {
 const config = authConfig();
 if (!config) redirect('/');
 if (!config.smtp && !config.guest) redirect('/');
 if (await myRole() !== undefined) redirect('/');
 return <AccessShell title={config.smtp ? 'Sign in to Recall' : 'Continue as a guest'}>
  <p className="access-byline">by <MakerMark /></p>
  {config.guest ? (
   <form method="post" action="/start" className="student-section">
    <p>
     {config.smtp
      ? 'Practising in guest mode? Renew your guest session in one tap to keep studying.'
      : 'Your guest session ended. Renew it in one tap to continue practising and save any queued answers.'}
    </p>
    <button type="submit" className={buttonClassName('primary', 'lg')}>
     Renew guest session
    </button>
   </form>
  ) : null}
  {config.smtp ? (
   <>
    <p>Recall is invite-only during the pilot. Enter your invited email to get a sign-in code.</p>
    <Access />
   </>
  ) : null}
 </AccessShell>;
}
