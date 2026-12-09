import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {
  AppBar,
  BottomNav,
  Button,
  Card,
  DateField,
  EmptyState,
  LinkButton,
  NumberField,
  OptionButton,
  Progress,
  ReviewBadge,
  SelectField,
  Stat,
  Tag,
  TextField,
  ToastProvider,
  TopNav,
} from '../../components/ui';
import {KitInteractive} from '../../components/ui/KitInteractive';

export const metadata: Metadata = {
  title: 'UI kit · Recall',
  robots: {index: false, follow: false},
};

type Theme = 'light' | 'dark';

function KitSection({theme}: {theme: Theme}) {
  const id = `kit-${theme}`;
  return (
    <section className="kit-theme" data-theme={theme} aria-labelledby={id}>
      <div className="kit-column kit-stack">
        <h2 id={id} className="ui-title">{theme === 'light' ? 'Light theme' : 'Dark theme'}</h2>

        <div className="kit-section">
          <h3 className="ui-heading">Buttons</h3>
          <div className="kit-row">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger-ghost">Delete</Button>
          </div>
          <div className="kit-stack" style={{marginTop: 12}}>
            <Button size="lg">Full width, 52 px</Button>
            <Button size="lg" loading>Saving</Button>
            <Button size="lg" disabled>Disabled</Button>
            <LinkButton href="/log" size="lg">Log a GT miss</LinkButton>
          </div>
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">App bar and navigation</h3>
          <AppBar as="p" title="Traps found" backHref="/" right={<Tag>Day 4</Tag>} />
          <AppBar as="p" title="A longer screen title that wraps onto a second line" backHref="/traps" backLabel="Traps" />
          <div className="kit-row" style={{marginTop: 12}}>
            <TopNav inline activePath="/log" label={`Primary, top bar demo, ${theme}`} />
          </div>
          <p className="kit-note" style={{marginTop: 12}}>Bottom navigation, shown inline. Log GT is active.</p>
          <BottomNav inline activePath="/log" label={`Primary, bottom bar demo, ${theme}`} />
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">Cards and stats</h3>
          <Card>
            <div className="kit-stack">
              <Stat label="Questions this week" value="142" delta="was 119" />
              <Stat label="Traps open" value="7" tone="trap" delta="3 due today" />
            </div>
          </Card>
          <div className="kit-stack" style={{marginTop: 12}}>
            <Card as="section" padding="sm"><p className="ui-small">Small padding (12 px).</p></Card>
            <Card as="article" padding="lg"><p className="ui-small">Large padding (24 px).</p></Card>
            <Card padding="none"><p className="ui-small" style={{padding: 16}}>No padding on the card itself.</p></Card>
          </div>
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">Fields</h3>
          <div className="kit-stack">
            <TextField label="Invited email" type="email" autoComplete="email" hint="We send a one-time code." />
            <TextField label="Email code" inputMode="numeric" autoComplete="one-time-code" error="Enter the 6-digit code." defaultValue="12" />
            <SelectField label="Exam tier" hint="Used to order your queue.">
              <option>Tier 1</option>
              <option>Tier 2</option>
              <option>Tier 3</option>
            </SelectField>
            <DateField label="Date of attempt" defaultValue="2026-12-08" />
            <NumberField label="Questions answered" defaultValue={42} />
          </div>
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">Chips, tags and review badge</h3>
          <div className="kit-row">
            <Tag>Gastro</Tag>
            <Tag>Week 3</Tag>
            <ReviewBadge />
          </div>
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">MCQ options</h3>
          <div className="kit-stack">
            <OptionButton letter="A" state="idle">Idle option</OptionButton>
            <OptionButton letter="B" state="selected">Selected, awaiting confirmation</OptionButton>
            <OptionButton letter="C" state="correct">Correct: the first-line agent in this presentation is metformin</OptionButton>
            <OptionButton letter="D" state="wrong">Wrong: a long answer that must wrap cleanly across several lines without breaking the letter badge alignment</OptionButton>
            <OptionButton letter="E" state="dimmed">Dimmed, not chosen</OptionButton>
          </div>
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">Confidence, chips and sheet</h3>
          <KitInteractive />
        </div>

        <div className="kit-section">
          <h3 className="ui-heading">Progress and empty state</h3>
          <div className="kit-stack">
            <Progress label="Today's questions" value={0} />
            <Progress label="Today's questions done" value={40} />
            <Progress label="Week complete" value={100} />
            <EmptyState
              title="No traps yet"
              body="Answers you get wrong will collect here."
              action={<LinkButton href="/" variant="secondary">Back to today</LinkButton>}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

export default function KitPage() {
  if (process.env.LOCAL_KIT !== '1') notFound();
  return (
    <ToastProvider>
      <main>
        <h1 className="ui-display" style={{marginBottom: 24}}>UI kit</h1>
        <p className="kit-note" style={{marginBottom: 24}}>Local visual QA only. This page exists only when LOCAL_KIT=1.</p>
        <KitSection theme="light" />
        <KitSection theme="dark" />
      </main>
    </ToastProvider>
  );
}
