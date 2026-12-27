'use client';

import {useEffect, useMemo, useRef, useState} from 'react';
import {Search, X} from 'lucide-react';
import {
  LAB_SEARCH_ANNOUNCE_DEBOUNCE_MS,
  formatLabSearchAnnouncement,
} from '../../lib/exam-tools-a11y.mjs';
import {useAnnouncer} from '../ui/LiveRegion';
import {Sheet} from '../ui/Sheet';
import {
  filterLabValues,
  groupLabValuesByPanel,
  type LabUnitSystem,
} from '../../lib/lab-values';

export type LabReferencePanelProps = {
  open: boolean;
  isDesktop: boolean;
  onClose: () => void;
};

export function LabReferencePanel({open, isDesktop, onClose}: LabReferencePanelProps) {
  const [query, setQuery] = useState('');
  const [units, setUnits] = useState<LabUnitSystem>('conventional');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const lastAnnouncedQueryRef = useRef(query);
  const {announcePolite} = useAnnouncer();

  const {groups, matchCount} = useMemo(() => {
    const filtered = filterLabValues(query);
    return {
      groups: groupLabValuesByPanel(filtered),
      matchCount: filtered.length,
    };
  }, [query]);

  useEffect(() => {
    if (!open) {
      lastAnnouncedQueryRef.current = query;
      return;
    }
    if (query === lastAnnouncedQueryRef.current) return;
    lastAnnouncedQueryRef.current = query;
    announcePolite(
      formatLabSearchAnnouncement(matchCount, query),
      LAB_SEARCH_ANNOUNCE_DEBOUNCE_MS,
    );
  }, [open, query, matchCount, announcePolite]);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, isDesktop]);

  const body = (
    <div className="et-labs-body" data-exam-tool="labs">
      <div className="et-labs-controls">
        <div className="et-search-wrap">
          <Search
            size={16}
            strokeWidth={1.75}
            className="et-search-icon"
            aria-hidden="true"
            focusable="false"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search labs (e.g. HCO3, Na+, albumin)"
            aria-label="Search lab values"
            data-exam-tool="labs-search"
            className="et-search-input"
          />
        </div>

        <div className="et-unit-toggle" role="group" aria-label="Unit system">
          <button
            type="button"
            className="et-unit-btn"
            aria-pressed={units === 'conventional'}
            onClick={() => setUnits('conventional')}
          >
            Conventional
          </button>
          <button
            type="button"
            className="et-unit-btn"
            aria-pressed={units === 'si'}
            onClick={() => setUnits('si')}
          >
            SI
          </button>
        </div>
      </div>

      <div className="et-lab-list" role="region" aria-label="Reference ranges" tabIndex={0}>
        {groups.length === 0 ? (
          <p className="et-lab-empty">No lab values match &ldquo;{query.trim()}&rdquo;.</p>
        ) : (
          groups.map((group) => (
            <section key={group.id} className="et-lab-group" aria-labelledby={`lab-panel-${group.id}`}>
              <h3 id={`lab-panel-${group.id}`} className="et-lab-group__title">
                {group.label}
              </h3>
              <dl className="et-lab-rows">
                {group.items.map((item) => {
                  const m = units === 'conventional' ? item.conventional : item.si;
                  return (
                    <div key={item.id} className="et-lab-row">
                      <dt className="et-lab-row__name">{item.name}</dt>
                      <dd className="et-lab-row__val ui-num">
                        <span>{m.range}</span>
                        {m.unit ? <span className="et-lab-row__unit"> {m.unit}</span> : null}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </section>
          ))
        )}
      </div>
    </div>
  );

  if (!isDesktop) {
    return (
      <Sheet open={open} onClose={onClose} title="Lab values" className="et-sheet">
        {body}
      </Sheet>
    );
  }

  if (!open) return null;

  return (
    <aside
      className="et-drawer"
      role="region"
      aria-label="Lab values"
      data-exam-tool="labs"
    >
      <div className="et-panel-head">
        <h2 className="et-panel-title">Lab values</h2>
        <button
          type="button"
          className="et-panel-close"
          aria-label="Close lab values"
          onClick={onClose}
        >
          <X size={18} strokeWidth={1.75} aria-hidden="true" focusable="false" />
        </button>
      </div>
      {body}
    </aside>
  );
}
