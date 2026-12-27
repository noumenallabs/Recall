"use client";

import { useId } from "react";
import type { ActivityDay } from "../../../lib/traps";
import { twoWeeksBandLabels } from "./twoWeeksLayout";

export type ForecastDay = { day: string; count: number };

function dayMeta(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  const shortDay = d.toLocaleDateString("en-IN", {
    weekday: "short",
    timeZone: "UTC",
  });
  const fullDay = d.toLocaleDateString("en-IN", {
    weekday: "long",
    timeZone: "UTC",
  });
  const tableDay = d.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const num = d.getUTCDate();
  return { initial: shortDay.slice(0, 1), shortDay, fullDay, tableDay, num };
}

/**
 * 14-column timeline for Home:
 * - Left 7 columns: past 7 days answered (stacked Right + Wrong hatch).
 * - Right 7 columns: next 7 days scheduled for review on a --surface-2 band.
 * If activity is null, renders the future half alone.
 * If both halves are all zero, returns null so Today shows BlueprintEmptyPreview.
 */
export function TwoWeeks({
  activity,
  forecast,
  today,
}: {
  activity: ActivityDay[] | null;
  forecast: ForecastDay[];
  today: string;
}) {
  const uid = useId().replace(/:/g, "");
  const tableSummaryId = `tw-table-${uid}`;

  const past = activity ? activity.slice(-7) : [];
  const future = forecast.slice(0, 7);

  const pastTotal = past.reduce((s, d) => s + d.answered, 0);
  const futureTotal = future.reduce((s, d) => s + d.count, 0);
  if (pastTotal === 0 && futureTotal === 0) return null;

  const hasPast = past.length > 0;
  const hasFuture = future.length > 0;
  const labels = twoWeeksBandLabels(hasPast, hasFuture);
  const colCount = (hasPast ? past.length : 0) + future.length;
  if (colCount === 0) return null;

  const maxBarH = 64;
  const maxVal = Math.max(
    1,
    ...past.map((d) => d.answered),
    ...future.map((d) => d.count),
  );

  // Build concise summary aria-label referencing the full data table below
  const pastSummary = hasPast
    ? (() => {
        const todayEntry = past.find((d) => d.day === today);
        if (todayEntry && todayEntry.answered > 0) {
          return `Last 7 days: ${todayEntry.answered} answered today, ${todayEntry.correct} right (${pastTotal} total).`;
        }
        return `Last 7 days: ${pastTotal} answered.`;
      })()
    : "";
  const futureSummary =
    futureTotal > 0
      ? `Next 7 days: ${futureTotal} due for review.`
      : "Next 7 days: none scheduled.";
  const ariaLabel = [
    pastSummary,
    futureSummary,
    "Complete daily counts are in the table below.",
  ]
    .filter(Boolean)
    .join(" ");

  const isWideTwoBand = hasPast && hasFuture;

  return (
    <section className="h2-card h2-tw" aria-labelledby="h2-tw-heading">
      <div className="h2-tw__head">
        <h2 id="h2-tw-heading" className="h2-section-title">
          {labels.title}
        </h2>
        <span className="h2-meta">{labels.meta}</span>
      </div>
      <div className="h2-tw__chart">
        <div
          className={`h2-tw__bands${isWideTwoBand ? " h2-tw__bands--two" : ""}`}
          role="img"
          aria-label={ariaLabel}
          aria-describedby={tableSummaryId}
        >
          {hasPast ? (
            <div
              className="h2-tw__band h2-tw__band--past"
              data-cols={past.length}
              aria-hidden="true"
            >
              {labels.showDoneBandLabel ? (
                <div className="h2-tw__band-label">DONE</div>
              ) : null}
              <div className="h2-tw__cols" data-cols={past.length}>
                {past.map((d) => {
                  const meta = dayMeta(d.day);
                  const isToday = d.day === today;
                  const wrong = Math.max(0, d.answered - d.correct);
                  const totalH =
                    d.answered > 0
                      ? Math.max(4, Math.round((d.answered / maxVal) * maxBarH))
                      : 0;
                  const rightH =
                    d.answered > 0 && d.correct > 0
                      ? Math.max(
                          2,
                          Math.round((d.correct / d.answered) * totalH),
                        )
                      : 0;
                  const wrongH =
                    d.answered > 0 && wrong > 0
                      ? Math.max(2, totalH - rightH)
                      : 0;

                  return (
                    <div key={`p-${d.day}`} className="h2-tw__col">
                      <div className="h2-tw__plot">
                        {d.answered === 0 ? (
                          <span className="h2-tw__zero" />
                        ) : (
                          <>
                            <span className="h2-tw__count h2-tw__count--past ui-num">
                              {d.answered}
                            </span>
                            <div className="h2-tw__bars">
                              {wrong > 0 && wrongH > 0 ? (
                                <span
                                  className="h2-tw__bar h2-tw__bar--wrong"
                                  style={{ height: `${wrongH}px` }}
                                />
                              ) : null}
                              {rightH > 0 ? (
                                <span
                                  className="h2-tw__bar h2-tw__bar--right"
                                  style={{ height: `${rightH}px` }}
                                />
                              ) : null}
                            </div>
                          </>
                        )}
                      </div>
                      <div
                        className={`h2-tw__axis${isToday ? " h2-tw__axis--today" : ""}`}
                      >
                        <span className="h2-tw__day">
                          {isToday ? meta.shortDay : meta.initial}
                        </span>
                        <span className="h2-tw__date ui-num">{meta.num}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {hasFuture ? (
            <div
              className="h2-tw__band h2-tw__band--future"
              data-cols={future.length}
              aria-hidden="true"
            >
              {labels.showComingUpBandLabel ? (
                <div className="h2-tw__band-label">COMING UP</div>
              ) : null}
              <div className="h2-tw__cols" data-cols={future.length}>
                {future.map((d) => {
                  const meta = dayMeta(d.day);
                  const barH =
                    d.count > 0
                      ? Math.max(4, Math.round((d.count / maxVal) * maxBarH))
                      : 0;

                  return (
                    <div key={`f-${d.day}`} className="h2-tw__col">
                      <div className="h2-tw__plot">
                        {d.count === 0 ? (
                          <span className="h2-tw__zero" />
                        ) : (
                          <>
                            <span className="h2-tw__count h2-tw__count--future ui-num">
                              {d.count}
                            </span>
                            <div className="h2-tw__bars">
                              <span
                                className="h2-tw__bar h2-tw__bar--due"
                                style={{ height: `${barH}px` }}
                              />
                            </div>
                          </>
                        )}
                      </div>
                      <div className="h2-tw__axis">
                        <span className="h2-tw__day">{meta.initial}</span>
                        <span className="h2-tw__date ui-num">{meta.num}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <div className="h2-tw__legend" aria-hidden="true">
        {hasPast ? (
          <>
            <span className="h2-tw__key">
              <span className="h2-tw__swatch h2-tw__swatch--right" />
              Right
            </span>
            <span className="h2-tw__key">
              <span className="h2-tw__swatch h2-tw__swatch--wrong" />
              Wrong
            </span>
          </>
        ) : null}
        <span className="h2-tw__key">
          <span className="h2-tw__swatch h2-tw__swatch--due" />
          Due for review
        </span>
      </div>
      <details className="chart-table h2-tw__table">
        <summary id={tableSummaryId}>Show as table</summary>
        {hasPast ? (
          <table>
            <caption className="sr-only">Last 7 days answered</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Answered</th>
                <th scope="col">Right</th>
                <th scope="col">Wrong</th>
              </tr>
            </thead>
            <tbody>
              {past.map((d) => {
                const wrong = Math.max(0, d.answered - d.correct);
                return (
                  <tr key={`tp-${d.day}`}>
                    <th scope="row">
                      {dayMeta(d.day).tableDay}
                      {d.day === today ? " (Today)" : ""}
                    </th>
                    <td>{d.answered.toLocaleString("en-IN")}</td>
                    <td>{d.correct.toLocaleString("en-IN")}</td>
                    <td>{wrong.toLocaleString("en-IN")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
        {future.length > 0 ? (
          <table>
            <caption className="sr-only">Next 7 days due for review</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Due for review</th>
              </tr>
            </thead>
            <tbody>
              {future.map((d) => (
                <tr key={`tf-${d.day}`}>
                  <th scope="row">{dayMeta(d.day).tableDay}</th>
                  <td>{d.count.toLocaleString("en-IN")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </details>
    </section>
  );
}
