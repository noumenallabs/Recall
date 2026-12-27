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
  const hatchId = `tw-hatch-${uid}`;
  const tableSummaryId = `tw-table-${uid}`;

  const past = activity ? activity.slice(-7) : [];
  const future = forecast.slice(0, 7);

  const pastTotal = past.reduce((s, d) => s + d.answered, 0);
  const futureTotal = future.reduce((s, d) => s + d.count, 0);
  if (pastTotal === 0 && futureTotal === 0) return null;

  const hasPast = past.length > 0;
  const labels = twoWeeksBandLabels(hasPast, future.length > 0);
  const colCount = (hasPast ? past.length : 0) + future.length;
  if (colCount === 0) return null;

  const width = 322;
  // The DONE / COMING UP labels sit in their own 26px band above the bars,
  // so a count over the tallest bar never runs into them.
  const height = 130;
  const axisY = 98;
  const maxBarH = 64;
  const capsY = 16;
  const countFloorY = 30;
  const colW = width / colCount;
  const barW = Math.min(12, Math.max(8, colW - 9));

  const maxVal = Math.max(
    1,
    ...past.map((d) => d.answered),
    ...future.map((d) => d.count),
  );

  const futureStartX = hasPast ? past.length * colW : 0;
  const futureBandW = future.length * colW;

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

  return (
    <section className="h2-card h2-tw" aria-labelledby="h2-tw-heading">
      <div className="h2-tw__head">
        <h2 id="h2-tw-heading" className="h2-section-title">
          {labels.title}
        </h2>
        <span className="h2-meta">{labels.meta}</span>
      </div>
      <div className="h2-tw__chart">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          aria-describedby={tableSummaryId}
          className="h2-tw__svg"
        >
          <defs>
            <pattern
              id={hatchId}
              width="4"
              height="4"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="4" height="4" fill="var(--trap-soft)" />
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="4"
                stroke="var(--chart-wrong)"
                strokeWidth="1.6"
              />
            </pattern>
          </defs>

          {future.length > 0 ? (
            <rect
              x={futureStartX}
              y={4}
              width={futureBandW}
              height={axisY - 4}
              fill="var(--surface-2)"
              rx={6}
            />
          ) : null}

          <line
            x1={0}
            y1={axisY}
            x2={width}
            y2={axisY}
            stroke="var(--line-strong)"
          />

          {labels.showDoneBandLabel ? (
            <text
              x={2}
              y={capsY}
              fontSize={10.5}
              fontWeight={700}
              letterSpacing="0.05em"
              fill="var(--ink-2)"
              fontFamily="var(--font-ui)"
            >
              DONE
            </text>
          ) : null}

          {labels.showComingUpBandLabel ? (
            <text
              x={futureStartX + 8}
              y={capsY}
              fontSize={10.5}
              fontWeight={700}
              letterSpacing="0.05em"
              fill="var(--ink-2)"
              fontFamily="var(--font-ui)"
            >
              COMING UP
            </text>
          ) : null}

          {past.map((d, i) => {
            const cx = (i + 0.5) * colW;
            const meta = dayMeta(d.day);
            const isToday = d.day === today;
            const wrong = Math.max(0, d.answered - d.correct);
            const totalH =
              d.answered > 0 ? Math.max(4, (d.answered / maxVal) * maxBarH) : 0;
            const rightH =
              d.answered > 0 ? (d.correct / d.answered) * totalH : 0;
            const wrongH = d.answered > 0 ? totalH - rightH : 0;
            const topY = axisY - totalH;

            return (
              <g key={`p-${d.day}`}>
                {d.answered === 0 ? (
                  <rect
                    x={cx - 2}
                    y={axisY - 2}
                    width={4}
                    height={2}
                    fill="var(--line)"
                  />
                ) : (
                  <>
                    {rightH > 0 ? (
                      <rect
                        x={cx - barW / 2}
                        y={axisY - rightH}
                        width={barW}
                        height={rightH}
                        fill="var(--chart-right)"
                        rx={1.5}
                      />
                    ) : null}
                    {wrong > 0 && wrongH > 0 ? (
                      <rect
                        x={cx - barW / 2}
                        y={topY}
                        width={barW}
                        height={wrongH}
                        fill={`url(#${hatchId})`}
                        stroke="var(--chart-wrong)"
                        strokeWidth={1}
                        rx={1.5}
                      />
                    ) : null}
                    <text
                      x={cx}
                      y={Math.max(countFloorY, topY - 5)}
                      textAnchor="middle"
                      fontSize={11.5}
                      fontWeight={700}
                      fill="var(--ink)"
                      fontFamily="var(--font-serif)"
                      style={{
                        fontVariantNumeric: "tabular-nums",
                        fontOpticalSizing: "auto",
                      }}
                    >
                      {d.answered}
                    </text>
                  </>
                )}
                <text
                  x={cx}
                  y={axisY + 15}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={isToday ? 700 : 500}
                  fill={isToday ? "var(--ink)" : "var(--ink-3)"}
                  fontFamily="var(--font-ui)"
                >
                  {isToday ? meta.shortDay : meta.initial}
                </text>
                <text
                  x={cx}
                  y={axisY + 28}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={isToday ? 700 : 400}
                  fill={isToday ? "var(--ink)" : "var(--ink-3)"}
                  fontFamily="var(--font-ui)"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {meta.num}
                </text>
              </g>
            );
          })}

          {future.map((d, idx) => {
            const i = (hasPast ? past.length : 0) + idx;
            const cx = (i + 0.5) * colW;
            const meta = dayMeta(d.day);
            const barH =
              d.count > 0 ? Math.max(4, (d.count / maxVal) * maxBarH) : 0;
            const topY = axisY - barH;

            return (
              <g key={`f-${d.day}`}>
                {d.count === 0 ? (
                  <rect
                    x={cx - 2}
                    y={axisY - 2}
                    width={4}
                    height={2}
                    fill="var(--line)"
                  />
                ) : (
                  <>
                    <rect
                      x={cx - barW / 2}
                      y={topY}
                      width={barW}
                      height={barH}
                      fill="var(--chart-hold)"
                      rx={1.5}
                    />
                    <text
                      x={cx}
                      y={Math.max(countFloorY, topY - 5)}
                      textAnchor="middle"
                      fontSize={11.5}
                      fontWeight={700}
                      fill="var(--accent)"
                      fontFamily="var(--font-serif)"
                      style={{
                        fontVariantNumeric: "tabular-nums",
                        fontOpticalSizing: "auto",
                      }}
                    >
                      {d.count}
                    </text>
                  </>
                )}
                <text
                  x={cx}
                  y={axisY + 15}
                  textAnchor="middle"
                  fontSize={10.5}
                  fontWeight={500}
                  fill="var(--ink-3)"
                  fontFamily="var(--font-ui)"
                >
                  {meta.initial}
                </text>
                <text
                  x={cx}
                  y={axisY + 28}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill="var(--ink-3)"
                  fontFamily="var(--font-ui)"
                  style={{ fontVariantNumeric: "tabular-nums" }}
                >
                  {meta.num}
                </text>
              </g>
            );
          })}
        </svg>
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
