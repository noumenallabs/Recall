"use client";

import { useEffect, useRef } from "react";
import { Button } from "../ui/Button";
import { SelectField } from "../ui/Field";
import { Tag } from "../ui/Chip";
import { useAnnouncer } from "../ui/LiveRegion";
import type { MatchedImportRow } from "../../lib/bulk-import";
import type { Subject } from "../../lib/traps";

export type RowSaveState = "idle" | "saving" | "saved" | "failed";

export type BulkImportReviewProps = {
  rows: MatchedImportRow[];
  subjects: readonly Subject[];
  mode: "gt" | "anki";
  saving: boolean;
  truncatedInfo?: { shown: number; total: number } | null;
  rowStatus?: Record<string, { state: RowSaveState; error?: string | null }>;
  confirmLabel?: string;
  onChangeRow: (id: string, patch: Partial<MatchedImportRow>) => void;
  onToggleAll: (selected: boolean) => void;
  onConfirm: () => void;
  onRetryFailed?: () => void;
  onCancel: () => void;
};

const NOT_LISTED_VALUE = "__not_listed__";

function confidenceLabel(c: MatchedImportRow["confidence"]): string {
  if (c === "high") return "Matched";
  if (c === "medium") return "Check match";
  if (c === "low") return "Low confidence";
  return "Unmatched";
}

