import Link from "next/link";
import { Plus } from "lucide-react";
import { LinkButton } from "../ui/Button";
import { SegmentedTabs } from "../ui/SegmentedTabs";
import { Tag } from "../ui/Chip";
import type { Overview, RecentMockRow } from "../../lib/traps";
import { DeleteGtControl } from "./DeleteGtControl";
import { formatDay, percent, plural } from "./format";
import { ClearedMark, RepeatLoopIcon } from "../svg/ExamPrimitives";

const TRAP_TABS = [
  { id: "gts", label: "Tests" },
  { id: "open", label: "Open" },
  { id: "cleared", label: "Cleared" },
] as const;
type TrapTab = (typeof TRAP_TABS)[number]["id"];

export function parseTab(value: string | undefined): TrapTab {
  if (value === "tests" || value === "gts") return "gts";
  if (value === "open" || value === "cleared") return value;
  return "gts";
}

function fmtMarks(n: number): string {
  return Number.isInteger(n)
    ? String(n)
    : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export function TrapsView({
  overview,
  recentMocks = [],
  tab,
  preview = false,
}: {
  overview: Overview;
  recentMocks?: ReadonlyArray<RecentMockRow>;
  tab: TrapTab;
  preview?: boolean;
}) {
  const open = overview.concepts.filter((c) => c.clearedAt === null);
  const cleared = overview.concepts.filter((c) => c.clearedAt !== null);
  const counts: Record<TrapTab, number> = {
    gts: recentMocks.length + overview.gts.length,
    open: open.length,
    cleared: cleared.length,
  };

  return (
    <div className="mt2">
      <header className="mt2-header">
        <h1 className="mt2-h1">My tests</h1>
        <div className="mt2-actions">
          <LinkButton href="/mock" variant="primary" className="mt2-action-btn">
            Start timed mock
          </LinkButton>
          <LinkButton
            href="/log"
            variant="secondary"
            className="mt2-action-btn"
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            <span>Log a miss</span>
          </LinkButton>
        </div>
      </header>

      <SegmentedTabs
        mode="nav"
        label="My tests tabs"
        value={tab}
        items={TRAP_TABS.map((t) => ({
          id: t.id,
          label: t.label,
          href: `/traps?tab=${t.id}`,
          count: counts[t.id],
        }))}
      />

      {tab === "gts" ? (
        <TestsList
          recentMocks={recentMocks}
          gts={overview.gts}
          preview={preview}
        />
      ) : null}
      {tab === "open" ? <OpenList open={open} /> : null}
      {tab === "cleared" ? <ClearedList cleared={cleared} /> : null}
    </div>
  );
}

function HowTrapClears() {
  return (
    <section className="mt2-how" aria-labelledby="how-clears-h">
      <p id="how-clears-h" className="mt2-how__kicker">
        HOW A TRAP CLEARS
      </p>
      <ol className="mt2-steps">
        <li className="mt2-step">
          <span className="mt2-step__line" aria-hidden="true" />
          <span
            className="mt2-step__num mt2-step__num--trap"
            aria-hidden="true"
          >
            1
          </span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Missed while sure</p>
            <p className="mt2-meta">or wrong in a grand test</p>
          </div>
        </li>
        <li className="mt2-step">
          <span className="mt2-step__line" aria-hidden="true" />
          <span
            className="mt2-step__num mt2-step__num--accent"
            aria-hidden="true"
          >
            2
          </span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Right twice, while sure</p>
            <p className="mt2-meta">on different questions, a week apart.</p>
          </div>
        </li>
        <li className="mt2-step">
          <span className="mt2-step__num mt2-step__num--ok" aria-hidden="true">
            3
          </span>
          <div className="mt2-step__body">
            <p className="mt2-step__title">Cleared</p>
            <p className="mt2-meta">moves to the Cleared tab</p>
          </div>
        </li>
      </ol>
    </section>
  );
}

function OpenList({ open }: { open: Overview["concepts"] }) {
  if (open.length === 0) {
    return (
      <>
        <section className="mt2-empty">
          <svg width="76" height="58" viewBox="0 0 76 58" aria-hidden="true">
            <rect
              x="1"
              y="1"
              width="74"
              height="56"
              rx="6"
              fill="var(--surface-2)"
              stroke="var(--line-strong)"
            />
            <path d="M16 1v56" stroke="var(--line-strong)" />
            <path
              d="M24 18h22M24 28h30M24 38h18"
              stroke="var(--line-strong)"
              strokeWidth="2"
              strokeLinecap="round"
            />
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
            Misses from a grand test land here, then move to the front of your
            practice.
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
            <Link
              href={`/traps/${encodeURIComponent(c.conceptId)}`}
              className="mt2-row mt2-row--link"
            >
              <div className="mt2-row__main">
                <p className="mt2-row__title">{c.title}</p>
                <p className="mt2-meta mt2-row__sub">
                  <span>{c.subject} ·</span>
                  {c.timesLogged > 1 ? <RepeatLoopIcon size={13} /> : null}
                  <span>logged ×{c.timesLogged}</span>
                </p>
              </div>
              <Tag className={c.studyable ? "student-tag--ready" : undefined}>
                {c.studyable ? "Ready to study" : "Being reviewed"}
              </Tag>
            </Link>
          </li>
        ))}
      </ul>
      <HowTrapClears />
    </div>
  );
}

