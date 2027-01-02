'use client';

import Link from 'next/link';
import {useState} from 'react';

const KIT_RADIO_OPTIONS = ['NEET PG', 'INI-CET'] as const;

function LiveRegionSpecimen() {
  const {announcePolite} = useAnnouncer();
  return (
    <Button variant="secondary" onClick={() => announcePolite('Saved.')}>
      Announce “Saved.” (LiveRegion)
    </Button>
  );
}
import {ChevronRight} from 'lucide-react';
import {
  AppBar,
  BookmarkButton,
  BottomNav,
  Button,
  Card,
  DateField,
  DetailShell,
  EmptyState,
  FileUploadButton,
  LinkButton,
  NumberField,
  OptionButton,
  Palette,
  PendingLink,
  Progress,
  PwaManager,
  RadioGroup,
  ReviewBadge,
  SegmentedTabs,
  SelectField,
  ShareBar,
  Skeleton,
  SkeletonContainer,
  Stat,
  StudentAppBar,
  SubjectMark,
  Tabs,
  Tag,
  TextField,
  Timeline,
  ToastProvider,
  TopNav,
  useAnnouncer,
} from '../../components/ui';
import type {PaletteItem, TimelineStep} from '../../components/ui';
import {KitInteractive} from '../../components/ui/KitInteractive';
import {AccuracyTrend} from '../../components/student/charts/AccuracyTrend';
import {AnswerStrip} from '../../components/student/charts/AnswerStrip';
import {BaselineRing} from '../../components/student/charts/BaselineRing';
import {ChartTip} from '../../components/student/charts/ChartTip';
import {ConceptExplorer} from '../../components/student/charts/ConceptExplorer';
import {CoverageBar, CoverageLegend} from '../../components/student/charts/CoverageBar';
import {MockScoreTrend} from '../../components/student/charts/MockScoreTrend';
import {SubjectTreemap} from '../../components/student/charts/SubjectTreemap';
import {TrendChartFrame} from '../../components/student/charts/TrendChartFrame';
import {TwoWeeks} from '../../components/student/charts/TwoWeeks';
import {ActivityCalendar} from '../../components/student/ActivityCalendar';
import {AnkiExportPanel} from '../../components/student/AnkiExportPanel';
import {capAnkiExportCount} from '../../lib/anki-export';
import {BookmarkTagBar} from '../../components/student/BookmarkTagBar';
import {CalibrationCoach} from '../../components/student/CalibrationCoach';
import {CountdownPlanner} from '../../components/student/CountdownPlanner';
import {ExamTools} from '../../components/student/ExamTools';
import {FocusHeader} from '../../components/student/FocusHeader';
import {HighlightableStem} from '../../components/student/HighlightableStem';
import {ManageTagsSheet} from '../../components/student/ManageTagsSheet';
import {OfflinePackControl} from '../../components/student/OfflinePackControl';
import {PreviewActionsProvider} from '../../components/student/PreviewActionsProvider';
import {QuestionNoteEditor} from '../../components/student/QuestionNoteEditor';
import {QuestionNotePreview} from '../../components/student/QuestionNotePreview';
import {ReadingControlsButton} from '../../components/student/ReadingControlsButton';
import {SetBuilder} from '../../components/student/SetBuilder';
import type {BookmarkTag} from '../../lib/bookmark-tags';
import {PREVIEW_ROUTES} from '../../lib/preview-routes';
import type {TextRange} from '../../lib/question-tools';
import type {
  ActivityDay,
  AnkiBookmarkTagOption,
  AnkiExportPool,
  AnkiPoolCounts,
  BankConcept,
  BankSourceCounts,
  BankSubject,
  ConceptRow,
  RecentMockRow,
  RegisterRow,
  SubjectScore,
} from '../../lib/traps';

type Theme = 'light' | 'dark';
type TextSize = 's' | 'm' | 'l';
type Contrast = 'standard' | 'more';
type Category = 'tokens' | 'primitives' | 'charts' | 'composites' | 'preview';

const TEXT_SIZES: ReadonlyArray<{id: TextSize; label: string}> = [
  {id: 's', label: 'S'},
  {id: 'm', label: 'M'},
  {id: 'l', label: 'L'},
];

const CATEGORIES: ReadonlyArray<{id: Category; label: string}> = [
  {id: 'tokens', label: 'Tokens'},
  {id: 'primitives', label: 'Primitives'},
  {id: 'charts', label: 'Charts'},
  {id: 'composites', label: 'Composites'},
  {id: 'preview', label: 'Preview'},
];

const KIT_STEM_TEXT =
  'A 64-year-old man presents to the emergency department with crushing substernal chest pain radiating to the left jaw for 45 minutes, accompanied by diaphoresis and nausea.';

const KIT_INITIAL_HIGHLIGHTS: TextRange[] = [{start: 60, end: 116}];

const KIT_INITIAL_NOTE =
  'Inferior wall STEMI (II, III, aVF) — check right-sided leads for RV involvement before nitrates.';

const KIT_INITIAL_TAGS: BookmarkTag[] = [
  {key: 'high_yield', label: 'High-yield', isPreset: true, count: 14},
  {key: 'revisit', label: 'Revisit', isPreset: true, count: 9},
  {key: 'silly_mistake', label: 'Silly mistake', isPreset: true, count: 5},
  {key: 'custom-cardio', label: 'Cardio', isPreset: false, count: 6},
];

const KIT_CALIBRATION_SUBJECTS: SubjectScore[] = [
  {subject: 'Medicine', answered: 64, correct: 48},
  {subject: 'Pharmacology', answered: 42, correct: 28},
  {subject: 'Pathology', answered: 38, correct: 29},
  {subject: 'Anatomy', answered: 26, correct: 21},
];

const KIT_CALIBRATION_BLIND_SPOTS = {
  count: 19,
  subjects: [
    {subject: 'Medicine', count: 8},
    {subject: 'Pharmacology', count: 7},
    {subject: 'Pathology', count: 3},
    {subject: 'Anatomy', count: 1},
  ],
};

