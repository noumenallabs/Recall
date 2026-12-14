import Link from 'next/link';
import {Plus} from 'lucide-react';
import {Tag} from '../ui';
import type {Overview} from '../../lib/traps';
import {formatDay, percent, plural} from './format';
import {ClearedMark, RepeatLoopIcon} from '../svg/ExamPrimitives';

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
  const open = overview.concepts.filter((c) => c.clearedAt === null);
  const cleared = overview.concepts.filter((c) => c.clearedAt !== null);
  const counts: Record<TrapTab, number> = {
    open: open.length,
    cleared: cleared.length,
    gts: overview.gts.length,
  };

  return (
    <div className="mt2">
      <h1 className="mt2-h1">My tests</h1>

      <nav aria-label="My tests tabs" className="mt2-tabs">
        {TRAP_TABS.map((t) => (
          <Link
            key={t.id}
            href={`/traps?tab=${t.id}`}
            className="mt2-tab"
            aria-current={tab === t.id ? 'page' : undefined}
          >
            <span>{t.label}</span>
            <span className="mt2-tab__count ui-num">{counts[t.id]}</span>
          </Link>
        ))}
      </nav>

      {tab === 'open' ? <OpenList open={open} /> : null}
      {tab === 'cleared' ? <ClearedList cleared={cleared} /> : null}
      {tab === 'gts' ? <GtList gts={overview.gts} /> : null}
    </div>
  );
}

function HowTrapClears() {
  return (
    <section className="mt2-how" aria-labelledby="how-clears-h">
      <p id="how-clears-h" className="mt2-how__kicker">HOW A TRAP CLEARS</p>
      <ol className="mt2-steps">
        <li className="mt2-step">
          <span className="mt2-step__line" aria-hidden="true" />
          <span className="mt2-step__num mt2-step__num--trap" aria-hidden="true">1</span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Missed while sure</p>
            <p className="mt2-meta">or wrong in a grand test</p>
          </div>
        </li>
        <li className="mt2-step">
          <span className="mt2-step__line" aria-hidden="true" />
          <span className="mt2-step__num mt2-step__num--accent" aria-hidden="true">2</span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Right twice, while sure</p>
            <p className="mt2-meta">on different questions, a week apart. Subject practice doesn’t count.</p>
          </div>
        </li>
        <li className="mt2-step">
          <span className="mt2-step__num mt2-step__num--ok" aria-hidden="true">3</span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Cleared</p>
            <p className="mt2-meta">moves to the Cleared tab</p>
          </div>
        </li>
      </ol>
    </section>
  );
}

function OpenList({open}: {open: Overview['concepts']}) {
  if (open.length === 0) {
    return (
      <>
        <section className="mt2-empty">
          <svg width="76" height="58" viewBox="0 0 76 58" aria-hidden="true">
            <rect x="1" y="1" width="74" height="56" rx="6" fill="var(--surface-2)" stroke="var(--line-strong)" />
            <path d="M16 1v56" stroke="var(--line-strong)" />
            <path d="M24 18h22M24 28h30M24 38h18" stroke="var(--line-strong)" strokeWidth="2" strokeLinecap="round" />
            <path
              d="M50 14l4 4 8-9M57 14l4 4 8-9"
              fill="none"
              stroke="var(--ok)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h2 className="mt2-h2">No open traps</h2>
          <p className="mt2-meta mt2-empty__body">
            Misses from a grand test land here, then move to the front of your practice.
          </p>
          <Link href="/log" className="mt2-btn2">
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            <span>Log a miss</span>
          </Link>
        </section>
        <HowTrapClears />
      </>
    );
  }
  return (
    <div className="mt2-stack">
      <ul className="mt2-list">
        {open.map((c) => (
          <li key={c.conceptId}>
            <Link href={`/traps/${encodeURIComponent(c.conceptId)}`} className="mt2-row mt2-row--link">
              <div className="mt2-row__main">
                <p className="mt2-row__title">{c.title}</p>
                <p className="mt2-meta mt2-row__sub">
                  <span>{c.subject} ·</span>
                  {c.timesLogged > 1 ? <RepeatLoopIcon size={13} /> : null}
                  <span>logged ×{c.timesLogged}</span>
                </p>
              </div>
              <Tag className={c.studyable ? 'student-tag--ready' : undefined}>
                {c.studyable ? 'Ready to study' : 'Being reviewed'}
              </Tag>
            </Link>
          </li>
        ))}
      </ul>
      <HowTrapClears />
    </div>
  );
}

function ClearedList({cleared}: {cleared: Overview['concepts']}) {
  if (cleared.length === 0) {
    return (
      <section className="mt2-empty">
        <h2 className="mt2-h2">Nothing cleared yet</h2>
        <p className="mt2-meta mt2-empty__body">
          A trap clears after two sure, correct answers on different questions, a week apart.
        </p>
      </section>
    );
  }
  return (
    <ul className="mt2-list">
      {cleared.map((c) => (
        <li key={c.conceptId}>
          <Link href={`/traps/${encodeURIComponent(c.conceptId)}`} className="mt2-row mt2-row--link">
            <div className="mt2-row__main">
              <p className="mt2-row__title">{c.title}</p>
              <p className="mt2-meta">{c.subject}</p>
            </div>
            <span className="mt2-cleared-mark">
              <ClearedMark size={16} />
              <span className="mt2-meta">{formatDay((c.clearedAt ?? '').slice(0, 10))}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function GtList({gts}: {gts: Overview['gts']}) {
  if (gts.length === 0) {
    return (
      <section className="mt2-empty">
        <h2 className="mt2-h2">No tests logged yet</h2>
        <p className="mt2-meta mt2-empty__body">
          Log your last grand test to turn missed questions into a revision queue.
        </p>
        <Link href="/log" className="mt2-btn2">
          <Plus size={16} strokeWidth={2} aria-hidden="true" />
          <span>Log a miss</span>
        </Link>
      </section>
    );
  }
  return (
    <ul className="mt2-list">
      {gts.map((g) => (
        <li key={g.gtId}>
          <Link href={`/receipt/${g.gtId}`} className="mt2-row mt2-row--link">
            <span className="mt2-row__main">
              <span className="mt2-row__title">{g.name}</span>
              <span className="mt2-meta">
                {formatDay(g.takenOn)} · {g.rate === null ? 'No rate' : `${percent(g.rate)} wrong unflagged`}
              </span>
            </span>
            <span className="mt2-meta ui-num">{plural(g.traps, 'trap', 'traps')}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
