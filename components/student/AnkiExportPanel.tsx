'use client';

import {Fragment} from 'react';
import {Button} from '../ui/Button';
import {ANKI_EXPORT_POOL_META, MAX_ANKI_EXPORT_CARDS, type AnkiExportCountSummary} from '../../lib/anki-export';
import type {AnkiBookmarkTagOption, AnkiExportPool, AnkiPoolCounts} from '../../lib/traps';

const fmtCount = (n: number) => n.toLocaleString('en-IN');

export type AnkiExportNotice = {tone: 'ok' | 'warn' | 'error'; text: string; retryFormat?: 'apkg' | 'tsv'};

export type AnkiExportPanelProps = {
  id?: string;
  pools: AnkiPoolCounts;
  selectedPools: readonly AnkiExportPool[];
  onTogglePool: (pool: AnkiExportPool) => void;
  subject: string;
  subjectOptions: readonly string[];
  onSubjectChange: (subject: string) => void;
  bookmarkTag: string;
  bookmarkTags: readonly AnkiBookmarkTagOption[];
  untaggedSavedCount?: number;
  onBookmarkTagChange: (tagKey: string) => void;
  subdecks: boolean;
  onSubdecksChange: (next: boolean) => void;
  preserveSchedule: boolean;
  onPreserveScheduleChange: (next: boolean) => void;
  /** Cards the current selection would export; null while the count is unknown. */
  selectedSummary: AnkiExportCountSummary | null;
  countLoading?: boolean;
  countError?: string | null;
  onRetryCount?: () => void;
  exporting?: 'apkg' | 'tsv' | null;
  exportDisabled?: boolean;
  notice?: AnkiExportNotice | null;
  onExportTsv: () => void;
  onExportApkg: () => void;
};

/**
 * Pool, subject, and bookmark-tag selector for exporting answered study cards to Anki (.tsv / .apkg).
 * Rendered inside SettingsForm's Export to Anki disclosure and showcased in /kit.
 */