export function BulkImportReview({
  rows,
  subjects,
  mode,
  saving,
  truncatedInfo = null,
  rowStatus = {},
  confirmLabel,
  onChangeRow,
  onToggleAll,
  onConfirm,
  onRetryFailed,
  onCancel,
}: BulkImportReviewProps) {
  const { announceAssertive, announcePolite } = useAnnouncer();
  const selectedRows = rows.filter((r) => r.selected);
  const readyRows = selectedRows.filter(
    (r) => r.conceptId !== null || r.notListedSubject !== null,
  );
  const unresolvedSelected = selectedRows.length - readyRows.length;
  const matchedCount = rows.filter((r) => r.conceptId !== null).length;
  const failedCount = rows.filter(
    (r) => rowStatus[r.id]?.state === "failed",
  ).length;
  const savedCount = rows.filter(
    (r) => rowStatus[r.id]?.state === "saved",
  ).length;
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const prevSavingRef = useRef(saving);

  useEffect(() => {
    if (unresolvedSelected <= 0) return;
    announceAssertive(
      `Pick a concept or subject for the ${unresolvedSelected} ${
        unresolvedSelected === 1
          ? "unmatched selected row"
          : "unmatched selected rows"
      }, or deselect ${unresolvedSelected === 1 ? "it" : "them"}.`,
    );
  }, [unresolvedSelected, announceAssertive]);

  useEffect(() => {
    const wasSaving = prevSavingRef.current;
    prevSavingRef.current = saving;
    if (!wasSaving && saving) {
      announcePolite(
        `Saving ${readyRows.length} ${readyRows.length === 1 ? "trap" : "traps"}…`,
      );
      return;
    }
    if (wasSaving && !saving) {
      // When failedCount > 0, the visible role="alert" summary banner announces the failure.
      if (failedCount === 0 && savedCount > 0) {
        announcePolite(
          `Saved ${savedCount} ${savedCount === 1 ? "trap" : "traps"}.`,
        );
      }
    }
  }, [saving, readyRows.length, savedCount, failedCount, announcePolite]);

  const ctaText =
    confirmLabel ??
    `Save ${readyRows.length} ${readyRows.length === 1 ? "trap" : "traps"}`;

  return (
    <section
      className="rd-bulk-review"
      aria-label="Review imported traps before saving"
    >
      <div className="rd-bulk-review__head">
        <div>
          <p className="rd-bulk-review__title">
            Review before saving ({rows.length}{" "}
            {rows.length === 1 ? "row" : "rows"})
          </p>
          <p className="ui-small student-muted" style={{ margin: 0 }}>
            {selectedRows.length} selected · {matchedCount} matched
            {unresolvedSelected > 0
              ? ` · ${unresolvedSelected} need a subject`
              : ""}
          </p>
        </div>
        <div className="rd-bulk-review__head-actions">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => onToggleAll(!allSelected)}
          >
            {allSelected ? "Deselect all" : "Select all"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={onCancel}
          >
            Start over
          </Button>
        </div>
      </div>

      {truncatedInfo ? (
        <p className="student-notice" role="status">
          Showing the first {truncatedInfo.shown} of {truncatedInfo.total} rows
          to stay within the batch limit.
        </p>
      ) : null}

      {failedCount > 0 ? (
        <div className="rd-bulk-review__alert" role="alert">
          <p className="student-error" style={{ margin: 0 }}>
            Saved {savedCount} of {savedCount + failedCount}. {failedCount}{" "}
            {failedCount === 1 ? "row failed" : "rows failed"} — retry uses the
            same request key so nothing duplicates.
          </p>
          {onRetryFailed ? (
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={onRetryFailed}
            >
              Retry {failedCount} failed
            </Button>
          ) : null}
        </div>
      ) : null}

      <ol className="rd-bulk-list">
        {rows.map((row) => {
          const st = rowStatus[row.id];
          const isSaved = st?.state === "saved";
          const isFailed = st?.state === "failed";
          const isSaving = st?.state === "saving";
          const selectVal = row.conceptId ?? NOT_LISTED_VALUE;
          const needsSubject =
            row.selected && row.conceptId === null && !row.notListedSubject;

          return (
            <li
              key={row.id}
              className={`rd-bulk-item${!row.selected ? " rd-bulk-item--muted" : ""}${needsSubject ? " rd-bulk-item--warn" : ""}`}
            >
              <div className="rd-bulk-item__top">
                <label className="rd-bulk-check">
                  <input
                    type="checkbox"
                    checked={row.selected}
                    disabled={saving || isSaved}
                    onChange={(e) =>
                      onChangeRow(row.id, { selected: e.target.checked })
                    }
                  />
                  <span className="rd-bulk-item__raw">{row.rawText}</span>
                </label>
                <span
                  className={`rd-bulk-badge rd-bulk-badge--${row.confidence}`}
                >
                  {confidenceLabel(row.confidence)}
                </span>
              </div>

              {mode === "anki" && row.backText ? (
                <p className="ui-small student-muted rd-bulk-item__snippet">
                  {row.backText.length > 140
                    ? `${row.backText.slice(0, 140)}…`
                    : row.backText}
                </p>
              ) : null}

              <div className="rd-bulk-item__meta">
                {row.questionNo ? <Tag>Q {row.questionNo}</Tag> : null}
                {row.keyDisputed ? <Tag>Key looks wrong</Tag> : null}
                {row.source === "released" ? <Tag>Released catalog</Tag> : null}
                {mode === "anki" && row.reviewMeta?.reps ? (
                  <Tag>
                    {row.reviewMeta.reps}{" "}
                    {row.reviewMeta.reps === 1 ? "review" : "reviews"}
                  </Tag>
                ) : null}
                {mode === "anki" && row.reviewMeta?.lapses ? (
                  <Tag>
                    {row.reviewMeta.lapses}{" "}
                    {row.reviewMeta.lapses === 1 ? "lapse" : "lapses"}
                  </Tag>
                ) : null}
                {mode === "anki" && row.reviewMeta?.intervalDays ? (
                  <Tag>Interval {row.reviewMeta.intervalDays}d</Tag>
                ) : null}
              </div>

              <div className="rd-bulk-item__controls">
                <label className="rd-bulk-field">
                  <span className="ui-small student-muted">Recall concept</span>
                  <select
                    className="rd-bulk-select"
                    value={selectVal}
                    disabled={saving || isSaved || !row.selected}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === NOT_LISTED_VALUE) {
                        onChangeRow(row.id, { conceptId: null });
                      } else {
                        onChangeRow(row.id, {
                          conceptId: val,
                          notListedSubject: null,
                        });
                      }
                    }}
                  >
                    {row.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.t} ({c.s})
                      </option>
                    ))}
                    <option value={NOT_LISTED_VALUE}>
                      Not listed — log by subject
                    </option>
                  </select>
                </label>

                {row.conceptId === null ? (
                  <SelectField
                    id={`bulk-subject-${row.id}`}
                    label="Subject"
                    className="rd-bulk-field rd-bulk-field--select"
                    value={row.notListedSubject ?? ""}
                    disabled={saving || isSaved || !row.selected}
                    required={row.selected}
                    error={
                      needsSubject
                        ? "Choose a subject or deselect this row."
                        : undefined
                    }
                    onChange={(e) =>
                      onChangeRow(row.id, {
                        notListedSubject: e.target.value || null,
                      })
                    }
                  >
                    <option value="">Choose a subject</option>
                    {subjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </SelectField>
                ) : null}
              </div>

              {isSaving ? (
                <p className="ui-small student-muted" style={{ margin: 0 }}>
                  Saving…
                </p>
              ) : null}
              {isSaved ? (
                <p className="ui-small rd-bulk-ok" style={{ margin: 0 }}>
                  Saved
                </p>
              ) : null}
              {isFailed ? (
                <p className="ui-small student-error" style={{ margin: 0 }}>
                  Not saved: {st?.error || "Try again."}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>

      <div className="rd-bulk-review__footer">
        {unresolvedSelected > 0 ? (
          <p className="ui-small student-error" style={{ margin: 0 }}>
            Pick a concept or subject for the {unresolvedSelected}{" "}
            {unresolvedSelected === 1
              ? "unmatched selected row"
              : "unmatched selected rows"}
            , or deselect {unresolvedSelected === 1 ? "it" : "them"}.
          </p>
        ) : null}
        <Button
          type="button"
          size="lg"
          className="student-cta"
          disabled={saving || readyRows.length === 0 || unresolvedSelected > 0}
          loading={saving}
          onClick={onConfirm}
        >
          {ctaText}
        </Button>
      </div>
    </section>
  );
}
