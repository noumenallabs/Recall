'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {Search} from 'lucide-react';
import {Button} from '../ui/Button';
import {SelectField} from '../ui/Field';
import {Tag} from '../ui/Chip';
import {useAnnouncer} from '../ui/LiveRegion';
import {MAX_IMPORT_ROWS, type MatchedImportRow} from '../../lib/bulk-import';
import type {Subject} from '../../lib/traps';

export type RowSaveState = 'idle' | 'saving' | 'saved' | 'failed';

export type BulkImportBatchProgress = {
  batchIndex: number;
  totalBatches: number;
  savedSoFar: number;
  totalRows: number;
};

export type BulkImportReviewProps = {
  rows: MatchedImportRow[];
  subjects: readonly Subject[];
  mode: 'gt' | 'anki';
  saving: boolean;
  deckName?: string;
  truncatedInfo?: {shown: number; total: number} | null;
  rowStatus?: Record<string, {state: RowSaveState; error?: string | null}>;
  confirmLabel?: string;
  preserveSchedule?: boolean;
  onPreserveScheduleChange?: (next: boolean) => void;
  saveBackAsNote?: boolean;
  onSaveBackAsNoteChange?: (next: boolean) => void;
  batchProgress?: BulkImportBatchProgress | null;
  onChangeRow: (id: string, patch: Partial<MatchedImportRow>) => void;
  onToggleAll: (selected: boolean) => void;
  onConfirm: () => void;
  onRetryFailed?: () => void;
  onCancel: () => void;
};

const NOT_LISTED_VALUE = '__not_listed__';
const PAGE_SIZE = MAX_IMPORT_ROWS;

function confidenceLabel(c: MatchedImportRow['confidence']): string {
  if (c === 'high') return 'Matched';
  if (c === 'medium') return 'Check match';
  if (c === 'low') return 'Low confidence';
  return 'Unmatched';
}

function resolveRowSubject(row: MatchedImportRow): string | null {
  if (row.conceptId) {
    const hit = row.candidates.find((c) => c.id === row.conceptId);
    if (hit?.s) return hit.s;
  }
  return row.notListedSubject ?? row.subjectHint ?? null;
}