export function AnkiExportPanel({
  id = 'anki-export-panel',
  pools,
  selectedPools,
  onTogglePool,
  subject,
  subjectOptions,
  onSubjectChange,
  bookmarkTag,
  bookmarkTags,
  untaggedSavedCount = 0,
  onBookmarkTagChange,
  subdecks,
  onSubdecksChange,
  preserveSchedule,
  onPreserveScheduleChange,
  selectedSummary,
  countLoading = false,
  countError = null,
  onRetryCount,
  exporting = null,
  exportDisabled = false,
  notice = null,
  onExportTsv,
  onExportApkg,
}: AnkiExportPanelProps) {
  const selectedCount = selectedSummary?.count ?? 0;
  return (
    <div className="rd-set-expand rd-set-anki-panel ui-popover-enter" id={id}>
      <div className="rd-set-anki-pools" role="group" aria-label="Anki export study pools">
        {ANKI_EXPORT_POOL_META.map((pool) => {
          const poolCount = pools[pool.id];
          const checked = selectedPools.includes(pool.id);
          return (
            <Fragment key={pool.id}>
              <label
                className={`rd-set-anki-pool${poolCount === 0 ? ' rd-set-anki-pool--empty' : ''}`}
              >
                <span className="rd-set-anki-pool__left">
                  <input
                    type="checkbox"
                    className="rd-set-anki-checkbox"
                    checked={checked}
                    onChange={() => onTogglePool(pool.id)}
                  />
                  <span className="rd-set-anki-pool__label">{pool.label}</span>
                </span>
                <span className="rd-set-anki-pool__count">{fmtCount(poolCount)}</span>
              </label>
              {pool.id === 'saved' && checked ? (
                <div className="rd-set-anki-subrow">
                  <span className="rd-set-anki-subrow__hint">Applies to Saved bookmarks only</span>
                  <select
                    aria-label="Bookmark tags filter"
                    className="rd-set-anki-subrow__select ui-tactile"
                    value={bookmarkTag}
                    onChange={(e) => onBookmarkTagChange(e.target.value)}
                  >
                    <option value="all">All tags</option>
                    {bookmarkTags.map((tag) => (
                      <option key={tag.key} value={tag.key}>
                        {tag.label} ({fmtCount(tag.count)})
                      </option>
                    ))}
                    {untaggedSavedCount > 0 ? (
                      <option value="untagged">
                        Untagged ({fmtCount(untaggedSavedCount)})
                      </option>
                    ) : null}
                  </select>
                </div>
              ) : null}
            </Fragment>
          );
        })}
      </div>

      <div className="rd-set-anki-filters">
        <select
          aria-label="Subjects filter"
          className="rd-set-anki-select"
          value={subject}
          onChange={(e) => onSubjectChange(e.target.value)}
        >
          <option value="all">Subjects: All subjects</option>
          {subjectOptions.map((subjectName) => (
            <option key={subjectName} value={subjectName}>
              Subjects: {subjectName}
            </option>
          ))}
        </select>
      </div>

      <div className="rd-set-anki-options" role="group" aria-label="Anki .apkg export options">
        <label className="rd-set-anki-option ui-tactile">
          <input
            type="checkbox"
            className="rd-set-anki-checkbox"
            checked={subdecks}
            onChange={(e) => onSubdecksChange(e.target.checked)}
          />
          <span className="rd-set-anki-pool__label">Organize into subject subdecks</span>
        </label>
        <label className="rd-set-anki-option ui-tactile">
          <input
            type="checkbox"
            className="rd-set-anki-checkbox"
            checked={preserveSchedule}
            onChange={(e) => onPreserveScheduleChange(e.target.checked)}
          />
          <span className="rd-set-anki-pool__label">Preserve review intervals</span>
        </label>
      </div>

      <div className="rd-set-anki-footer">
        <div
          className="rd-set-anki-summary-block"
          aria-live={countError ? 'assertive' : 'polite'}
          aria-busy={countLoading}
        >
          {countLoading ? (
            <p className="rd-set-meta rd-set-anki-summary">Updating card count...</p>
          ) : countError ? (
            <p className="rd-set-meta rd-set-anki-summary rd-set-anki-summary--error">
              <span>{countError}</span>
              <button
                type="button"
                className="rd-set-anki-retry ui-tactile"
                onClick={onRetryCount}
              >
                Retry
              </button>
            </p>
          ) : pools.totalUnique === 0 ? (
            <p className="rd-set-meta rd-set-anki-summary">
              Answer questions or log a trap to unlock Anki export.
            </p>
          ) : selectedPools.length === 0 ? (
            <p className="rd-set-meta rd-set-anki-summary">
              Select at least one study pool to export.
            </p>
          ) : selectedCount === 0 ? (
            <p className="rd-set-meta rd-set-anki-summary">
              0 unique cards match your current pool and filter selection.
            </p>
          ) : selectedSummary?.capped ? (
            <>
              <p className="rd-set-meta rd-set-anki-summary rd-set-anki-summary--capped">
                {selectedSummary.totalMatching > MAX_ANKI_EXPORT_CARDS
                  ? `Exports first ${fmtCount(selectedSummary.count)} of ${fmtCount(selectedSummary.totalMatching)} matching cards · capped at ${fmtCount(MAX_ANKI_EXPORT_CARDS)} per deck`
                  : `Exports first ${fmtCount(selectedSummary.count)} matching cards · capped at ${fmtCount(MAX_ANKI_EXPORT_CARDS)} per deck`}
              </p>
              <p className="rd-set-meta rd-set-anki-summary__sub">
                Filter by subject or pool to export the rest
              </p>
            </>
          ) : (
            <p className="rd-set-meta rd-set-anki-summary">
              {fmtCount(selectedCount)} unique {selectedCount === 1 ? 'card' : 'cards'} selected · tagged by subject and pool
            </p>
          )}
        </div>
        <div className="rd-set-anki-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={exportDisabled}
            loading={exporting === 'tsv'}
            onClick={onExportTsv}
          >
            Download .tsv
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={exportDisabled}
            loading={exporting === 'apkg'}
            onClick={onExportApkg}
          >
            Download .apkg
          </Button>
        </div>
      </div>

      {notice ? (
        notice.tone === 'ok' ? (
          <p className="rd-set-meta rd-set-anki-notice">
            {notice.text}
          </p>
        ) : (
          <div
            className={
              notice.tone === 'warn'
                ? 'rd-set-anki-banner rd-set-anki-banner--warn'
                : 'rd-set-anki-banner rd-set-anki-banner--error'
            }
            role="alert"
          >
            <span className="rd-set-anki-banner__text">{notice.text}</span>
            {notice.retryFormat === 'apkg' ? (
              <button
                type="button"
                className="rd-set-anki-banner__retry ui-tactile"
                disabled={exportDisabled}
                onClick={onExportApkg}
              >
                Retry .apkg
              </button>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
}