const KIT_CALIBRATION_CONCEPTS: ConceptRow[] = [
  {conceptId: 'MED-101', title: 'Right ventricular MI management', subject: 'Medicine', timesLogged: 2, firstLoggedAt: '2026-12-01T08:00:00Z', sureCorrect: 0, clearedAt: null, studyable: true},
  {conceptId: 'PHARM-204', title: 'Beta-blocker contraindications', subject: 'Pharmacology', timesLogged: 3, firstLoggedAt: '2026-12-03T08:00:00Z', sureCorrect: 1, clearedAt: null, studyable: true},
  {conceptId: 'PATH-118', title: 'Nephritic vs nephrotic sediment', subject: 'Pathology', timesLogged: 1, firstLoggedAt: '2026-12-05T08:00:00Z', sureCorrect: 0, clearedAt: null, studyable: true},
];

const KIT_SET_BUILDER_SUBJECTS: BankSubject[] = [
  {subject: 'Medicine', total: 1171, answered: 351, correct: 258, wrong: 93, concepts: 184},
  {subject: 'Pathology', total: 593, answered: 183, correct: 139, wrong: 44, concepts: 96},
  {subject: 'Pharmacology', total: 568, answered: 178, correct: 121, wrong: 57, concepts: 88},
  {subject: 'Anatomy', total: 223, answered: 73, correct: 59, wrong: 14, concepts: 42},
];

const KIT_SET_BUILDER_COUNTS: BankSourceCounts = {
  unseen: 1770,
  wrong: 112,
  guessed_right: 64,
  confident_miss: 19,
  due_week: 42,
  saved: 28,
  noted: 15,
  all: 2555,
};

const KIT_ANKI_POOLS: AnkiPoolCounts = {
  traps: 19,
  confident_miss: 14,
  wrong: 112,
  saved: 28,
  noted: 15,
  totalUnique: 146,
};

const KIT_ANKI_BOOKMARK_TAGS: AnkiBookmarkTagOption[] = [
  {key: 'high_yield', label: 'High-yield', count: 14},
  {key: 'custom-cardio', label: 'Cardio', count: 6},
];

const KIT_ANKI_SUBJECTS = ['Medicine', 'Pathology', 'Pharmacology', 'Anatomy'] as const;

const COLOUR_TOKENS: ReadonlyArray<{token: string; role: string}> = [
  {token: '--bg', role: 'Page canvas'},
  {token: '--surface', role: 'Cards & sheets'},
  {token: '--surface-2', role: 'Subtle bands'},
  {token: '--ink', role: 'Primary text'},
  {token: '--ink-2', role: 'Secondary text'},
  {token: '--ink-3', role: 'Muted text'},
  {token: '--line', role: 'Card borders'},
  {token: '--line-strong', role: 'Decorative dividers'},
  {token: '--control-border', role: 'Control borders'},
  {token: '--rule', role: 'Row dividers'},
  {token: '--accent', role: 'Primary action'},
  {token: '--accent-ink', role: 'Text on accent'},
  {token: '--accent-soft', role: 'Selected fill'},
  {token: '--focus', role: 'Focus ring'},
  {token: '--trap', role: 'Marks lost / pen'},
  {token: '--pen-ink', role: 'Text on pen fill'},
  {token: '--trap-soft', role: 'Trap pill fill'},
  {token: '--ok', role: 'Right answer'},
  {token: '--ok-soft', role: 'Right fill'},
  {token: '--stem-highlight', role: 'Stem highlight'},
  {token: '--ink-blue-soft', role: 'Soft blue pen'},
  {token: '--chart-hold', role: 'Due review bars'},
  {token: '--chart-unseen', role: 'Unseen chart cells'},
  {token: '--scrim', role: 'Sheet & dialog scrim'},
];

const ELEVATION_TOKENS: ReadonlyArray<{token: string; mod: string; role: string}> = [
  {token: '--shadow-1', mod: 'kit-elevation-card--shadow-1', role: 'Lifted cards'},
  {token: '--shadow-sheet', mod: 'kit-elevation-card--shadow-sheet', role: 'Bottom sheets'},
  {token: '--shadow-pop', mod: 'kit-elevation-card--shadow-pop', role: 'Popovers & tour card'},
];

const MOTION_TOKENS: ReadonlyArray<{token: string; ms: string; mod: string; role: string}> = [
  {token: '--dur-fast', ms: '80ms', mod: 'kit-motion-track--fast', role: 'Tactile press feedback'},
  {token: '--dur-base', ms: '150ms', mod: 'kit-motion-track--base', role: 'Sheets, toggles, fills'},
  {token: '--dur-slow', ms: '200ms', mod: 'kit-motion-track--slow', role: 'Tour spotlight move'},
];

const SPACE_TOKENS: ReadonlyArray<{token: string; px: string}> = [
  {token: '--space-1', px: '4px'},
  {token: '--space-2', px: '8px'},
  {token: '--space-3', px: '12px'},
  {token: '--space-4', px: '16px'},
  {token: '--space-5', px: '20px'},
  {token: '--space-6', px: '24px'},
  {token: '--space-7', px: '32px'},
  {token: '--space-8', px: '48px'},
];

/** All 19 subjects in canonical syllabus order (DESIGN.md). */
const ALL_SUBJECTS: ReadonlyArray<string> = [
  'Anatomy',
  'Physiology',
  'Biochemistry',
  'Pathology',
  'Pharmacology',
  'Microbiology',
  'Forensic Medicine',
  'Community Medicine',
  'ENT',
  'Ophthalmology',
  'Medicine',
  'Surgery',
  'Obstetrics & Gynaecology',
  'Paediatrics',
  'Orthopaedics',
  'Dermatology',
  'Psychiatry',
  'Anaesthesia',
  'Radiology',
];

const PALETTE_ITEMS: ReadonlyArray<PaletteItem> = [
  {index: 0, answered: true, marked: false, visited: true},
  {index: 1, answered: true, marked: true, visited: true},
  {index: 2, answered: false, marked: false, visited: true},
  {index: 3, answered: false, marked: true, visited: true},
  {index: 4, answered: true, marked: false, visited: true},
  {index: 5, answered: false, marked: false, visited: false},
  {index: 6, answered: true, marked: false, visited: true},
  {index: 7, answered: false, marked: false, visited: false},
];

const TIMELINE_STEPS: ReadonlyArray<TimelineStep> = [
  {id: 'received', label: 'Received', timestamp: '10 Dec', state: 'done'},
  {id: 'review', label: 'With a reviewer', detail: 'Subject reviewer checking this version.', state: 'current'},
  {id: 'outcome', label: 'Fixed or no change', state: 'pending'},
];