export function BulkImportReview({
  rows,
  subjects,
  mode,
  saving,
  deckName,
  truncatedInfo = null,
  rowStatus = {},
  confirmLabel,
  preserveSchedule = true,
  onPreserveScheduleChange,
  saveBackAsNote = true,
  onSaveBackAsNoteChange,
  batchProgress = null,
  onChangeRow,
  onToggleAll,
  onConfirm,
  onRetryFailed,
  onCancel,
}: BulkImportReviewProps) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const selectedRows = rows.filter((r) => r.selected);
  const readyRows = selectedRows.filter((r) => r.conceptId !== null || r.notListedSubject !== null);
  const unresolvedSelected = selectedRows.length - readyRows.length;
  const matchedCount = rows.filter((r) => r.conceptId !== null).length;
  const failedCount = rows.filter((r) => rowStatus[r.id]?.state === 'failed').length;
  const savedCount = rows.filter((r) => rowStatus[r.id]?.state === 'saved').length;
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const subjectCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of rows) {
      const subj = resolveRowSubject(row);
      if (subj) {
        map.set(subj, (map.get(subj) ?? 0) + 1);
      }
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [rows]);

  const filteredRows = useMemo(() => {
    if (mode !== 'anki') return rows;
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (subjectFilter !== 'all') {
        const subj = resolveRowSubject(row);
        if (subj !== subjectFilter) return false;
      }
      if (!q) return true;
      if (row.rawText.toLowerCase().includes(q)) return true;
      if (row.backText && row.backText.toLowerCase().includes(q)) return true;
      if (row.tags.some((t) => t.toLowerCase().includes(q))) return true;
      if (row.candidates.some((c) => c.t.toLowerCase().includes(q) || c.s.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [mode, rows, subjectFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageStartIdx = (currentPage - 1) * PAGE_SIZE;
  const pageEndIdx = Math.min(pageStartIdx + PAGE_SIZE, filteredRows.length);
  const visibleRows = useMemo(
    () => (filteredRows.length > PAGE_SIZE ? filteredRows.slice(pageStartIdx, pageEndIdx) : filteredRows),
    [filteredRows, pageStartIdx, pageEndIdx],
  );

  const totalBatches = Math.max(1, Math.ceil(readyRows.length / MAX_IMPORT_ROWS));
  const prevSavingRef = useRef(saving);

  useEffect(() => {
    if (unresolvedSelected <= 0) return;
    announceAssertive(
      `Pick a concept or subject for the ${unresolvedSelected} ${
        unresolvedSelected === 1 ? 'unmatched selected row' : 'unmatched selected rows'
      }, or deselect ${unresolvedSelected === 1 ? 'it' : 'them'}.`,
    );
  }, [unresolvedSelected, announceAssertive]);

  useEffect(() => {
    const wasSaving = prevSavingRef.current;
    prevSavingRef.current = saving;
    if (!wasSaving && saving) {
      announcePolite(`Saving ${readyRows.length} ${readyRows.length === 1 ? 'trap' : 'traps'}…`);
      return;
    }
    if (wasSaving && !saving) {
      // When failedCount > 0, the visible role="alert" summary banner announces the failure.
      if (failedCount === 0 && savedCount > 0) {
        announcePolite(`Saved ${savedCount} ${savedCount === 1 ? 'trap' : 'traps'}.`);
      }
    }
  }, [saving, readyRows.length, savedCount, failedCount, announcePolite]);

  const defaultCtaText =
    totalBatches > 1
      ? `Save ${readyRows.length} traps in ${totalBatches} batches`
      : `Save ${readyRows.length} ${readyRows.length === 1 ? 'trap' : 'traps'}`;
  const ctaText =
    saving && batchProgress && batchProgress.totalBatches > 1
      ? `Saving batch ${batchProgress.batchIndex} of ${batchProgress.totalBatches}…`
      : (confirmLabel ?? defaultCtaText);

  return (
    <section className="rd-bulk-review" aria-label="Review imported traps before saving">
      {mode === 'anki' ? (
        <div className="rd-bulk-controls">
          {deckName ? (
            <p className="ui-small student-muted rd-bulk-controls__deck">
              {deckName} · {rows.length} {rows.length === 1 ? 'card' : 'cards'} found
              {subjectCounts.length > 0
                ? ` across ${subjectCounts.length} ${subjectCounts.length === 1 ? 'subject' : 'subjects'}`
                : ''}
            </p>
          ) : null}

          <div className="rd-bulk-toggles" role="group" aria-label="Anki import preservation options">
            <label className="rd-bulk-toggle ui-tactile">
              <input
                type="checkbox"
                className="rd-set-anki-checkbox"
                checked={preserveSchedule}
                disabled={saving}
                onChange={(e) => onPreserveScheduleChange?.(e.target.checked)}
              />
              <span>Keep Anki review intervals</span>
            </label>
            <label className="rd-bulk-toggle ui-tactile">
              <input
                type="checkbox"
                className="rd-set-anki-checkbox"
                checked={saveBackAsNote}
                disabled={saving}
                onChange={(e) => onSaveBackAsNoteChange?.(e.target.checked)}
              />
              <span>Save card backs as personal notes</span>
            </label>
          </div>

          <div className="rd-bulk-filters">
            <select
              aria-label="Filter by subject"
              className="rd-bulk-filter-select"
              value={subjectFilter}
              disabled={saving}
              onChange={(e) => {
                setSubjectFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All subjects ({rows.length})</option>
              {subjectCounts.map(([subj, count]) => (
                <option key={subj} value={subj}>
                  {subj} ({count})
                </option>
              ))}
            </select>

            <div className="rd-bulk-search">
              <Search className="rd-bulk-search__icon" size={16} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search cards, concepts, or tags"
                className="rd-bulk-search__input"
                placeholder="Search cards, concepts, or tags…"
                value={searchQuery}
                disabled={saving}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      <div className="rd-bulk-review__head">
        <div>
          <p className="rd-bulk-review__title">
            Review before saving{' '}
            <span className="rd-bulk-review__range">
              {filteredRows.length > PAGE_SIZE
                ? `(Showing ${pageStartIdx + 1}–${pageEndIdx} of ${filteredRows.length})`
                : `(${filteredRows.length} ${filteredRows.length === 1 ? 'row' : 'rows'})`}
            </span>
          </p>
          <p className="ui-small student-muted rd-bulk-review__sub">
            {selectedRows.length} selected · {matchedCount} matched
            {unresolvedSelected > 0 ? ` · ${unresolvedSelected} need a subject` : ''}
          </p>
        </div>
        <div className="rd-bulk-review__head-actions">
          <Button
            type="button"
            variant="ghost"
            disabled={saving}
            onClick={() => onToggleAll(!allSelected)}
          >
            {allSelected ? 'Deselect all' : 'Select all'}
          </Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={onCancel}>
            Start over
          </Button>
        </div>
      </div>

      {truncatedInfo ? (
        <p className="student-notice" role="status">
          Showing the first {truncatedInfo.shown} of {truncatedInfo.total} rows to stay within the import limit.
        </p>
      ) : null}

      {failedCount > 0 ? (
        <div className="rd-bulk-review__alert" role="alert">
          <p className="student-error">
            Saved {savedCount} of {savedCount + failedCount}. {failedCount}{' '}
            {failedCount === 1 ? 'row failed' : 'rows failed'} — retry uses the same request key so nothing duplicates.
          </p>
          {onRetryFailed ? (
            <Button type="button" variant="secondary" disabled={saving} onClick={onRetryFailed}>
              Retry {failedCount} failed
            </Button>
          ) : null}
        </div>
      ) : null}

      {visibleRows.length === 0 ? (
        <p className="ui-small student-muted rd-bulk-note">
          No cards match your current subject or search filter.
        </p>
      ) : (
        <ol className="rd-bulk-list">
          {visibleRows.map((row) => {
            const st = rowStatus[row.id];
            const isSaved = st?.state === 'saved';
            const isFailed = st?.state === 'failed';
            const isSaving = st?.state === 'saving';
            const selectVal = row.conceptId ?? NOT_LISTED_VALUE;
            const needsSubject = row.selected && row.conceptId === null && !row.notListedSubject;
            const rowSubject = resolveRowSubject(row);

            return (
              <li
                key={row.id}
                className={`rd-bulk-item${!row.selected ? ' rd-bulk-item--muted' : ''}${needsSubject ? ' rd-bulk-item--warn' : ''}`}
              >
                <div className="rd-bulk-item__top">
                  <label className="rd-bulk-check">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      disabled={saving || isSaved}
                      onChange={(e) => onChangeRow(row.id, {selected: e.target.checked})}
                    />
                    <span className="rd-bulk-item__raw">{row.rawText}</span>
                  </label>
                  <span className={`rd-bulk-badge rd-bulk-badge--${row.confidence}`}>
                    {confidenceLabel(row.confidence)}
                  </span>
                </div>

                {mode === 'anki' && row.backText ? (
                  <p className="ui-small student-muted rd-bulk-item__snippet">
                    {row.backText.length > 140 ? `${row.backText.slice(0, 140)}…` : row.backText}
                  </p>
                ) : null}

                <div className="rd-bulk-item__meta">
                  {row.questionNo ? <Tag>Q {row.questionNo}</Tag> : null}
                  {row.keyDisputed ? <Tag>Key looks wrong</Tag> : null}
                  {row.source === 'released' ? <Tag>Released catalog</Tag> : null}
                  {mode === 'anki' && row.reviewMeta?.reps ? (
                    <Tag>{row.reviewMeta.reps} {row.reviewMeta.reps === 1 ? 'review' : 'reviews'}</Tag>
                  ) : null}
                  {mode === 'anki' && row.reviewMeta?.lapses ? (
                    <Tag>{row.reviewMeta.lapses} {row.reviewMeta.lapses === 1 ? 'lapse' : 'lapses'}</Tag>
                  ) : null}
                  {mode === 'anki' && row.reviewMeta?.intervalDays ? (
                    <Tag>Interval {row.reviewMeta.intervalDays}d</Tag>
                  ) : null}
                  {mode === 'anki' && rowSubject ? <Tag>{rowSubject}</Tag> : null}
                </div>

                <div className="rd-bulk-item__controls">
                  <SelectField
                    id={`bulk-concept-${row.id}`}
                    label="Recall concept"
                    className="rd-bulk-field rd-bulk-field--select"
                    value={selectVal}
                    disabled={saving || isSaved || !row.selected}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === NOT_LISTED_VALUE) {
                        onChangeRow(row.id, {conceptId: null});
                      } else {
                        onChangeRow(row.id, {conceptId: val, notListedSubject: null});
                      }
                    }}
                  >
                    {row.candidates.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.t} ({c.s})
                      </option>
                    ))}
                    <option value={NOT_LISTED_VALUE}>Not listed — log by subject</option>
                  </SelectField>

                  {row.conceptId === null ? (
                    <SelectField
                      id={`bulk-subject-${row.id}`}
                      label="Subject"
                      className="rd-bulk-field rd-bulk-field--select"
                      value={row.notListedSubject ?? ''}
                      disabled={saving || isSaved || !row.selected}
                      required={row.selected}
                      error={needsSubject ? 'Choose a subject or deselect this row.' : undefined}
                      onChange={(e) =>
                        onChangeRow(row.id, {notListedSubject: e.target.value || null})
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

                {isSaving ? <p className="ui-small student-muted rd-bulk-item__status">Saving…</p> : null}
                {isSaved ? <p className="ui-small rd-bulk-ok rd-bulk-item__status">Saved</p> : null}
                {isFailed ? (
                  <p className="ui-small student-error rd-bulk-item__status">
                    Not saved: {st?.error || 'Try again.'}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}

      {totalPages > 1 ? (
        <nav className="rd-bulk-pagination" aria-label="Import review pages">
          <span className="ui-small student-muted rd-bulk-pagination__meta">
            Page {currentPage} of {totalPages} · Cards {pageStartIdx + 1}–{pageEndIdx}
          </span>
          <div className="rd-bulk-pagination__actions">
            <Button
              type="button"
              variant="secondary"
              disabled={saving || currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={saving || currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </nav>
      ) : null}

      <div className="rd-bulk-review__footer">
        {unresolvedSelected > 0 ? (
          <p className="ui-small student-error">
            Pick a concept or subject for the {unresolvedSelected}{' '}
            {unresolvedSelected === 1 ? 'unmatched selected row' : 'unmatched selected rows'}, or deselect{' '}
            {unresolvedSelected === 1 ? 'it' : 'them'}.
          </p>
        ) : null}
        <div className="rd-bulk-review__footer-bar">
          {totalBatches > 1 ? (
            <span className="ui-small student-muted rd-bulk-review__batch-meta">
              {saving && batchProgress
                ? `Batch ${batchProgress.batchIndex} of ${batchProgress.totalBatches} · ${batchProgress.savedSoFar} of ${batchProgress.totalRows} saved`
                : `Batch ${currentPage} of ${totalBatches} · Cards ${pageStartIdx + 1}–${pageEndIdx}`}
            </span>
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
      </div>
    </section>
  );
}
