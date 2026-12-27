import { LinkButton } from "../ui/Button";
import type { DiagnosticComparison } from "../../lib/traps";
import { PairedComparisonBar } from "../svg/Charts";

const CONF_ROWS = [
  { key: "sure", label: "Sure at baseline" },
  { key: "unsure", label: "Unsure at baseline" },
  { key: "guess", label: "Guess at baseline" },
] as const;

export function PairedRecall({
  comparison,
}: {
  comparison: DiagnosticComparison | null;
}) {
  if (!comparison || comparison.matched === 0) {
    return (
      <p className="home-muted">
        Not enough answers in both checks to compare.
      </p>
    );
  }
  const {
    matched,
    baselineCorrect,
    recheckCorrect,
    excluded,
    byConfidence,
    sureDropped,
  } = comparison;
  const firstPct = Math.round((baselineCorrect / matched) * 100);
  const recheckPct = Math.round((recheckCorrect / matched) * 100);

  return (
    <div className="student-section">
      <div
        className="home-muted"
        style={{ display: "flex", flexDirection: "column", gap: 6 }}
      >
        <PairedComparisonBar
          firstPct={firstPct}
          recheckPct={recheckPct}
          width={160}
          height={24}
        />
        <p className="ui-num">
          <strong>
            {recheckCorrect} of {matched} right
          </strong>
          , against {baselineCorrect} at baseline.
        </p>
      </div>

      {byConfidence ? (
        <section
          className="student-section"
          aria-label="Repeat accuracy by baseline confidence"
        >
          <div className="legend" aria-hidden="true">
            <span>
              <i className="key" data-s="progress" /> Baseline
            </span>
            <span>
              <i className="key" data-s="right" /> Day-30 recheck
            </span>
          </div>
          <div className="mp-paired-bars">
            {CONF_ROWS.map(({ key, label }) => {
              const row = byConfidence[key];
              if (!row || row.total === 0) return null;
              const basePct = Math.round((row.baselineRight / row.total) * 100);
              const nowPct = Math.round((row.recheckRight / row.total) * 100);
              return (
                <div key={key} className="mp-paired-row">
                  <div className="mp-paired-row__head">
                    <span>{label}</span>
                    <span className="ui-num student-muted">
                      Baseline {row.baselineRight}/{row.total} ({basePct}%) ·
                      Day 30 {row.recheckRight}/{row.total} ({nowPct}%)
                    </span>
                  </div>
                  <div
                    className="mp-paired-track"
                    role="img"
                    aria-label={`${label}: baseline ${row.baselineRight} of ${row.total}, day 30 ${row.recheckRight} of ${row.total}`}
                  >
                    <div className="mp-paired-bar">
                      <span
                        className="mp-paired-bar__fill"
                        style={{ width: `${basePct}%` }}
                      />
                    </div>
                    <div className="mp-paired-bar">
                      <span
                        className="mp-paired-bar__fill mp-paired-bar__fill--now"
                        style={{ width: `${nowPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {sureDropped && sureDropped.length > 0 ? (
        <section
          className="student-section"
          aria-label="Dropped since baseline"
        >
          <h2 className="ui-heading">Sure at baseline, missed on day 30</h2>
          <ul className="student-list">
            {sureDropped.map((item) => (
              <li key={item.itemId} className="student-row">
                <span className="student-row__title">{item.title}</span>
              </li>
            ))}
          </ul>
          <LinkButton href="/practice?recheck=dropped" size="md">
            Practise these
          </LinkButton>
        </section>
      ) : null}

      {excluded > 0 ? (
        <p className="ui-small student-muted">
          {excluded} baseline{" "}
          {excluded === 1 ? "question isn’t" : "questions aren’t"} included
          because an answer or its exact version wasn’t available in both
          checks.
        </p>
      ) : null}
      <p className="ui-small student-muted">
        The same questions both times, and a small sample: this is not a measure
        of learning or of exam readiness.
      </p>
    </div>
  );
}
