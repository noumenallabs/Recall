import {requireStudent} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {Button} from '../../../components/ui';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {overview} from '../../../lib/traps';
import {signOut} from '../../actions';
import {verifiedUser} from '../../../lib/session';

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
        <SettingsForm initial={prefs} />

        <section className="student-section" aria-labelledby="about-heading">
          <h2 id="about-heading" className="ui-heading">About</h2>
          <p className="ui-small student-muted">
            Each card and question is labelled with how it was checked. ‘AI-reviewed’ means at least two independent AI
            reviews each answered it on their own and agreed with the answer key; doctors have not signed it off. ‘Clinician-reviewed’
            means doctors checked and signed it off. If you think a key is wrong, mark ‘Key looks wrong’ when logging and that trap stays out of your
            queue.
          </p>
        </section>

        {guest && (
          <p className="ui-small student-muted">
            Your answers are saved to a guest profile on Recall. Your access to that progress is tied to this browser;
            starting over or clearing cookies can cut off access. To remove saved study data, use Delete all my data above.
          </p>
        )}
        <form action={signOut}>
          <Button type="submit" variant="secondary" size="lg" className="student-cta">
            {guest ? 'Start over' : 'Sign out'}
          </Button>
        </form>
      </div>
    </main>
  );
}
