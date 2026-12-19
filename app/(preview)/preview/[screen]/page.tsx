import {notFound} from 'next/navigation';
import {AppBar, BottomNav, TopNav} from '../../../../components/ui';
import Today from '../../../../components/student/Today';
import {HuntFlow} from '../../../../components/student/HuntFlow';
import {LogFlow} from '../../../../components/student/LogFlow';
import {ReceiptView} from '../../../../components/student/ReceiptView';
import {SettingsForm} from '../../../../components/student/SettingsForm';
import {StudyFlow} from '../../../../components/student/StudyFlow';
import {TrapsView, parseTab} from '../../../../components/student/TrapsView';
import {BankHub} from '../../../../components/student/BankHub';
import {parseBankTab} from '../../../../lib/bank-tabs';
import {QuizFlow} from '../../../../components/student/QuizFlow';
import {ServerMockFlow} from '../../../../components/student/ServerMockFlow';
import Landing from '../../../../components/Landing';
import {ProgressView} from '../../../../components/student/ProgressView';
import OnboardingFlow from '../../../../components/student/OnboardingFlow';
import {GuideView} from '../../../../components/student/GuideView';
import {examMeta, sittingMonthOptions} from '../../../../lib/onboarding';
import type {Home, Overview, Progress, QuizItem, Receipt, ServerMockSession, StudyCard, TodayTrapSummary} from '../../../../lib/traps';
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

const TRAP_SUMMARY: TodayTrapSummary = {
  studyableTraps: 1,
  latestGt: {gtId: UUID, name: 'Fixture GT 3', traps: 3},
};

const EMPTY_TRAP_SUMMARY: TodayTrapSummary = {studyableTraps: 0, latestGt: null};

const PROGRESS: Progress = {
  streak: 4, answered: 86, answeredToday: 7, dailyDoneToday: 7, dueToday: 5, dailySize: 20,
  subjects: [
    {subject: 'Anatomy', answered: 30, correct: 21},
    {subject: 'Physiology', answered: 28, correct: 13},
    {subject: 'Pathology', answered: 28, correct: 19},
  ],
  retention: {answered: 24, correct: 17},
  baseline: {startedAt: '2026-11-20T00:00:00Z', finishedAt: '2026-11-20T00:00:00Z', total: 20, answered: 20, correct: 9,
    bySubject: [{subject: 'Anatomy', answered: 7, correct: 3}]},
  recheck: null, comparison: null,
  recheckOpensOn: '2026-12-20', recheckOpensAt: '2026-12-20T10:12:00+05:30', recheckOpen: false,
};
const FIRST_PROGRESS: Progress = {...PROGRESS, streak: 0, answered: 0, answeredToday: 0, dailyDoneToday: 0, dueToday: 0,
  subjects: [], retention: {answered: 0, correct: 0}, baseline: null, recheckOpensOn: null, recheckOpensAt: null, recheckOpen: false};

const REGISTER_SIZES: [string, number][] = [['Anatomy', 223], ['Medicine', 1171], ['Pathology', 593], ['Pharmacology', 568], ['Physiology', 394], ['Radiology', 11]];
const HOME: Home = {
  today: '2026-12-10',
  dueNow: 5,
  forecast: [3, 5, 4, 11, 6, 8, 9].map((count, i) => ({day: `2026-12-${String(11 + i).padStart(2, '0')}`, count})),
  register: REGISTER_SIZES.map(([subject, total], i) => {
    const seen = Math.round(total * (0.2 + 0.1 * i));
    const slipping = [4, 6, 2, 9, 1, 3][i];
    const solid = Math.round(seen * 0.45);
    return {subject, total, unseen: total - seen, slipping, solid, holding: Math.max(0, seen - solid - slipping)};
  }),
  paper: [[1, 1, 0], [2, 0, 0], [3, 3, 0], [1, 2, 1], [0, 0, 0], [2, 2, 0], [3, 1, 1]].map(([chosen, key, sure]) => ({
    correct: chosen === key, sure: Boolean(sure) || chosen === key, missReason: chosen === key ? null : 'mixed_up', chosen, key, options: 4,
  })),
  blindSpots: {count: 14, subjects: [{subject: 'Pharmacology', count: 6}, {subject: 'Radiology', count: 3}]},
  missReasons: {mixed_up: 9, didnt_know: 6, misread: 2},
};
const FIRST_HOME: Home = {...HOME, dueNow: 0, forecast: HOME.forecast.map((f) => ({...f, count: 0})),
  register: HOME.register.map((r) => ({...r, unseen: r.total, slipping: 0, solid: 0, holding: 0})), paper: [], blindSpots: {count: 0, subjects: []}, missReasons: {}};

