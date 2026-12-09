import {requireStudent} from '../../../lib/traps';
import {redirect} from 'next/navigation';
import {Button} from '../../../components/ui';
import {SettingsForm} from '../../../components/student/SettingsForm';
import {overview} from '../../../lib/traps';
import {signOut} from '../../actions';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  await requireStudent();
  const data = await overview();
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
            Each card and question is labelled with how it was checked. ‘AI-reviewed’ means at least two different AI
            models checked it and each agreed with the answer key; doctors have not signed it off. ‘Clinician-reviewed’
            means doctors checked and signed it off. If you think a key is wrong, mark ‘Key looks wrong’ when logging and that trap stays out of your
            queue.
          </p>
        </section>

        <form action={signOut}>
          <Button type="submit" variant="secondary" size="lg" className="student-cta">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}
