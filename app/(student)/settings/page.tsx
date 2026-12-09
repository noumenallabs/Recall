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
            Cards and questions are shown only after two AI models independently agree with the answer key. Doctors do not
            review them. To report a problem, use ‘Key looks wrong’ when logging.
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
