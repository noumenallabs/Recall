import Link from 'next/link';
import {Card, LinkButton, Stat} from '../ui';
import type {GtRow, Overview} from '../../lib/traps';
import {formatDay, percent, plural} from './format';

const RECENT_LIMIT = 3;

export default function Today({overview, weakest}: {overview: Overview; weakest: string | null}) {
  const gts = [...overview.gts].sort((a, b) => b.takenOn.localeCompare(a.takenOn));
  const rated = gts.filter((g): g is GtRow & {rate: number} => g.rate !== null);
  const latestRated = rated[0] ?? null;
  const previousRated = rated[1] ?? null;
  const latestGt = gts[0] ?? null;

  const open = overview.concepts.filter((c) => c.clearedAt === null);
  const studyable = open.filter((c) => c.studyable).length;
  const huntHref = weakest ? `/hunt?subject=${encodeURIComponent(weakest)}` : '/hunt';

  return (
    <div className="student-stack">
      <h1 className="student-h1">Today</h1>

      {latestRated ? (
        <Card as="section" aria-labelledby="calibration" className="student-hero">
          <p id="calibration" className="student-hero__rate">
            <strong className="student-hero__num redpen ui-num">{percent(latestRated.rate)}</strong>{' '}
            <span className="student-hero__sentence">wrong when you didn’t flag an answer</span>
          </p>
          {previousRated ? (
            <p className="ui-small student-muted">was {percent(previousRated.rate)} at {previousRated.name}</p>
          ) : null}
        </Card>
      ) : latestGt ? (
        <Card as="section" aria-label="Latest GT">
          <Stat
            label={`Traps from ${latestGt.name}`}
            value={latestGt.traps}
            tone="trap"
            delta={formatDay(latestGt.takenOn)}
          />
        </Card>
      ) : null}

      {gts.length === 0 ? (
        <p className="student-intro">
          After each Grand Test, log only the answers you got wrong <em>and didn’t flag</em>. Those are your traps.
          Recall turns them into a 2-minute daily queue.
        </p>
      ) : null}

      {studyable > 0 ? (
        <section className="student-cta-group" aria-label="Next step">
          <LinkButton href="/study" size="lg" className="student-cta">
            Start today’s cards ({studyable})
          </LinkButton>
          <p className="ui-small student-muted">About 2 minutes.</p>
        </section>
      ) : open.length > 0 ? (
        <Card as="section" aria-labelledby="held-back" className="student-held">
          <h2 id="held-back" className="ui-heading">
            {open.length === 1 ? 'Your trap is logged.' : `Your ${open.length} traps are logged.`}
          </h2>
          <p className="ui-small student-muted">
            Their cards are still being reviewed by clinicians, so they can’t be studied yet.
          </p>
          <LinkButton href={huntHref} size="lg" variant="secondary" className="student-cta">
            Trap-hunt{weakest ? ` in ${weakest}` : ''}
          </LinkButton>
        </Card>
      ) : (
        <section className="student-cta-group" aria-label="Next step">
          <LinkButton href="/log" size="lg" className="student-cta">
            Log your last GT
          </LinkButton>
        </section>
      )}

      {studyable > 0 || open.length > 0 ? (
        <div className="student-actions-row">
          <LinkButton href="/log" variant="secondary" size="lg" className="student-cta">
            Log a GT
          </LinkButton>
        </div>
      ) : null}

      {gts.length > 0 ? (
        <section aria-labelledby="recent-gts" className="student-section">
          <h2 id="recent-gts" className="ui-caption student-muted">Recent GTs</h2>
          <ul className="student-list">
            {gts.slice(0, RECENT_LIMIT).map((g) => (
              <li key={g.gtId}>
                <Link href={`/receipt/${g.gtId}`} className="student-row">
                  <span className="student-row__main">
                    <span className="student-row__title">{g.name}</span>
                    <span className="ui-small student-muted">{formatDay(g.takenOn)}</span>
                  </span>
                  <span className="ui-small ui-num">{plural(g.traps, 'trap', 'traps')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
