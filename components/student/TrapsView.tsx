import Link from 'next/link';
import {EmptyState, LinkButton, Tag} from '../ui';
import type {Overview} from '../../lib/traps';
import {formatDay, percent, plural} from './format';
import {EmptyArtwork} from '../svg/EditorialArt';
import {RepeatLoopIcon} from '../svg/ExamPrimitives';

const TRAP_TABS = [
  {id: 'open', label: 'Open'},
  {id: 'cleared', label: 'Cleared'},
  {id: 'gts', label: 'Tests'},
] as const;
type TrapTab = (typeof TRAP_TABS)[number]['id'];

export function parseTab(value: string | undefined): TrapTab {
  return TRAP_TABS.some((t) => t.id === value) ? (value as TrapTab) : 'open';
}

export function TrapsView({overview, tab}: {overview: Overview; tab: TrapTab}) {
  return (
    <div className="student-stack">
      <div>
        <h1 className="student-h1">My tests &amp; traps</h1>
        <p className="ui-small student-muted">
          Traps are concepts you missed while feeling sure — or got wrong in a grand test without flagging.
        </p>
      </div>
      <nav aria-label="Trap lists" className="student-tabs">
        {TRAP_TABS.map((t) => (
          <Link key={t.id} href={`/traps?tab=${t.id}`} className="student-tab" aria-current={tab === t.id ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === 'open' ? <OpenList overview={overview} /> : null}
      {tab === 'cleared' ? <ClearedList overview={overview} /> : null}
      {tab === 'gts' ? <GtList overview={overview} /> : null}
    </div>
  );
}

function OpenList({overview}: {overview: Overview}) {
  const open = overview.concepts.filter((c) => c.clearedAt === null);
  if (open.length === 0) {
    return (
      <div className="student-stack" style={{alignItems: 'center'}}>
        <EmptyArtwork variant="cleared" />
        <EmptyState
          title="No open traps"
          body="Log a grand test miss to move those concepts to the front of your practice."
          action={<LinkButton href="/log" variant="secondary">Log a miss</LinkButton>}
        />
      </div>
    );
  }
  return (
    <ul className="student-list">
      {open.map((c) => (
        <li key={c.conceptId} className="student-item">
          <div className="student-item__main">
            <p className="student-row__title">{c.title}</p>
            <p className="ui-small student-muted" style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
              <span>{c.subject} ·</span>
              {c.timesLogged > 1 ? <RepeatLoopIcon size={13} /> : null}
              <span>logged ×{c.timesLogged}</span>
            </p>
          </div>
          <Tag className={c.studyable ? 'student-tag--ready' : undefined}>
            {c.studyable ? 'Ready to study' : 'Being reviewed'}
          </Tag>
        </li>
      ))}
    </ul>
  );
}

function ClearedList({overview}: {overview: Overview}) {
  const cleared = overview.concepts.filter((c) => c.clearedAt !== null);
  if (cleared.length === 0) {
    return (
      <div className="student-stack" style={{alignItems: 'center'}}>
        <EmptyArtwork variant="blank-sheet" />
        <EmptyState title="Nothing cleared yet" body="A trap clears after you answer its card correctly and sure." />
      </div>
    );
  }
  return (
    <ul className="student-list">
      {cleared.map((c) => (
        <li key={c.conceptId} className="student-item">
          <div className="student-item__main">
            <p className="student-row__title">{c.title}</p>
            <p className="ui-small student-muted">{c.subject}</p>
          </div>
          <span className="ui-small student-muted">Cleared {formatDay((c.clearedAt ?? '').slice(0, 10))}</span>
        </li>
      ))}
    </ul>
  );
}

function GtList({overview}: {overview: Overview}) {
  if (overview.gts.length === 0) {
    return (
      <div className="student-stack" style={{alignItems: 'center'}}>
        <EmptyArtwork variant="blank-omr" />
        <EmptyState
          title="No tests logged yet"
          body="Log your last grand test to turn missed questions into a revision queue."
          action={<LinkButton href="/log" variant="secondary">Log a miss</LinkButton>}
        />
      </div>
    );
  }
  return (
    <ul className="student-list">
      {overview.gts.map((g) => (
        <li key={g.gtId}>
          <Link href={`/receipt/${g.gtId}`} className="student-row">
            <span className="student-row__main">
              <span className="student-row__title">{g.name}</span>
              <span className="ui-small student-muted">
                {formatDay(g.takenOn)} · {g.rate === null ? 'No rate' : `${percent(g.rate)} wrong unflagged`}
              </span>
            </span>
            <span className="ui-small ui-num">{plural(g.traps, 'trap', 'traps')}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
