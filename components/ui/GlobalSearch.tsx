'use client';

import {useEffect, useRef, useState} from 'react';
import Link from 'next/link';
import {Search, X} from 'lucide-react';
import {practiceHref} from '../../lib/bank-links';
import {formatPyqTag, useBankSearch} from '../student/useBankSearch';

const n = (x: number) => x.toLocaleString('en-IN');

/**
 * Global search trigger + modal dialog mounted in StudentAppBar on non-focus student routes.
 * Searches subjects, live + static released concepts, and published question stems via Postgres FTS.
 */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const {term, subjects, concepts, questions, searching, preload} = useBankSearch(query, {
    enabled: open,
    limit: 6,
    preloadCatalog: open,
  });

  // Cmd/Ctrl+K to open; Escape to close.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      preload();
      const id = window.requestAnimationFrame(() => inputRef.current?.focus());
      return () => window.cancelAnimationFrame(id);
    }
  }, [open, preload]);

  function close() {
    setOpen(false);
    setQuery('');
    triggerRef.current?.focus();
  }

  const hasResults = subjects.length > 0 || concepts.length > 0 || questions.length > 0;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="ui-appbar__search-btn"
        aria-label="Search questions, concepts, and subjects"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Search size={18} aria-hidden="true" focusable="false" />
        <span className="ui-appbar__search-label">Search</span>
        <kbd className="ui-appbar__search-kbd" aria-hidden="true">⌘K</kbd>
      </button>

      {open ? (
        <div
          className="gs-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div
            className="gs-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Search Recall question bank"
          >
            <div className="gs-input-row">
              <Search size={18} className="gs-input-icon" aria-hidden="true" focusable="false" />
              <input
                ref={inputRef}
                type="search"
                className="gs-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search subjects, concepts, or question stems…"
                aria-label="Search subjects, concepts, or question stems"
                autoComplete="off"
              />
              <button
                type="button"
                className="gs-close"
                aria-label="Close search"
                onClick={close}
              >
                <X size={18} aria-hidden="true" focusable="false" />
              </button>
            </div>

            <div className="gs-body">
              {term.length < 2 ? (
                <p className="gs-hint">
                  Type at least 2 characters to search across subjects, released concepts, and published questions.
                </p>
              ) : (
                <>
                  {subjects.length > 0 ? (
                    <section className="gs-group" aria-label="Matching subjects">
                      <p className="gs-group__label">SUBJECTS</p>
                      <ul className="gs-list">
                        {subjects.map((s) => (
                          <li key={s.subject}>
                            <Link
                              href={`/bank/${encodeURIComponent(s.subject)}`}
                              className="gs-row"
                              onClick={close}
                            >
                              <span className="gs-row__title">{s.subject}</span>
                              {s.total > 0 ? (
                                <span className="gs-pill ui-num">{n(s.total)} Qs</span>
                              ) : null}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {concepts.length > 0 ? (
                    <section className="gs-group" aria-label="Matching concepts">
                      <p className="gs-group__label">CONCEPTS</p>
                      <ul className="gs-list">
                        {concepts.map((c) => (
                          <li key={c.id}>
                            <Link
                              href={practiceHref({subject: c.s, concept: c.id}, 'all')}
                              className="gs-row"
                              onClick={close}
                            >
                              <span className="gs-row__title">{c.t}</span>
                              <span className="gs-pill">{c.s}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  ) : null}

                  {questions.length > 0 ? (
                    <section className="gs-group" aria-label="Matching questions">
                      <p className="gs-group__label">QUESTIONS</p>
                      <ul className="gs-list">
                        {questions.map((q) => {
                          const pyqTag = formatPyqTag(q.pyqExam, q.pyqYear);
                          return (
                            <li key={q.itemId}>
                              <Link
                                href={practiceHref({subject: q.subject, concept: q.conceptId, item: q.itemId}, 'all')}
                                className="gs-row gs-row--question"
                                onClick={close}
                              >
                                <span className="gs-row__stem">{q.stemPreview}</span>
                                <span className="gs-row__meta">
                                  <span className="gs-pill">{q.subject}</span>
                                  {pyqTag ? <span className="gs-pill gs-pill--accent">{pyqTag}</span> : null}
                                  {q.highYield ? <span className="gs-pill gs-pill--hy">High-yield</span> : null}
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ) : null}

                  {searching && !hasResults ? (
                    <p className="gs-hint">Searching…</p>
                  ) : !searching && !hasResults ? (
                    <p className="gs-hint">No matching subjects, concepts, or questions found for “{term}”.</p>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
