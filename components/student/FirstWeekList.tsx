'use client';

import Link from 'next/link';
import {useEffect, useRef, useState, useTransition} from 'react';
import {realActions} from './actions';
import {VerdictCheck} from '../svg/ExamPrimitives';
import type {FirstWeekProgress} from '../../lib/onboarding';

export type FirstWeekListProps = {
  items: FirstWeekProgress;
  dismissed: boolean;
  preview?: boolean;
};

type LedgerRow = {
  key: keyof FirstWeekProgress;
  label: string;
  href: string;
  done: boolean;
};

export function FirstWeekList({
  items,
  dismissed,
  preview = false,
}: FirstWeekListProps) {
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const autoDismissedRef = useRef(false);
  const [, startTransition] = useTransition();

  const rows: LedgerRow[] = [
    {
      key: 'baselineDone',
      label: 'Finish the baseline',
      href: '/diagnostic',
      done: items.baselineDone,
    },
    {
      key: 'dailyDone',
      label: 'Finish today’s paper',
      href: '/practice',
      done: items.dailyDone,
    },
    {
      key: 'blindSpotRedone',
      label: 'Redo a trap',
      href: '/blind',
      done: items.blindSpotRedone,
    },
    {
      key: 'gtLogged',
      label: 'Log a miss from a grand test',
      href: '/log',
      done: items.gtLogged,
    },
  ];

  const done = rows.reduce((count, row) => count + (row.done ? 1 : 0), 0);
  const allDone = done === 4;

  useEffect(() => {
    if (!allDone || dismissed || preview || autoDismissedRef.current) return;
    autoDismissedRef.current = true;
    startTransition(() => {
      void realActions
        .dismissFirstWeekAction()
        .then((r) => {
          if (!r.ok) {
            autoDismissedRef.current = false;
          }
        })
        .catch(() => {
          autoDismissedRef.current = false;
        });
    });
  }, [allDone, dismissed, preview]);

  if ((dismissed && !preview) || hidden) {
    return null;
  }

  const handleHide = () => {
    setError(null);
    setHidden(true);
    if (preview || autoDismissedRef.current) return;
    autoDismissedRef.current = true;
    startTransition(() => {
      void realActions
        .dismissFirstWeekAction()
        .then((r) => {
          if (!r.ok) {
            autoDismissedRef.current = false;
            setHidden(false);
            setError(r.message);
          }
        })
        .catch(() => {
          autoDismissedRef.current = false;
          setHidden(false);
          setError('Could not hide this list. Check your connection and try again.');
        });
    });
  };

  return (
    <section
      className="first-week"
      data-tour="first-week"
      aria-labelledby="first-week-heading"
      data-complete={allDone ? 'true' : 'false'}
    >
      <header className="first-week__header">
        <div className="first-week__title-group">
          <h2 id="first-week-heading" className="first-week__title">
            Your first week
          </h2>
          <span className="first-week__count">{done} of 4 done</span>
        </div>
        <button
          type="button"
          className="first-week__hide"
          onClick={handleHide}
        >
          Hide this list
        </button>
      </header>

      {error ? <p className="student-error ui-small" role="alert">{error}</p> : null}

      {allDone ? (
        <p className="first-week__done">
          <span className="first-week__icon first-week__icon--done" aria-hidden="true">
            <VerdictCheck size={16} />
          </span>
          <span>All four done.</span>
        </p>
      ) : (
        <ol className="first-week__list">
          {rows.map((row) => (
            <li
              key={row.key}
              className="first-week__item"
              data-done={row.done ? 'true' : 'false'}
            >
              {row.done ? (
                <div className="first-week__row first-week__row--done">
                  <span
                    className="first-week__icon first-week__icon--done"
                    aria-hidden="true"
                  >
                    <VerdictCheck size={16} />
                  </span>
                  <span className="first-week__label first-week__label--done">
                    {row.label}
                  </span>
                  <span className="sr-only">Done</span>
                </div>
              ) : (
                <Link href={row.href} className="first-week__row first-week__link">
                  <span
                    className="first-week__icon first-week__icon--pending"
                    aria-hidden="true"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      fill="none"
                      focusable="false"
                    >
                      <circle
                        cx="8"
                        cy="8"
                        r="6.25"
                        stroke="currentColor"
                        strokeWidth="1.25"
                      />
                    </svg>
                  </span>
                  <span className="first-week__label">{row.label}</span>
                </Link>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="first-week__more">
        <Link href="/?tour=1" className="first-week__guide">Tour this screen</Link>
        <span aria-hidden="true"> · </span>
        <Link href="/guide" className="first-week__guide">How Recall works</Link>
      </p>
    </section>
  );
}

export default FirstWeekList;
