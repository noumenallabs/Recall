import {notFound} from 'next/navigation';
import {AppBar, BottomNav, TopNav} from '../../../../components/ui';
import Today from '../../../../components/student/Today';
import {HuntFlow} from '../../../../components/student/HuntFlow';
import {LogFlow} from '../../../../components/student/LogFlow';
import {ReceiptView} from '../../../../components/student/ReceiptView';
import {SettingsForm} from '../../../../components/student/SettingsForm';
import {StudyFlow} from '../../../../components/student/StudyFlow';
import {TrapsView, parseTab} from '../../../../components/student/TrapsView';
import type {Overview, Receipt, StudyCard} from '../../../../lib/traps';
import {SUBJECTS} from '../../../../lib/traps';

// Visual QA only. Every screen renders fixture data with obviously fake text, and only when LOCAL_KIT=1.
export const dynamic = 'force-dynamic';

const UUID = '00000000-0000-4000-8000-000000000001';

const OVERVIEW: Overview = {
  concepts: [
    {conceptId: 'FIX-a', title: 'Fixture concept A', subject: 'Anatomy', timesLogged: 2, firstLoggedAt: '2026-12-01T00:00:00Z', clearedAt: null, studyable: true, sureCorrect: 0},
    {conceptId: 'FIX-b', title: 'Fixture concept B', subject: 'Physiology', timesLogged: 1, firstLoggedAt: '2026-12-02T00:00:00Z', clearedAt: null, studyable: false, sureCorrect: 0},
    {conceptId: 'FIX-c', title: 'Fixture concept C', subject: 'Pathology', timesLogged: 1, firstLoggedAt: '2026-11-20T00:00:00Z', clearedAt: '2026-12-05T00:00:00Z', studyable: false, sureCorrect: 2},
  ],
  gts: [
    {gtId: UUID, name: 'Fixture GT 3', takenOn: '2026-12-07', traps: 3, rate: 14},
    {gtId: '00000000-0000-4000-8000-000000000002', name: 'Fixture GT 2', takenOn: '2026-11-23', traps: 5, rate: 19},
    {gtId: '00000000-0000-4000-8000-000000000003', name: 'Fixture GT 1', takenOn: '2026-11-09', traps: 4, rate: 22},
  ],
  prefs: {exam: 'neetpg', showMarks: false, reminder: null},
};

const EMPTY_OVERVIEW: Overview = {concepts: [], gts: [], prefs: null};

const CARD: StudyCard = {
  conceptId: 'FIX-a',
  title: 'Fixture concept A',
  subject: 'Anatomy',
  card: {core: 'Fixture core text. Placeholder only, not medical content.', trap: 'Fixture trap text. Placeholder only, not medical content.'},
  mode: 'practice',
  itemId: '00000000-0000-4000-8000-0000000000c1',
  stem: 'Fixture question stem. Which option is the placeholder answer?',
  options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'],
  askConfidence: true,
  queueRemaining: 4,
  reviewBasis: 'ai',
};

const RECEIPT: Receipt = {
  gtId: UUID,
  name: 'Fixture GT 3',
  platform: 'Fixture platform',
  takenOn: '2026-12-07',
  traps: 3,
  notListed: 1,
  disputed: 1,
  bySubject: [{subject: 'Anatomy', count: 2}, {subject: 'Physiology', count: 1}],
  repeats: [{conceptId: 'FIX-a', title: 'Fixture concept A', timesLogged: 2}],
  rate: 14,
  previousRate: 19,
  tomorrow: 2,
};

type Search = Promise<Record<string, string | string[] | undefined>>;

function screen(name: string, query: Record<string, string | string[] | undefined>) {
  const q = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : undefined);
  switch (name) {
    case 'today':
      return q('state') === 'first' ? (
        <Today overview={EMPTY_OVERVIEW} weakest={null} />
      ) : (
        <Today overview={OVERVIEW} weakest="Fixture subject" />
      );
    case 'log':
      return (
        <>
          <h1 className="student-h1">Log a GT</h1>
          <LogFlow subjects={SUBJECTS} preview />
        </>
      );
    case 'study':
      return <StudyFlow initial={CARD} preview />;
    case 'receipt':
      return <ReceiptView receipt={RECEIPT} />;
    case 'traps':
      return <TrapsView overview={OVERVIEW} tab={parseTab(q('tab'))} />;
    case 'hunt':
      return <HuntFlow subjects={SUBJECTS} defaultSubject="Anatomy" preview />;
    case 'settings':
      return (
        <div className="student-stack">
          <h1 className="student-h1">Settings</h1>
          <SettingsForm initial={{exam: 'neetpg', showMarks: false, reminder: null}} preview />
        </div>
      );
    default:
      return null;
  }
}

export default async function PreviewPage({params, searchParams}: {params: Promise<{screen: string}>; searchParams: Search}) {
  if (process.env.LOCAL_KIT !== '1') notFound();
  const {screen: name} = await params;
  const content = screen(name, await searchParams);
  if (!content) notFound();
  // Study and trap-hunt are focus mode in the app, so the preview hides the navigation there too.
  const focus = name === 'study' || name === 'hunt';
  return (
    <>
      <AppBar as="p" title="Recall" right={focus ? null : <TopNav />} />
      <main className="student-main">{content}</main>
      {focus ? null : <BottomNav />}
    </>
  );
}
