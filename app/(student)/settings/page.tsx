import type {Metadata} from 'next';
import {requireStudent} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {overview} from '../../../lib/traps';
import {onboardingEnabled} from '../../../lib/onboarding';
import {signOut} from '../../actions';
import {SignOutForm} from '../../../components/student/SignOutForm';
import {verifiedUser} from '../../../lib/session';

export const metadata: Metadata = {title: 'Settings'};

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const [data, user] = await Promise.all([overview(), verifiedUser()]);
  const guest = Boolean((user as {isAnonymous?: boolean} | null)?.isAnonymous);
  if (!data) redirect('/');
  const prefs = data.prefs ?? {exam: 'neetpg' as const, showMarks: false, reminder: null};
  return (
    <main className="student-main">
      <div className="student-stack">
        <h1 className="student-h1">Settings</h1>
        <SettingsForm initial={prefs} showOnboarding={onboardingEnabled()} />

        <section className="student-section" aria-labelledby="about-heading">
          <h2 id="about-heading" className="ui-heading">About</h2>
          <p className="ui-small student-muted">
            Each card and question is labelled with how it was checked. ‘AI-reviewed’ means an AI review checked
            the question, its answer key and every explanation; doctors have not signed it off. ‘Clinician-reviewed’
            means doctors checked and signed it off. If you think a key is wrong, mark ‘Key looks wrong’ when logging and that trap stays out of your
            queue.
          </p>
        </section>

        <section className="student-section" aria-labelledby="access-heading">
          <h2 id="access-heading" className="ui-heading">Access</h2>
          {guest && (
            <p className="ui-small student-muted">
              Your answers are saved to a guest profile on Recall. Your access to that progress is tied to this browser;
              clearing cookies can cut off access. To remove saved study data, use Delete all my data under Your data.
            </p>
          )}
          <SignOutForm action={signOut} guest={guest} />
        </section>
      </div>
    </main>
  );
}
