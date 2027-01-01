'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {ChevronDown, Search} from 'lucide-react';
import {Button} from '../ui/Button';
import {Card} from '../ui/Card';
import {SelectField, TextareaField} from '../ui/Field';
import {useAnnouncer} from '../ui/LiveRegion';
import {submitBugReport} from '../../app/support-actions';
import {
  APP_BUILD_VERSION,
  BUG_REPORT_CATEGORIES,
  MAX_BUG_DESCRIPTION_LENGTH,
  SUPPORT_FAQ_ITEMS,
  filterSupportFaq,
  parseBugReportCategory,
  sanitizeBugDigest,
  type BugReportCategory,
} from '../../lib/support';

export type SupportCenterProps = {
  examMode?: 'neetpg' | 'inicet';
  sourceRoute?: string | null;
  initialCategory?: BugReportCategory;
  errorDigest?: string | null;
  preview?: boolean;
};

export function SupportCenter({
  examMode = 'neetpg',
  sourceRoute = null,
  initialCategory,
  errorDigest = null,
  preview = false,
}: SupportCenterProps) {
  const pathname = usePathname() ?? '/support';
  const {announceAssertive, announcePolite} = useAnnouncer();
  const cleanDigest = sanitizeBugDigest(errorDigest);

  const [query, setQuery] = useState('');
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set([SUPPORT_FAQ_ITEMS[0].id]));
  const [collapsedDuringSearch, setCollapsedDuringSearch] = useState<ReadonlySet<string>>(() => new Set());
  const hasSearchedRef = useRef(false);
  const announceModeRef = useRef<'immediate' | 'debounced'>('debounced');

  const [category, setCategory] = useState<BugReportCategory>(
    () => parseBugReportCategory(initialCategory) ?? 'sync_offline',
  );
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

  const term = query.trim();
  const isSearching = term.length > 0;
  const visibleFaq = filterSupportFaq(query);

  useEffect(() => {
    if (!hasSearchedRef.current) return;
    const count = visibleFaq.length;
    const message =
      count === 0
        ? term
          ? `No troubleshooting answers match “${term}”.`
          : 'No matching troubleshooting answers.'
        : `${count} troubleshooting ${count === 1 ? 'answer' : 'answers'} shown.`;
    const debounceMs = announceModeRef.current === 'debounced' ? 300 : 0;
    announcePolite(message, debounceMs);
  }, [visibleFaq.length, term, announcePolite]);

  function handleQueryChange(nextQuery: string, mode: 'immediate' | 'debounced') {
    hasSearchedRef.current = true;
    announceModeRef.current = mode;
    setQuery(nextQuery);
    setCollapsedDuringSearch((prev) => (prev.size === 0 ? prev : new Set()));
  }

  function toggleFaq(id: string) {
    if (isSearching) {
      setCollapsedDuringSearch((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    const trimmed = description.trim();
    if (!trimmed) {
      const msg = 'Describe what happened before sending.';
      setError(msg);
      announceAssertive(msg);
      return;
    }
    if (trimmed.length > MAX_BUG_DESCRIPTION_LENGTH) {
      const msg = `Keep the description under ${MAX_BUG_DESCRIPTION_LENGTH.toLocaleString('en-IN')} characters.`;
      setError(msg);
      announceAssertive(msg);
      return;
    }

    setSubmitting(true);
    setError(null);
    setConfirmed(false);

    if (preview) {
      setSubmitting(false);
      setConfirmed(true);
      setDescription('');
      announcePolite('Report received. Thank you for helping improve Recall.');
      return;
    }

    try {
      const online = typeof navigator !== 'undefined' ? navigator.onLine : undefined;
      const result = await submitBugReport({
        category,
        description: trimmed,
        route: sourceRoute || pathname || '/support',
        examMode,
        appVersion: APP_BUILD_VERSION,
        online,
        digest: cleanDigest ?? undefined,
      });

      if (result.ok) {
        setConfirmed(true);
        setDescription('');
        announcePolite('Report received. Thank you for helping improve Recall.');
      } else {
        setError(result.message);
        announceAssertive(result.message);
      }
    } catch {
      const msg = 'The report could not be sent. Try again.';
      setError(msg);
      announceAssertive(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={cleanDigest ? 'support-grid support-grid--report-first' : 'support-grid'}>
      <section aria-label="Troubleshooting FAQ" className="support-faq">
        <div className="rd-bank-search">
          <Search size={18} className="rd-bank-search__icon" aria-hidden="true" focusable="false" />
          <label htmlFor="support-faq-search" className="sr-only">
            Search troubleshooting answers
          </label>
          <input
            id="support-faq-search"
            type="search"
            className="rd-bank-search__input"
            placeholder="Search troubleshooting answers"
            value={query}
            onChange={(event) => handleQueryChange(event.target.value, 'debounced')}
          />
          {query ? (
            <button
              type="button"
              className="rd-bank-search__clear"
              aria-label="Clear search"
              onClick={() => handleQueryChange('', 'immediate')}
            >
              ×
            </button>
          ) : null}
        </div>

        <Card padding="none" className="support-faq-card">
          {visibleFaq.length === 0 ? (
            <div className="support-faq-empty">
              <p className="rd-set-row__title">No matching troubleshooting answers.</p>
              <p className="ui-small student-muted">
                Try a different keyword or send a bug report using the form.
              </p>
            </div>
          ) : (
            <div className="support-faq-list">
              {visibleFaq.map((item) => {
                const expanded = isSearching ? !collapsedDuringSearch.has(item.id) : openIds.has(item.id);
                const panelId = `support-faq-panel-${item.id}`;
                const triggerId = `support-faq-trigger-${item.id}`;
                return (
                  <div key={item.id} className="support-faq-item">
                    <button
                      id={triggerId}
                      type="button"
                      className="support-faq-trigger"
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      onClick={() => toggleFaq(item.id)}
                    >
                      <span className="support-faq-trigger__title">{item.question}</span>
                      <ChevronDown
                        size={18}
                        className="support-faq-chevron"
                        data-open={expanded ? 'true' : undefined}
                        aria-hidden="true"
                        focusable="false"
                      />
                    </button>
                    {expanded ? (
                      <div id={panelId} role="region" aria-labelledby={triggerId} className="support-faq-panel">
                        <p className="ui-small student-muted">{item.answer}</p>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </section>

      <section aria-labelledby="support-report-bug-heading" className="support-aside">
        <Card className="support-card">
          <h2 id="support-report-bug-heading" className="support-card__title">Report a bug</h2>
          <form className="support-form" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <SelectField
              id="bug-category"
              label="Category"
              value={category}
              onChange={(event) => setCategory(event.target.value as BugReportCategory)}
            >
              {BUG_REPORT_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>

            {cleanDigest ? (
              <div className="ui-field">
                <span id="bug-error-ref-label" className="ui-field__label">
                  Error reference
                </span>
                <div className="support-error-ref" aria-labelledby="bug-error-ref-label">
                  <code className="support-error-ref__code">{cleanDigest}</code>
                  {sourceRoute ? (
                    <span className="ui-small student-muted support-error-ref__route">
                      From {sourceRoute}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            <TextareaField
              id="bug-description"
              label="Description"
              rows={4}
              maxLength={MAX_BUG_DESCRIPTION_LENGTH}
              required
              placeholder="What happened and which screen were you on?"
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (error) setError(null);
              }}
              error={error}
              hint={`${description.length} / ${MAX_BUG_DESCRIPTION_LENGTH} characters`}
            />

            <p className="ui-small student-muted support-privacy-note">
              {cleanDigest
                ? 'Includes app version, route, exam mode, error reference, and online status only. No personal data.'
                : 'Includes app version, route, exam mode, and online status only. No personal data.'}
            </p>

            <Button type="submit" variant="primary" size="lg" loading={submitting} className="student-cta">
              {submitting ? 'Sending…' : 'Send report'}
            </Button>

            {confirmed ? (
              <div role="status" className="support-confirmation">
                <p className="ui-small">Report received. Thank you for helping improve Recall.</p>
                <Link href="/settings/reports?tab=app" className="rd-set-sr-link">
                  View in App reports
                </Link>
              </div>
            ) : null}
          </form>

          <Link href="/settings/reports?tab=app" className="support-footer-link">
            Follow your reports in Settings
          </Link>
        </Card>
      </section>
    </div>
  );
}
