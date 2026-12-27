"use client";

import { useMemo, useState } from "react";
import type { ActivityDay } from "../../lib/traps";
import { Chip } from "../ui/Chip";

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function levelFor(count: number): 0 | 1 | 2 | 3 {
  if (count >= 20) return 3;
  if (count >= 10) return 2;
  if (count >= 1) return 1;
  return 0;
}

function monthLabel(year: number, monthIndex: number): string {
  return new Date(Date.UTC(year, monthIndex, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function ActivityCalendar({
  days,
  today,
}: {
  days: ReadonlyArray<ActivityDay>;
  today: string;
}) {
  const [offset, setOffset] = useState<0 | -1>(0);

  const [todayYear, todayMonth] = useMemo(() => {
    const parts = today.slice(0, 10).split("-").map(Number);
    return [parts[0] || 2026, (parts[1] || 1) - 1];
  }, [today]);

  const byDay = useMemo(() => {
    const map = new Map<string, ActivityDay>();
    for (const d of days) map.set(d.day.slice(0, 10), d);
    return map;
  }, [days]);

  const viewDate = new Date(Date.UTC(todayYear, todayMonth + offset, 1));
  const year = viewDate.getUTCFullYear();
  const month = viewDate.getUTCMonth();
  const firstDow = (viewDate.getUTCDay() + 6) % 7; // Monday = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  const cells: Array<{
    key: string;
    iso?: string;
    dayNum?: number;
    count: number;
    future: boolean;
  }> = [];
  for (let i = 0; i < firstDow; i++) {
    cells.push({ key: `pad-${i}`, count: 0, future: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${year}-${pad2(month + 1)}-${pad2(d)}`;
    const rec = byDay.get(iso);
    cells.push({
      key: iso,
      iso,
      dayNum: d,
      count: rec?.answered ?? 0,
      future: iso > today.slice(0, 10),
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ key: `pad-end-${cells.length}`, count: 0, future: false });
  }

  const weeks: Array<typeof cells> = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }

  const headingText = monthLabel(year, month);

  return (
    <section className="mp-cal" aria-label="Study calendar">
      <div className="mp-cal__head">
        <h2 className="ms2-h2">{headingText}</h2>
        <div
          className="student-actions-row"
          role="group"
          aria-label="Choose month"
        >
          <Chip
            selected={offset === -1}
            showCheck={false}
            onClick={() => setOffset(-1)}
          >
            Previous month
          </Chip>
          <Chip
            selected={offset === 0}
            showCheck={false}
            onClick={() => setOffset(0)}
          >
            This month
          </Chip>
        </div>
      </div>

      <table className="mp-cal__grid">
        <caption className="sr-only">{headingText}</caption>
        <thead>
          <tr>
            {DOW.map((label) => (
              <th key={label} scope="col" className="mp-cal__dow">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, weekIdx) => (
            <tr key={`${year}-${month}-w${weekIdx}`}>
              {week.map((cell) => {
                if (!cell.iso || !cell.dayNum) {
                  return (
                    <td
                      key={cell.key}
                      className="mp-cal__cell"
                      data-empty="true"
                    />
                  );
                }
                const lvl = cell.future ? 0 : levelFor(cell.count);
                const statusText = cell.future
                  ? "upcoming"
                  : cell.count > 0
                    ? `${cell.count} answered`
                    : "none answered";
                return (
                  <td
                    key={cell.key}
                    className="mp-cal__cell ui-num"
                    data-level={lvl}
                    data-future={cell.future ? "true" : undefined}
                  >
                    <div className="mp-cal__cell-inner">
                      <span aria-hidden="true">{cell.dayNum}</span>
                      {!cell.future && cell.count > 0 ? (
                        <span className="mp-cal__count" aria-hidden="true">
                          {cell.count}
                        </span>
                      ) : null}
                      <span className="sr-only">{`${cell.iso}, ${statusText}`}</span>
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="legend" aria-hidden="true">
        <span>1–9 answered</span>
        <span>10–19 answered</span>
        <span>20+ answered</span>
      </div>
      <p className="ui-small student-muted">
        Missed days stay blank. Nothing resets.
      </p>
    </section>
  );
}