const ACTIVITY_DAYS: ActivityDay[] = [
  {day: '2026-11-27', answered: 8, correct: 6},
  {day: '2026-11-28', answered: 14, correct: 10},
  {day: '2026-11-29', answered: 0, correct: 0},
  {day: '2026-11-30', answered: 12, correct: 9},
  {day: '2026-12-01', answered: 18, correct: 14},
  {day: '2026-12-02', answered: 10, correct: 7},
  {day: '2026-12-03', answered: 16, correct: 12},
  {day: '2026-12-04', answered: 11, correct: 8},
  {day: '2026-12-05', answered: 19, correct: 15},
  {day: '2026-12-06', answered: 9, correct: 6},
  {day: '2026-12-07', answered: 15, correct: 11},
  {day: '2026-12-08', answered: 20, correct: 16},
  {day: '2026-12-09', answered: 12, correct: 9},
  {day: '2026-12-10', answered: 14, correct: 10},
];

const FORECAST_DAYS = [
  {day: '2026-12-11', count: 5},
  {day: '2026-12-12', count: 8},
  {day: '2026-12-13', count: 4},
  {day: '2026-12-14', count: 11},
  {day: '2026-12-15', count: 6},
  {day: '2026-12-16', count: 9},
  {day: '2026-12-17', count: 7},
];

const TREEMAP_ROWS: RegisterRow[] = [
  {subject: 'Medicine', total: 1171, unseen: 820, slipping: 6, solid: 180, holding: 165},
  {subject: 'Pathology', total: 593, unseen: 410, slipping: 2, solid: 95, holding: 86},
  {subject: 'Pharmacology', total: 568, unseen: 390, slipping: 9, solid: 92, holding: 77},
  {subject: 'Physiology', total: 394, unseen: 260, slipping: 0, solid: 74, holding: 60},
  {subject: 'Anatomy', total: 223, unseen: 150, slipping: 4, solid: 39, holding: 30},
  {subject: 'Radiology', total: 110, unseen: 80, slipping: 0, solid: 18, holding: 12},
];

const ANSWER_STRIP_ITEMS = [
  {title: 'Fixture concept A', correct: true, sure: true},
  {title: 'Fixture concept B', correct: false, sure: true},
  {title: 'Fixture concept C', correct: true, sure: false},
  {title: 'Fixture concept D', correct: false, sure: false},
  {title: 'Fixture concept E', correct: true, sure: true},
  {title: 'Fixture concept F', correct: false, sure: true},
];

const CONCEPT_EXPLORER_ITEMS: BankConcept[] = [
  {conceptId: 'FIX-1', title: 'Fixture concept alpha', total: 12, answered: 12, correct: 11, wrong: 0},
  {conceptId: 'FIX-2', title: 'Fixture concept beta', total: 10, answered: 7, correct: 5, wrong: 2},
  {conceptId: 'FIX-3', title: 'Fixture concept gamma', total: 8, answered: 6, correct: 3, wrong: 3},
  {conceptId: 'FIX-4', title: 'Fixture concept delta', total: 9, answered: 0, correct: 0, wrong: 0},
  {conceptId: 'FIX-5', title: 'Fixture concept epsilon', total: 11, answered: 11, correct: 10, wrong: 0},
  {conceptId: 'FIX-6', title: 'Fixture concept zeta', total: 7, answered: 4, correct: 3, wrong: 1},
];

const STUDENT_ROUTE_COUNT = PREVIEW_ROUTES.filter((r) => r.routePattern !== '/').length;

