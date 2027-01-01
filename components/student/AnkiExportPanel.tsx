'use client';

import {Button} from '../ui/Button';
import {ANKI_EXPORT_POOL_META} from '../../lib/anki-export';
import type {AnkiBookmarkTagOption, AnkiExportPool, AnkiPoolCounts} from '../../lib/traps';

const fmtCount = (n: number) => n.toLocaleString('en-IN');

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
  selectedCount: number;
  countLoading?: boolean;
  exporting?: 'apkg' | 'tsv' | null;
  notice?: string | null;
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
  selectedCount,
  countLoading = false,
  exporting = null,
  notice = null,
  onExportTsv,
  onExportApkg,
}: AnkiExportPanelProps) {
  return (
    <div className="rd-set-expand rd-set-anki-panel" id={id}>
      <div className="rd-set-anki-pools" role="group" aria-label="Anki export study pools">
        {ANKI_EXPORT_POOL_META.map((pool) => {
          const poolCount = pools[pool.id];
          const checked = selectedPools.includes(pool.id);
          return (
            <label
              key={pool.id}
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

        <select
          aria-label="Bookmark tags filter"
          className="rd-set-anki-select"
          value={bookmarkTag}
          onChange={(e) => onBookmarkTagChange(e.target.value)}
        >
          <option value="all">Bookmark tags: All tags</option>
          {bookmarkTags.map((tag) => (
            <option key={tag.key} value={tag.key}>
              Bookmark tags: {tag.label} ({fmtCount(tag.count)})
            </option>
          ))}
          {untaggedSavedCount > 0 ? (
            <option value="untagged">
              Bookmark tags: Untagged ({fmtCount(untaggedSavedCount)})
            </option>
          ) : null}
        </select>
      </div>

      <div className="rd-set-anki-footer">
        <p className="rd-set-meta rd-set-anki-summary" aria-busy={countLoading}>
          {pools.totalUnique === 0
            ? 'Answer questions or log a trap to unlock Anki export.'
            : selectedPools.length === 0
              ? 'Select at least one study pool to export.'
              : selectedCount === 0
                ? '0 unique cards match your current pool and filter selection.'
                : `${fmtCount(selectedCount)} unique ${selectedCount === 1 ? 'card' : 'cards'} selected · tagged by subject and pool`}
        </p>
        <div className="rd-set-anki-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={exporting !== null || selectedCount === 0}
            loading={exporting === 'tsv'}
            onClick={onExportTsv}
          >
            Download .tsv
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={exporting !== null || selectedCount === 0}
            loading={exporting === 'apkg'}
            onClick={onExportApkg}
          >
            Download .apkg
          </Button>
        </div>
      </div>

      {notice ? (
        <p className="rd-set-meta rd-set-anki-notice">{notice}</p>
      ) : null}
    </div>
  );
}
