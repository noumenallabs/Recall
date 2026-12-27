"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { RegisterRow } from "../../../lib/traps";
import { SubjectMark } from "../../ui/SubjectMark";
import { layoutSubjectTreemap, pickLabel, REF_H, REF_W } from "./treemapLayout";

/**
 * Squarified treemap of the released question bank by subject.
 * Area is proportional to total questions; subjects with a review due in the next 7 days
 * (`slipping` > 0) get --accent-soft fill and a small --pen ring in the bottom-right corner.
 * Container dimensions are observed via ResizeObserver so labels fit the rendered tile width
 * and tiny sliver subjects roll into a compact overflow pill linking to /bank.
 */
export function SubjectTreemap({ rows }: { rows: RegisterRow[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: REF_W, height: REF_H });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = (w: number, h: number) => {
      if (w > 0 && h > 0) {
        setSize((prev) =>
          Math.abs(prev.width - w) < 0.5 && Math.abs(prev.height - h) < 0.5
            ? prev
            : { width: w, height: h },
        );
      }
    };
    const rect = el.getBoundingClientRect();
    update(rect.width, rect.height);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      update(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const nonEmpty = rows.filter((r) => r.total > 0);
  if (nonEmpty.length === 0) return null;

  const { rects, overflow } = layoutSubjectTreemap(
    nonEmpty,
    size.width,
    size.height,
  );
  const totalQuestions = nonEmpty.reduce((s, r) => s + r.total, 0);
  const dueSubjects = nonEmpty.filter((r) => r.slipping > 0).length;
  const overflowTitle = overflow
    .map((r) => `${r.subject} (${r.total.toLocaleString("en-IN")})`)
    .join(", ");
  const overflowDue = overflow.filter((r) => r.slipping > 0).length;

  return (
    <div className="h2-treemap-wrap">
      <div
        ref={containerRef}
        className="h2-treemap"
        role="list"
        aria-label={`Question bank by subject: ${totalQuestions.toLocaleString("en-IN")} questions across ${nonEmpty.length} subjects${dueSubjects > 0 ? `, ${dueSubjects} with reviews due this week` : ""}`}
      >
        {rects.map((rect) => {
          const row = rect.data!;
          const hasDue = row.slipping > 0;
          const label = pickLabel(row.subject, rect.width, rect.height);
          // The link's name comes from its own text, so the visible label is always part of it.
          // Screen readers also hear the full subject name when a compact label is shown.
          const spoken = [
            label && label.text !== row.subject ? row.subject : null,
            `${row.total.toLocaleString("en-IN")} questions`,
            hasDue ? `${row.slipping} due for review this week` : null,
          ]
            .filter(Boolean)
            .join(", ");
          const leftPct = (rect.x / size.width) * 100;
          const topPct = (rect.y / size.height) * 100;
          const widthPct = (rect.width / size.width) * 100;
          const heightPct = (rect.height / size.height) * 100;

          return (
            <div
              key={row.subject}
              role="listitem"
              className="h2-treemap__slot"
              style={{
                left: `${leftPct.toFixed(4)}%`,
                top: `${topPct.toFixed(4)}%`,
                width: `${widthPct.toFixed(4)}%`,
                height: `${heightPct.toFixed(4)}%`,
              }}
            >
              <Link
                href={`/bank/${encodeURIComponent(row.subject)}`}
                className="h2-treemap__link"
                title={`${row.subject}: ${row.total.toLocaleString("en-IN")} questions`}
              >
                <span
                  className={`h2-treemap__tile${hasDue ? " h2-treemap__tile--due" : ""}`}
                >
                  <SubjectMark
                    subject={row.subject}
                    size={18}
                    className="h2-treemap__mark"
                  />
                  {label ? (
                    <span
                      className={`h2-treemap__name${label.small ? " h2-treemap__name--sm" : ""}`}
                    >
                      {label.text}
                    </span>
                  ) : null}
                  {label ? (
                    <span
                      className="h2-treemap__count ui-num"
                      aria-hidden="true"
                    >
                      {row.total.toLocaleString("en-IN")}
                    </span>
                  ) : null}
                  {hasDue ? (
                    <span className="h2-treemap__dot" aria-hidden="true" />
                  ) : null}
                  {label ? null : (
                    <span className="sr-only">{row.subject}</span>
                  )}
                  {spoken ? (
                    <span className="sr-only">{`, ${spoken}`}</span>
                  ) : null}
                </span>
              </Link>
            </div>
          );
        })}
      </div>
      <div className="h2-treemap__footer">
        <span className="h2-treemap__legend-item" aria-hidden="true">
          <span className="h2-treemap__legend-dot" />
          review due this week
        </span>
        {overflow.length > 0 ? (
          <Link
            href="/bank"
            className="h2-treemap__overflow"
            title={overflowTitle}
          >
            +{overflow.length} more{" "}
            {overflow.length === 1 ? "subject" : "subjects"}
            <span className="sr-only">
              {`: ${overflowTitle}${overflowDue > 0 ? `, ${overflowDue} with reviews due this week` : ""}`}
            </span>
          </Link>
        ) : null}
      </div>
    </div>
  );
}