export function KitLab() {
  const [theme, setTheme] = useState<Theme>('light');
  const [textSize, setTextSize] = useState<TextSize>('m');
  const [contrast, setContrast] = useState<Contrast>('standard');
  const [activeCategory, setActiveCategory] = useState<Category>('composites');
  const [paletteIndex, setPaletteIndex] = useState(2);
  const [segmentedTab, setSegmentedTab] = useState<'all' | 'saved' | 'contrasts'>('all');
  const [radioValue, setRadioValue] = useState<(typeof KIT_RADIO_OPTIONS)[number]>('NEET PG');
  const [kitSaved, setKitSaved] = useState(false);
  const [motionActive, setMotionActive] = useState(false);

  // Batch 14 composite specimen local states (zero network mutations)
  const [focusIndex, setFocusIndex] = useState(2);
  const [kitHighlights, setKitHighlights] = useState<TextRange[]>(KIT_INITIAL_HIGHLIGHTS);
  const [kitNote, setKitNote] = useState<string>(KIT_INITIAL_NOTE);
  const [kitNoteEditing, setKitNoteEditing] = useState(false);
  const [kitTags, setKitTags] = useState<BookmarkTag[]>(KIT_INITIAL_TAGS);
  const [kitAssignedTags, setKitAssignedTags] = useState<string[]>(['high_yield', 'custom-cardio']);
  const [manageTagsOpen, setManageTagsOpen] = useState(false);
  const [ankiPools, setAnkiPools] = useState<AnkiExportPool[]>(['traps', 'saved', 'noted']);
  const [ankiSubject, setAnkiSubject] = useState('all');
  const [ankiBookmarkTag, setAnkiBookmarkTag] = useState('all');
  const [ankiNotice, setAnkiNotice] = useState<string | null>(null);
  const [ankiSubdecks, setAnkiSubdecks] = useState(true);
  const [ankiPreserveSchedule, setAnkiPreserveSchedule] = useState(true);

  const ankiSelectedCount = ankiPools.length === 0
    ? 0
    : Math.min(
        KIT_ANKI_POOLS.totalUnique,
        ankiPools.reduce((sum, pool) => sum + KIT_ANKI_POOLS[pool], 0),
      );

  return (
    <PreviewActionsProvider>
      <ToastProvider>
        <div
          className="kit-lab"
          data-theme={theme}
          data-text-size={textSize}
          data-contrast={contrast === 'more' ? 'more' : undefined}
        >
          <main className="kit-theme">
            <div className="kit-column kit-stack">
              <header className="kit-header">
                <h1 className="ui-display">UI kit</h1>
                <p className="kit-note">
                  Local visual QA only. This page exists only when <code className="kit-code">LOCAL_KIT=1</code>.
                </p>

                <div className="kit-controls">
                  <div className="kit-controls__groups">
                    <div className="kit-theme-switch" role="group" aria-label="Theme mode">
                      <button
                        type="button"
                        className="kit-theme-switch__btn"
                        aria-pressed={theme === 'light'}
                        onClick={() => setTheme('light')}
                      >
                        Light
                      </button>
                      <button
                        type="button"
                        className="kit-theme-switch__btn"
                        aria-pressed={theme === 'dark'}
                        onClick={() => setTheme('dark')}
                      >
                        Dark
                      </button>
                    </div>

                    <div className="kit-theme-switch" role="group" aria-label="Reading text size">
                      <span className="kit-theme-switch__label" aria-hidden="true">Text</span>
                      {TEXT_SIZES.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          className="kit-theme-switch__btn"
                          aria-pressed={textSize === opt.id}
                          onClick={() => setTextSize(opt.id)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="kit-theme-switch" role="group" aria-label="Contrast mode">
                      <span className="kit-theme-switch__label" aria-hidden="true">Contrast</span>
                      <button
                        type="button"
                        className="kit-theme-switch__btn"
                        aria-pressed={contrast === 'standard'}
                        onClick={() => setContrast('standard')}
                      >
                        Standard
                      </button>
                      <button
                        type="button"
                        className="kit-theme-switch__btn"
                        aria-pressed={contrast === 'more'}
                        onClick={() => setContrast('more')}
                      >
                        High
                      </button>
                    </div>
                  </div>

                  <a
                    href="#kit-preview"
                    className="kit-routes-chip"
                    onClick={() => setActiveCategory('preview')}
                  >
                    <span>{STUDENT_ROUTE_COUNT} Preview routes</span>
                    <ChevronRight size={14} aria-hidden="true" focusable="false" />
                  </a>
                </div>

              <nav aria-label="Kit categories" className="kit-jump">
                {CATEGORIES.map((cat) => (
                  <a
                    key={cat.id}
                    href={`#kit-${cat.id}`}
                    className="kit-jump__pill"
                    aria-current={activeCategory === cat.id ? 'true' : undefined}
                    onClick={() => setActiveCategory(cat.id)}
                  >
                    {cat.label}
                  </a>
                ))}
              </nav>
            </header>

            <section id="kit-primitives" className="kit-section kit-stack" aria-labelledby="kit-theme-heading">
              <h2 id="kit-theme-heading" className="ui-title">
                {theme === 'light' ? 'Light theme' : 'Dark theme'}
              </h2>

              <div className="kit-stack">
                <h3 className="ui-heading">Buttons</h3>
                <div className="kit-row">
                  <Button>Primary</Button>
                  <Button variant="secondary">Secondary</Button>
                  <Button variant="ghost">Ghost</Button>
                  <Button variant="danger-ghost">Delete</Button>
                  <FileUploadButton variant="secondary" accept=".csv" onFileSelect={() => {}}>
                    Upload CSV
                  </FileUploadButton>
                  <BookmarkButton
                    saved={kitSaved}
                    itemLabel="Kit sample question"
                    onClick={() => setKitSaved((v) => !v)}
                  />
                </div>
                <div className="kit-stack">
                  <Button size="lg">Full width, 52 px</Button>
                  <Button size="lg" loading>Saving</Button>
                  <Button size="lg" disabled>Disabled</Button>
                  <LinkButton href="/log" size="lg">Log a miss</LinkButton>
                </div>
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">App bar and navigation</h3>
                <AppBar as="p" title="Recall" backHref="/" right={<Tag>Day 4</Tag>} />
                <AppBar as="p" title="A longer screen title that wraps onto a second line" backHref="/traps" backLabel="Traps" />
                <p className="kit-note">StudentAppBar: Home (mobile Settings gear) and Mark sheet (mobile Export).</p>
                <StudentAppBar pathnameOverride="/" showGuide />
                <StudentAppBar pathnameOverride="/progress" showGuide />
                <div className="kit-row">
                  <TopNav inline activePath="/traps" label={`Primary, top bar demo, ${theme}`} />
                </div>
                <p className="kit-note">Bottom navigation, shown inline. My tests is active.</p>
                <BottomNav inline activePath="/traps" label={`Primary, bottom bar demo, ${theme}`} />
                <p className="kit-note">Segmented tabs (tablist and compact variants).</p>
                <SegmentedTabs
                  mode="tablist"
                  label="Questions hub tabs demo"
                  value={segmentedTab}
                  onChange={setSegmentedTab}
                  items={[
                    {id: 'all', label: 'All'},
                    {id: 'saved', label: 'Saved', count: 3},
                    {id: 'contrasts', label: 'Contrasts', count: 2},
                  ]}
                />
                <SegmentedTabs
                  mode="radiogroup"
                  size="compact"
                  label="Compact segmented demo"
                  value={segmentedTab}
                  onChange={setSegmentedTab}
                  items={[
                    {id: 'all', label: 'All'},
                    {id: 'saved', label: 'Saved'},
                    {id: 'contrasts', label: 'Contrasts'},
                  ]}
                />
                <p className="kit-note">RadioGroup (roving tabindex, arrow keys move and select).</p>
                <RadioGroup options={KIT_RADIO_OPTIONS} value={radioValue} onChange={setRadioValue} aria-label="Exam demo" className="kit-row">
                  {({option, checked, optionProps}) => (
                    <button key={option} type="button" {...optionProps} className={`rd-log-platform${checked ? ' rd-log-platform--on' : ''}`}>
                      {option}
                    </button>
                  )}
                </RadioGroup>
                <p className="kit-note">LiveRegion: useAnnouncer speaks status changes through one shared polite or assertive region.</p>
                <LiveRegionSpecimen />
                <p className="kit-note">Tabs (accessible tablist with keyboard arrow navigation and tabpanels).</p>
                <Tabs
                  label="Analytics views demo"
                  defaultValue="overview"
                  items={[
                    {id: 'overview', label: 'Overview', content: <p className="ui-small">Overview tabpanel content.</p>},
                    {id: 'subjects', label: 'Subjects', content: <p className="ui-small">Subjects tabpanel content.</p>},
                  ]}
                />
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Cards and stats</h3>
                <Card>
                  <div className="kit-stack">
                    <Stat label="Questions this week" value="142" delta="was 119" />
                    <Stat label="Traps open" value="7" tone="trap" delta="3 due today" />
                  </div>
                </Card>
                <Card as="section" padding="sm"><p className="ui-small">Small padding (12 px).</p></Card>
                <Card as="article" padding="lg"><p className="ui-small">Large padding (24 px).</p></Card>
                <Card padding="none"><p className="ui-small kit-card-none-copy">No padding on the card itself.</p></Card>
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Detail shell</h3>
                <p className="kit-note">Shared Round 2 drill-down shell with 44px back link, SubjectMark, status tags, and narrow (760px) or wide (1040px) desktop width.</p>
                <DetailShell
                  backHref="/bank?tab=contrast"
                  backLabel="Back to Contrast cards"
                  subject="Pathology"
                  tags={<ReviewBadge />}
                  title="Crohn disease vs Ulcerative colitis"
                  action={<LinkButton href="/preview/contrast" size="md">Test just this difference</LinkButton>}
                  width="wide"
                  headingLevel={2}
                >
                  <Card padding="sm">
                    <p className="ui-small">Detail content renders inside the shell body with consistent Round 2 rhythm.</p>
                  </Card>
                </DetailShell>
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Fields</h3>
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

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Chips, tags and review badge</h3>
                <div className="kit-row">
                  <Tag>Gastro</Tag>
                  <Tag>Week 3</Tag>
                  <ReviewBadge />
                </div>
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">MCQ options</h3>
                <OptionButton letter="A" state="idle">Idle option</OptionButton>
                <OptionButton letter="B" state="selected">Selected, awaiting confirmation</OptionButton>
                <OptionButton letter="C" state="eliminated">Eliminated, crossed out by student</OptionButton>
                <OptionButton letter="D" state="correct">Correct: placeholder option with verified key</OptionButton>
                <OptionButton letter="E" state="wrong">Wrong: a long placeholder answer that wraps cleanly across lines without breaking letter badge alignment</OptionButton>
                <OptionButton letter="F" state="dimmed">Dimmed, not chosen</OptionButton>
                <p className="kit-note">Compact review options (used on mock review).</p>
                <OptionButton letter="A" state="correct" compact disabled>Compact correct option</OptionButton>
                <OptionButton letter="B" state="wrong" compact disabled>Compact wrong option</OptionButton>
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Confidence, chips, sheet and toast</h3>
                <KitInteractive />
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Question palette, share bar and timeline</h3>
                <Palette items={PALETTE_ITEMS} currentIndex={paletteIndex} onSelect={setPaletteIndex} />
                <div className="kit-stack">
                  <ShareBar percent={64} isCorrect label="64% picked the correct option" />
                  <ShareBar percent={24} isPicked label="24% picked your option" />
                  <ShareBar percent={12} label="12% picked this option" />
                </div>
                <Timeline steps={TIMELINE_STEPS} label="Fixture report timeline" />
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Progress, empty state and PWA banners</h3>
                <Progress label="Today's questions" value={0} />
                <Progress label="Today's questions done" value={40} />
                <Progress label="Week complete" value={100} />
                <EmptyState
                  title="No traps yet"
                  body="Answers you get wrong will collect here."
                  action={<LinkButton href="/" variant="secondary">Back to today</LinkButton>}
                />
                <PwaManager previewState="offline" />
                <PwaManager previewState="pending" />
                <PwaManager previewState="install" />
              </div>

              <div className="kit-section kit-stack">
                <h3 className="ui-heading">Loading skeletons and pending links</h3>
                <SkeletonContainer label="Loading specimen" className="sk-card">
                  <Skeleton width="45%" height={18} />
                  <Skeleton width="100%" height={14} />
                  <Skeleton width="76%" height={14} radius="pill" />
                </SkeletonContainer>
                <div className="kit-row">
                  <PendingLink href="/preview/today" className="ui-link-inline">
                    PendingLink specimen
                  </PendingLink>
                </div>
              </div>
            </section>

            <section id="kit-tokens" className="kit-section kit-stack" aria-labelledby="kit-tokens-heading">
              <h2 id="kit-tokens-heading" className="ui-title">Tokens &amp; subject marks</h2>

              <h3 className="ui-heading">Semantic colours</h3>
              <div className="kit-swatch-grid">
                {COLOUR_TOKENS.map(({token, role}) => (
                  <div key={token} className="kit-swatch">
                    <span className="kit-swatch__chip" style={{background: `var(${token})`}} aria-hidden="true" />
                    <span className="kit-swatch__name">{token}</span>
                    <span className="kit-swatch__role">{role}</span>
                  </div>
                ))}
              </div>

              <h3 className="ui-heading">Typography scale</h3>
              <div className="kit-type-list">
                <div className="kit-type-row">
                  <span className="ui-display">Display · Source Serif 4</span>
                  <span className="kit-note">--font-display · 700 · -0.015em</span>
                </div>
                <div className="kit-type-row">
                  <span className="ui-title">Section title · Source Serif 4</span>
                  <span className="kit-note">--font-serif · 700</span>
                </div>
                <div className="kit-type-row">
                  <span className="ui-body">Body copy · System UI sans 16px / 24px</span>
                  <span className="kit-note">--font-ui · 400</span>
                </div>
                <div className="kit-type-row">
                  <span className="ui-small">Secondary meta · 14px / 20px · <span className="ui-num">142 / 200 (71%)</span></span>
                  <span className="kit-note">--font-ui · tabular-nums</span>
                </div>
                <div className="kit-type-row">
                  <span className="kit-type-hand">Cleared · 3 traps</span>
                  <span className="kit-note">--font-hand · Caveat 700 (short examiner marks only)</span>
                </div>
                <div className="kit-type-row">
                  <span className="student-core">Study core prose · scales with reading size (S 0.9× / M 1× / L 1.15×)</span>
                  <span className="kit-note">--text-core-scaled · calc(var(--text-core) * var(--reading-scale, 1))</span>
                </div>
                <div className="kit-type-row">
                  <span className="student-trap__label">The trap</span>
                  <span className="kit-note">--text-trap-label-scaled · calc(var(--text-trap-label) * var(--reading-scale, 1))</span>
                </div>
                <div className="kit-type-row">
                  <span className="rd-saved-row__stem">Saved stem &amp; contrast tell · scales with --text-base-scaled</span>
                  <span className="kit-note">--text-base-scaled · --text-sm-scaled · --text-meta-scaled</span>
                </div>
              </div>

              <h3 className="ui-heading">Spacing &amp; radii</h3>
              <div className="kit-space-list">
                {SPACE_TOKENS.map(({token, px}) => (
                  <div key={token} className="kit-space-row">
                    <span className="kit-space-label">{token} ({px})</span>
                    <span className="kit-space-bar" style={{width: `var(${token})`}} aria-hidden="true" />
                  </div>
                ))}
              </div>
              <div className="kit-radius-grid">
                <div className="kit-radius-box kit-radius-box--s">--radius-s (8px)</div>
                <div className="kit-radius-box kit-radius-box--m">--radius-m (12px)</div>
                <div className="kit-radius-box kit-radius-box--pill">Pill (999px)</div>
                <div className="kit-radius-box kit-radius-box--round">50%</div>
              </div>

              <h3 className="ui-heading">Elevation</h3>
              <div className="kit-elevation-grid">
                {ELEVATION_TOKENS.map(({token, mod, role}) => (
                  <div key={token} className={`kit-elevation-card ${mod}`}>
                    <span className="kit-swatch__name">{token}</span>
                    <span className="kit-swatch__role">{role}</span>
                  </div>
                ))}
              </div>

              <h3 className="ui-heading">Motion</h3>
              <p className="kit-note">Paired with <code className="kit-code">--ease-out</code> (composited transform/opacity only).</p>
              <div className="kit-row">
                <Button variant="secondary" onClick={() => setMotionActive((v) => !v)}>
                  {motionActive ? 'Reset motion demo' : 'Play motion demo'}
                </Button>
              </div>
              <div className="kit-motion-list" data-active={motionActive ? 'true' : 'false'}>
                {MOTION_TOKENS.map(({token, ms, mod, role}) => (
                  <div key={token} className="kit-motion-row">
                    <div className="kit-motion-meta">
                      <span className="kit-swatch__name">{token} ({ms})</span>
                      <span className="kit-swatch__role">{role}</span>
                    </div>
                    <div className={`kit-motion-track ${mod}`} aria-hidden="true">
                      <span className="kit-motion-dot" />
                    </div>
                  </div>
                ))}
              </div>

              <h3 className="ui-heading">All 19 subject marks</h3>
              <div className="kit-subject-grid">
                {ALL_SUBJECTS.map((subject) => (
                  <div key={subject} className="kit-subject-card">
                    <SubjectMark subject={subject} size={34} />
                    <span className="kit-subject-card__name">{subject}</span>
                  </div>
                ))}
              </div>
            </section>

            <section id="kit-charts" className="kit-section kit-stack" aria-labelledby="kit-charts-heading">
              <h2 id="kit-charts-heading" className="ui-title">Subject marks &amp; charts</h2>

              <div className="kit-pair-card">
                <div className="kit-baseline-row">
                  <BaselineRing done={9} total={20} label="Baseline: 9 of 20 logged, 45 percent" />
                  <div className="kit-stack kit-stack--tight">
                    <span className="ui-heading">Baseline</span>
                    <span className="kit-note">45% logged · segmented ring</span>
                  </div>
                </div>
                <TwoWeeks activity={ACTIVITY_DAYS.slice(-7)} forecast={FORECAST_DAYS} today="2026-12-10" />
              </div>

              <div className="kit-chart-card kit-stack">
                <h3 className="ui-heading kit-chart-heading">SubjectTreemap</h3>
                <SubjectTreemap rows={TREEMAP_ROWS} />
              </div>

              <div className="kit-chart-card kit-stack">
                <h3 className="ui-heading kit-chart-heading">CoverageBar &amp; ChartTip</h3>
                <ChartTip>
                  <div
                    role="img"
                    aria-label="Anatomy coverage bar with interactive tooltip: 140 right, 35 wrong, 48 not answered, of 223"
                    data-tip="140 right · 35 wrong"
                    data-tip-label="Anatomy (223 questions)"
                    tabIndex={0}
                  >
                    <CoverageBar right={140} wrong={35} total={223} label="Anatomy" />
                  </div>
                </ChartTip>
                <CoverageLegend />
              </div>

              <div className="kit-chart-card kit-stack">
                <h3 className="ui-heading kit-chart-heading">AnswerStrip</h3>
                <div
                  role="img"
                  aria-label="Answer strip showing 6 fixture answers: 2 right and sure, 1 right guessed, 2 sure-but-wrong traps, 1 wrong guessed"
                >
                  <AnswerStrip answers={ANSWER_STRIP_ITEMS} />
                </div>
              </div>

              <div className="kit-chart-card kit-stack">
                <ConceptExplorer subject="Anatomy" concepts={CONCEPT_EXPLORER_ITEMS} />
              </div>

              <div className="kit-chart-card kit-stack">
                <AccuracyTrend days={ACTIVITY_DAYS} today="2026-12-10" />
              </div>

              <div className="kit-chart-card kit-stack">
                <MockScoreTrend
                  mocks={[
                    {
                      sessionId: '00000000-0000-4000-8000-000000000101',
                      profileId: 'neet-pg',
                      startedAt: '2026-12-18T06:00:00Z',
                      submittedAt: '2026-12-18T09:00:00Z',
                      score: 511,
                      maxScore: 720,
                      correct: 136,
                      wrong: 33,
                      skipped: 11,
                      totalItems: 180,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000109',
                      profileId: 'neet-pg',
                      customBlock: {subjects: ['Anatomy', 'Physiology'], subjectSummary: 'Anatomy, Physiology', sources: [], difficulty: 'any', requestedCount: 25, durationMinutes: 25},
                      startedAt: '2026-12-14T06:00:00Z',
                      submittedAt: '2026-12-14T06:25:00Z',
                      score: 82,
                      maxScore: 100,
                      correct: 21,
                      wrong: 2,
                      skipped: 2,
                      totalItems: 25,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000102',
                      profileId: 'neet-pg',
                      startedAt: '2026-12-06T06:00:00Z',
                      submittedAt: '2026-12-06T09:00:00Z',
                      score: 490,
                      maxScore: 720,
                      correct: 130,
                      wrong: 30,
                      skipped: 20,
                      totalItems: 180,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000108',
                      profileId: 'ini-cet',
                      customBlock: {subjects: ['Pharmacology'], subjectSummary: 'Pharmacology', sources: [], difficulty: 'any', requestedCount: 20, durationMinutes: 20},
                      startedAt: '2026-12-01T06:00:00Z',
                      submittedAt: '2026-12-01T06:20:00Z',
                      score: 14.33,
                      maxScore: 20,
                      correct: 15,
                      wrong: 2,
                      skipped: 3,
                      totalItems: 20,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000103',
                      profileId: 'ini-cet',
                      startedAt: '2026-11-24T06:00:00Z',
                      submittedAt: '2026-11-24T09:00:00Z',
                      score: 126,
                      maxScore: 200,
                      correct: 138,
                      wrong: 36,
                      skipped: 26,
                      totalItems: 200,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000107',
                      profileId: 'neet-pg',
                      customBlock: {subjects: ['Pathology'], subjectSummary: 'Pathology', sources: [], difficulty: 'any', requestedCount: 30, durationMinutes: 30},
                      startedAt: '2026-11-18T06:00:00Z',
                      submittedAt: '2026-11-18T06:30:00Z',
                      score: 96,
                      maxScore: 120,
                      correct: 25,
                      wrong: 4,
                      skipped: 1,
                      totalItems: 30,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000104',
                      profileId: 'neet-pg',
                      startedAt: '2026-11-11T06:00:00Z',
                      submittedAt: '2026-11-11T09:00:00Z',
                      score: 461,
                      maxScore: 720,
                      correct: 124,
                      wrong: 35,
                      skipped: 21,
                      totalItems: 180,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000105',
                      profileId: 'neet-pg',
                      startedAt: '2026-10-28T06:00:00Z',
                      submittedAt: '2026-10-28T09:00:00Z',
                      score: 439,
                      maxScore: 720,
                      correct: 119,
                      wrong: 37,
                      skipped: 24,
                      totalItems: 180,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000110',
                      profileId: 'neet-pg',
                      customBlock: {subjects: ['Medicine'], subjectSummary: 'Medicine', sources: [], difficulty: 'any', requestedCount: 20, durationMinutes: 20},
                      startedAt: '2026-10-20T06:00:00Z',
                      submittedAt: '2026-10-20T06:20:00Z',
                      score: 46,
                      maxScore: 80,
                      correct: 13,
                      wrong: 6,
                      skipped: 1,
                      totalItems: 20,
                    },
                    {
                      sessionId: '00000000-0000-4000-8000-000000000106',
                      profileId: 'neet-pg',
                      startedAt: '2026-10-14T06:00:00Z',
                      submittedAt: '2026-10-14T09:00:00Z',
                      score: 418,
                      maxScore: 720,
                      correct: 114,
                      wrong: 38,
                      skipped: 28,
                      totalItems: 180,
                    },
                  ] satisfies RecentMockRow[]}
                />
              </div>

              <div className="kit-chart-card kit-stack">
                <TrendChartFrame
                  heading="TrendChartFrame"
                  headerAction={<span className="ms2-meta">Shared frame specimen</span>}
                  viewBox="0 0 580 72"
                  svgAriaLabel="Decorative trend chart frame specimen showing a 3-point sample line."
                  controls={
                    <div className="ms2-trend__bar-controls">
                      <span className="ms2-trend__readout">Native HTML controls slot outside the SVG</span>
                    </div>
                  }
                  table={
                    <table>
                      <caption className="sr-only">TrendChartFrame specimen values</caption>
                      <thead>
                        <tr>
                          <th scope="col">Point</th>
                          <th scope="col">Value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <th scope="row">Start</th>
                          <td>58%</td>
                        </tr>
                        <tr>
                          <th scope="row">End</th>
                          <td>73%</td>
                        </tr>
                      </tbody>
                    </table>
                  }
                >
                  <line x1={20} x2={560} y1={56} y2={56} className="ms2-trend__baseline" />
                  <polyline points="24,46 290,34 556,20" className="ms2-trend__line" />
                  <circle cx={556} cy={20} r={5} className="ms2-trend__dot ms2-trend__dot--active" />
                </TrendChartFrame>
              </div>
            </section>

            <section id="kit-composites" className="kit-section kit-stack" aria-labelledby="kit-composites-heading">
              <h2 id="kit-composites-heading" className="ui-title">Student composites</h2>
              <p className="kit-note">All 14 Batch 14 student surfaces with live fixture states.</p>

              <div className="kit-stack">
                <h3 className="ui-heading">Focus &amp; reading</h3>
                <div className="kit-composite-card" data-kit-specimen="FocusHeader">
                  <FocusHeader
                    label="Daily paper"
                    done={3}
                    current={focusIndex}
                    total={10}
                    exitHref="#kit-composites"
                    onExitClick={(e) => e.preventDefault()}
                    showTools
                    elapsedMs={42000}
                    targetSeconds={63}
                    navigableStart={0}
                    navigableCount={4}
                    onSelectQuestion={setFocusIndex}
                    preview
                  />
                  <div className="kit-composite-card__head">
                    <span className="kit-note">Standalone reading &amp; exam tool triggers</span>
                    <div className="kit-row">
                      <ReadingControlsButton preview />
                      <ExamTools />
                    </div>
                  </div>
                  <HighlightableStem
                    stem={KIT_STEM_TEXT}
                    highlights={kitHighlights}
                    onChangeHighlights={setKitHighlights}
                    headingClassName="q2-stem"
                    enableShortcut={false}
                    syncStatus="saved"
                  />
                </div>
              </div>

              <div className="kit-stack">
                <h3 className="ui-heading">Notes &amp; tags</h3>
                <div className="kit-composite-card" data-kit-specimen="QuestionNotePreview">
                  <QuestionNotePreview
                    note={kitNote || KIT_INITIAL_NOTE}
                    itemLabel="Fixture STEMI question"
                    onEdit={() => setKitNoteEditing((v) => !v)}
                  />
                  <QuestionNoteEditor
                    note={kitNote}
                    itemLabel="Fixture STEMI question"
                    label={kitNoteEditing ? 'Edit your note' : 'Your note'}
                    onSave={(next) => {
                      setKitNote(next);
                      setKitNoteEditing(false);
                      return true;
                    }}
                  />
                  <div className="kit-composite-card__head">
                    <span className="kit-note">Bookmark tags &amp; management sheet</span>
                    <Button variant="secondary" onClick={() => setManageTagsOpen(true)}>
                      Manage tags
                    </Button>
                  </div>
                  <BookmarkTagBar
                    assignedTags={kitAssignedTags}
                    availableTags={kitTags}
                    onToggleTag={async (tagKey) => {
                      setKitAssignedTags((prev) =>
                        prev.includes(tagKey) ? prev.filter((k) => k !== tagKey) : [...prev, tagKey],
                      );
                      return true;
                    }}
                    onCreateTag={async (label) => {
                      const tag: BookmarkTag = {
                        key: `custom-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                        label,
                        isPreset: false,
                        count: 1,
                      };
                      setKitTags((prev) => [...prev, tag]);
                      setKitAssignedTags((prev) => [...prev, tag.key]);
                      return {ok: true, tag};
                    }}
                  />
                  <ManageTagsSheet
                    open={manageTagsOpen}
                    onClose={() => setManageTagsOpen(false)}
                    tags={kitTags}
                    onCreateTag={async (label) => {
                      const tag: BookmarkTag = {
                        key: `custom-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
                        label,
                        isPreset: false,
                        count: 0,
                      };
                      setKitTags((prev) => [...prev, tag]);
                      return {ok: true, tag};
                    }}
                    onRenameTag={async (tagId, label) => {
                      let updated: BookmarkTag = {key: tagId, label, isPreset: false, count: 0};
                      setKitTags((prev) =>
                        prev.map((t) => {
                          if (t.key !== tagId) return t;
                          updated = {...t, label};
                          return updated;
                        }),
                      );
                      return {ok: true, tag: updated};
                    }}
                    onDeleteTag={async (tagId) => {
                      setKitTags((prev) => prev.filter((t) => t.key !== tagId));
                      setKitAssignedTags((prev) => prev.filter((k) => k !== tagId));
                      return {ok: true};
                    }}
                  />
                </div>
              </div>

              <div className="kit-stack">
                <h3 className="ui-heading">Planning &amp; analytics</h3>
                <div className="kit-composite-grid">
                  <CalibrationCoach
                    subjects={KIT_CALIBRATION_SUBJECTS}
                    blindSpots={KIT_CALIBRATION_BLIND_SPOTS}
                    totalAnswered={170}
                    concepts={KIT_CALIBRATION_CONCEPTS}
                    preview
                  />
                  <CountdownPlanner
                    today="2026-12-10"
                    register={TREEMAP_ROWS}
                    dueNow={14}
                    initialExam="neetpg"
                    initialExamDate="2027-03-10"
                    initialDailyMinutes={60}
                    preview
                  />
                  <div className="kit-composite-card">
                    <ActivityCalendar days={ACTIVITY_DAYS} today="2026-12-10" />
                  </div>
                </div>
              </div>

              <div className="kit-stack">
                <h3 className="ui-heading">Sets, export &amp; offline</h3>
                <div className="kit-composite-card">
                  <SetBuilder
                    subjects={KIT_SET_BUILDER_SUBJECTS}
                    initialCounts={KIT_SET_BUILDER_COUNTS}
                    preview
                    embedded
                  />
                </div>
                <div className="kit-composite-card">
                  <span className="kit-note">OfflinePackControl (unsaved and saved preview states)</span>
                  <OfflinePackControl previewState="unsaved" previewCount={15} />
                  <OfflinePackControl previewState="saved" previewCount={15} />
                </div>
                <div className="kit-composite-card">
                  <span className="kit-note">AnkiExportPanel (extracted from SettingsForm)</span>
                  <AnkiExportPanel
                    id="kit-anki-export-panel"
                    pools={KIT_ANKI_POOLS}
                    selectedPools={ankiPools}
                    onTogglePool={(pool) => {
                      setAnkiNotice(null);
                      setAnkiPools((prev) =>
                        prev.includes(pool) ? prev.filter((p) => p !== pool) : [...prev, pool],
                      );
                    }}
                    subject={ankiSubject}
                    subjectOptions={KIT_ANKI_SUBJECTS}
                    onSubjectChange={(next) => {
                      setAnkiSubject(next);
                      setAnkiNotice(null);
                    }}
                    bookmarkTag={ankiBookmarkTag}
                    bookmarkTags={KIT_ANKI_BOOKMARK_TAGS}
                    untaggedSavedCount={8}
                    onBookmarkTagChange={(next) => {
                      setAnkiBookmarkTag(next);
                      setAnkiNotice(null);
                    }}
                    subdecks={ankiSubdecks}
                    onSubdecksChange={setAnkiSubdecks}
                    preserveSchedule={ankiPreserveSchedule}
                    onPreserveScheduleChange={setAnkiPreserveSchedule}
                    selectedSummary={capAnkiExportCount(ankiSelectedCount)}
                    exportDisabled={ankiSelectedCount === 0}
                    notice={ankiNotice ? {tone: 'ok', text: ankiNotice} : null}
                    onExportTsv={() => setAnkiNotice(`Preview: ${ankiSelectedCount} cards ready for .tsv export.`)}
                    onExportApkg={() => setAnkiNotice(`Preview: ${ankiSelectedCount} cards ready for .apkg export.`)}
                  />
                </div>
              </div>
            </section>

            <section id="kit-preview" className="kit-section kit-stack" aria-labelledby="kit-preview-heading">
              <h2 id="kit-preview-heading" className="ui-title">Preview routes</h2>
              <p className="kit-note">
                All {STUDENT_ROUTE_COUNT} student routes plus Home and signed-out Landing rendered with deterministic fixtures and real StudentAppBar chrome.
              </p>
              <div className="kit-preview-grid">
                {PREVIEW_ROUTES.map((route) => (
                  <Link key={route.slug} href={`/preview/${route.slug}`} className="kit-preview-link">
                    <span className="kit-preview-link__meta">
                      <span className="kit-preview-link__label">{route.label}</span>
                      <span className="kit-preview-link__path">{route.routePattern}</span>
                    </span>
                    <Tag>{route.focus ? 'Focus' : route.group}</Tag>
                  </Link>
                ))}
                <Link href="/preview/landing" className="kit-preview-link">
                  <span className="kit-preview-link__meta">
                    <span className="kit-preview-link__label">Signed-out landing</span>
                    <span className="kit-preview-link__path">/ (signed out)</span>
                  </span>
                  <Tag>Public</Tag>
                </Link>
              </div>
            </section>
          </div>
        </main>
      </div>
    </ToastProvider>
    </PreviewActionsProvider>
  );
}