const QUIZ: QuizItem[] = [1, 2, 3].map((n) => ({
  itemId: `00000000-0000-4000-8000-00000000000${n}`,
  versionId: `11111111-0000-4000-8000-00000000000${n}`,
  selectionKind: 'single', reviewedAt: null,
  conceptId: `FIX-${n}`,
  title: `Fixture concept ${n}`,
  subject: 'Fixture subject',
  stem: `Fixture question ${n}: which option is the placeholder answer?`,
  options: ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'],
  reviewBasis: 'ai',
}));

const CARD: StudyCard = {
  conceptId: 'FIX-a',
  title: 'Fixture concept A',
  subject: 'Anatomy',
  card: {core: 'Fixture core text. Placeholder only, not medical content.', trap: 'Fixture trap text. Placeholder only, not medical content.'},
  mode: 'practice',
  itemId: '00000000-0000-4000-8000-0000000000c1',
  versionId: '11111111-0000-4000-8000-0000000000c1',
  selectionKind: 'single', reviewedAt: null,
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
  readyNow: 2,
  later: 0,
  waiting: 1,
  cleared: 0,
  disputedOnly: 0,
};

type Search = Promise<Record<string, string | string[] | undefined>>;

function screen(name: string, query: Record<string, string | string[] | undefined>) {
  const q = (key: string) => (typeof query[key] === 'string' ? (query[key] as string) : undefined);
  switch (name) {
    case 'today':
      return q('state') === 'first' ? (
        <Today trapSummary={EMPTY_TRAP_SUMMARY} progress={FIRST_PROGRESS} home={FIRST_HOME} />
      ) : (
        <Today
          trapSummary={TRAP_SUMMARY}
          progress={PROGRESS}
          home={HOME}
          queues={{slipping: 5, recentMistakes: 8, confidentMisses: 14}}
        />
      );
    case 'practice':
      return <QuizFlow mode="daily" items={QUIZ} answeredBefore={7} preview />;
    case 'diagnostic':
      return <QuizFlow mode="diagnostic" items={QUIZ} preview />;
    case 'progress': {
      const previewExam = q('exam') === 'inicet' ? 'inicet' : 'neetpg';
      const previewShowMarks = q('showMarks') !== '0' && q('showMarks') !== 'false';
      const previewTargetSitting = q('targetSitting') ?? null;
      return (
        <ProgressView
          progress={q('state') === 'first' ? FIRST_PROGRESS : PROGRESS}
          home={q('state') === 'first' ? FIRST_HOME : HOME}
          exam={previewExam}
          showMarks={previewShowMarks}
          targetSitting={previewTargetSitting}
          concepts={q('state') === 'first' ? [] : OVERVIEW.concepts}
        />
      );
    }
    case 'log':
      return <LogFlow subjects={SUBJECTS} preview />;
    case 'study':
      return <StudyFlow initial={CARD} preview />;
    case 'receipt':
      return <ReceiptView receipt={RECEIPT} />;
    case 'traps':
      return <TrapsView overview={OVERVIEW} tab={parseTab(q('tab'))} />;
    case 'bank': {
      const emptySaved = q('state') === 'empty';
      const bankSubjects = [
        {subject: 'Medicine', total: 120, answered: 45, correct: 32, wrong: 6, concepts: 40},
        {subject: 'Pathology', total: 85, answered: 30, correct: 22, wrong: 4, concepts: 28},
        {subject: 'Pharmacology', total: 64, answered: 12, correct: 9, wrong: 0, concepts: 22},
        {subject: 'Anatomy', total: 50, answered: 0, correct: 0, wrong: 0, concepts: 18},
      ];
      const bankContrasts = [
        {
          cardId: '00000000-0000-4000-8000-0000000000c1',
          versionId: '11111111-0000-4000-8000-0000000000c1',
          conceptA: 'FIX-a',
          conceptB: 'FIX-b',
          titleA: 'Fixture condition A',
          titleB: 'Fixture condition B',
          subject: 'Medicine',
          rows: [{feature: 'Key finding', a: 'Finding A', b: 'Finding B'}],
          tell: 'Placeholder distinguishing feature separating condition A from condition B.',
          sources: [],
          reviewBasis: 'clinician' as const,
        },
        {
          cardId: '00000000-0000-4000-8000-0000000000c2',
          versionId: '11111111-0000-4000-8000-0000000000c2',
          conceptA: 'FIX-c',
          conceptB: 'FIX-d',
          titleA: 'Fixture syndrome C',
          titleB: 'Fixture syndrome D',
          subject: 'Pathology',
          rows: [{feature: 'Biopsy', a: 'Pattern C', b: 'Pattern D'}],
          tell: 'Placeholder biopsy hallmark that separates syndrome C from syndrome D.',
          sources: [],
          reviewBasis: 'clinician' as const,
        },
      ];
      return (
        <div className="rd-bank-page">
          <div className="rd-bank-head">
            <h1 className="rd-h1">Questions</h1>
          </div>
          <BankHub
            subjects={bankSubjects}
            total={319}
            poolCounts={{unseen: 232, wrong: 10, guessed_right: 4, confident_miss: 2, due_week: 8, saved: emptySaved ? 0 : 3, all: 319}}
            savedSize={20}
            contrasts={bankContrasts}
            initialTab={parseBankTab(q('tab'))}
            savedSeed="00000000000000000000000000000001"
            preview
          />
        </div>
      );
    }
    case 'hunt':
      return <HuntFlow subjects={SUBJECTS} defaultSubject="Anatomy" preview />;
    case 'mock': {
      const now = Date.now();
      const total = 180;
      const perSec = 36;
      const subjects = ['Anatomy', 'Physiology', 'Pathology', 'Pharmacology', 'Medicine'];
      const previewSession: ServerMockSession = {
        sessionId: UUID,
        profileId: 'neet-pg',
        startedAt: new Date(now - 29 * 60 * 1000).toISOString(),
        deadlineAt: new Date(now + (2 * 3600 + 41 * 60 + 18) * 1000).toISOString(),
        serverNow: new Date(now).toISOString(),
        totalItems: total,
        activeSection: 0,
        sections: Array.from({length: 5}, (_, s) => ({
          index: s,
          label: `Section ${s + 1}`,
          startIndex: s * perSec,
          endIndex: (s + 1) * perSec,
        })),
        items: Array.from({length: total}, (_, i) => ({
          itemIndex: i,
          itemId: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
          versionId: `11111111-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
          subject: i === 13 ? 'Anatomy' : subjects[i % subjects.length],
          selectionKind: 'single',
          stem:
            i === 13
              ? 'A 34-year-old woman presents with numbness and tingling over the palmar aspect of her thumb, index, and middle fingers, which worsens at night. On examination, there is wasting of the thenar eminence, but sensation over the central palm is spared. Which anatomical structure is most likely compressed?'
              : `Fixture question ${i + 1}: which option is the placeholder answer?`,
          options:
            i === 13
              ? [
                  "Ulnar nerve within Guyon's canal",
                  'Median nerve beneath the flexor retinaculum',
                  'Superficial branch of the radial nerve',
                  'Palmar cutaneous branch of the median nerve',
                ]
              : ['Fixture option one', 'Fixture option two', 'Fixture option three', 'Fixture option four'],
          selectedIndices: i < 13 && i !== 4 && i !== 11 ? [1] : [],
          confidence: i < 13 && i !== 4 && i !== 11 ? 'sure' : null,
          marked: i === 4 || i === 6 || i === 10 || i === 11,
          visited: i <= 13,
        })),
      };
      return (
        <ServerMockFlow
          defaultProfile="neet-pg"
          initialSession={q('state') === 'lobby' ? null : previewSession}
          preview
        />
      );
    }
    case 'onboarding': {
      const noopSetup = async () => {};
      return (
        <OnboardingFlow
          initialExam="neetpg"
          initialTargetSitting="2027-05-01"
          sittingOptions={sittingMonthOptions()}
          examMarks={{neetpg: examMeta('neetpg').marksLine, inicet: examMeta('inicet').marksLine}}
          preview
          setupAction={noopSetup}
        />
      );
    }
    case 'guide':
      return <GuideView exam="neetpg" targetSitting="2027-05-01" from={q('from') ?? null} />;
    case 'settings':
      return (
        <div className="student-stack">
          <h1 className="student-h1">Settings</h1>
          <SettingsForm
            initial={{exam: 'neetpg', showMarks: false, reminder: null}}
            subjects={SUBJECTS}
            concepts={OVERVIEW.concepts}
            showOnboarding
            preview
          />
        </div>
      );
    default:
      return null;
  }
}

export default async function PreviewPage({params, searchParams}: {params: Promise<{screen: string}>; searchParams: Search}) {
  if (process.env.LOCAL_KIT !== '1') notFound();
  const {screen: name} = await params;
  if (name === 'landing') return <Landing failed={false} />;
  const content = screen(name, await searchParams);
  if (!content) notFound();
  // Study, trap-hunt, mock, and onboarding are focus mode in the app, so the preview hides the navigation there too.
  const focus = ['study', 'hunt', 'practice', 'diagnostic', 'onboarding', 'mock'].includes(name);
  return (
    <>
      {name === 'mock' ? null : <AppBar as="p" title="Recall" className="student-bar" right={focus ? null : <TopNav />} />}
      <main className="student-main">{content}</main>
      {focus ? null : <BottomNav />}
    </>
  );
}