function ClearedList({ cleared }: { cleared: Overview["concepts"] }) {
  if (cleared.length === 0) {
    return (
      <section className="mt2-empty">
        <h2 className="mt2-h2">Nothing cleared yet</h2>
        <p className="mt2-meta mt2-empty__body">
          A trap clears after two sure, correct answers on different questions,
          a week apart.
        </p>
      </section>
    );
  }
  return (
    <ul className="mt2-list">
      {cleared.map((c) => (
        <li key={c.conceptId}>
          <Link
            href={`/traps/${encodeURIComponent(c.conceptId)}`}
            className="mt2-row mt2-row--link"
          >
            <div className="mt2-row__main">
              <p className="mt2-row__title">{c.title}</p>
              <p className="mt2-meta">{c.subject}</p>
            </div>
            <span className="mt2-cleared-mark">
              <ClearedMark size={16} />
              <span className="mt2-meta">
                {formatDay((c.clearedAt ?? "").slice(0, 10))}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TestsList({
  recentMocks,
  gts,
  preview,
}: {
  recentMocks: ReadonlyArray<RecentMockRow>;
  gts: Overview["gts"];
  preview: boolean;
}) {
  if (recentMocks.length === 0 && gts.length === 0) {
    return (
      <section className="mt2-empty">
        <h2 className="mt2-h2">No tests yet</h2>
        <p className="mt2-meta mt2-empty__body">
          Take a Recall timed mock or log an external grand test to track scores
          and turn misses into revision.
        </p>
      </section>
    );
  }
  return (
    <div className="mt2-stack">
      {recentMocks.length > 0 ? (
        <section className="mt2-group" aria-labelledby="recall-mocks-h">
          <h2 id="recall-mocks-h" className="mt2-section-kicker">
            Recall timed mocks
          </h2>
          <ul className="mt2-list">
            {recentMocks.map((m) => (
              <li key={m.sessionId}>
                <Link
                  href={`/mock/review/${m.sessionId}`}
                  className="mt2-row mt2-row--link"
                >
                  <span className="mt2-row__main">
                    <span className="mt2-row__title">
                      {m.profileId === "ini-cet" ? "INI-CET" : "NEET-PG"} ·{" "}
                      {formatDay(m.submittedAt.slice(0, 10))}
                    </span>
                    <span className="mt2-meta ui-num">
                      {m.correct} right, {m.wrong} wrong, {m.skipped} skipped
                    </span>
                  </span>
                  <span className="mt2-mock-score">
                    <span className="mt2-mock-score__marks ui-num">
                      {fmtMarks(m.score)} / {fmtMarks(m.maxScore)}
                    </span>
                    <span className="mt2-mock-score__action">Review</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {gts.length > 0 ? (
        <section className="mt2-group" aria-labelledby="logged-gts-h">
          <h2 id="logged-gts-h" className="mt2-section-kicker">
            Logged grand tests
          </h2>
          <ul className="mt2-list">
            {gts.map((g) => (
              <li key={g.gtId} className="mt2-row-wrap">
                <Link
                  href={`/receipt/${g.gtId}`}
                  className="mt2-row mt2-row--link mt2-row--flex"
                >
                  <span className="mt2-row__main">
                    <span className="mt2-row__title">{g.name}</span>
                    <span className="mt2-meta">
                      {formatDay(g.takenOn)} ·{" "}
                      {g.rate === null
                        ? "No rate"
                        : `${percent(g.rate)} wrong unflagged`}
                    </span>
                  </span>
                  <span className="mt2-meta ui-num">
                    {plural(g.traps, "trap", "traps")}
                  </span>
                </Link>
                <DeleteGtControl
                  gtId={g.gtId}
                  gtName={g.name}
                  traps={g.traps}
                  preview={preview}
                  compact
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
