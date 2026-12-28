'use client';

import Link from 'next/link';
import {useEffect, useRef, useState, useTransition} from 'react';
import {dismissFirstWeekAction} from '../../app/student-actions';
import {VerdictCheck} from '../svg/ExamPrimitives';
import type {FirstWeekProgress} from '../../lib/onboarding';
import {GuestSaveSheet} from './GuestSavePrompt';

export type FirstWeekListProps = {
  items: FirstWeekProgress;
  dismissed: boolean;
  isAnonymous?: boolean;
  canUpgradeEmail?: boolean;
  preview?: boolean;
};

type LedgerRow =
  | {
      key: Exclude<keyof FirstWeekProgress, 'baselineDone'>;
      label: string;
      href: string;
      done: boolean;
    }
  | {
      key: 'emailLinked';
      label: string;
      onClick: () => void;
      done: boolean;
    };

export function FirstWeekList({
  items,
  dismissed,
  isAnonymous = false,
  canUpgradeEmail = false,
  preview = false,
}: FirstWeekListProps) {
  const [hidden, setHidden] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [emailLinked, setEmailLinked] = useState(false);
  const autoDismissedRef = useRef(false);
  const [, startTransition] = useTransition();

  const showEmailRow = (isAnonymous && canUpgradeEmail) || emailLinked;

  // Exam setup and the baseline have their own cards on Home, so they aren't repeated here.
  const rows: LedgerRow[] = [
    {
      key: 'dailyDone',
      label: 'Finish today’s paper',
      href: '/practice',
      done: items.dailyDone,
    },
    {
      key: 'blindSpotRedone',
      label: 'Redo a trap',
      href: '/practice?queue=confident_misses',
      done: items.blindSpotRedone,
    },
    {
      key: 'gtLogged',
      label: 'Log a miss from a grand test',
      href: '/log',
      done: items.gtLogged,
    },
    ...(showEmailRow
      ? [
          {
            key: 'emailLinked' as const,
            label: 'Save progress with email',
            onClick: () => setSheetOpen(true),
            done: emailLinked || !isAnonymous,
          },
        ]
      : []),
  ];

  const done = rows.reduce((count, row) => count + (row.done ? 1 : 0), 0);
  const allDone = done === rows.length;

  useEffect(() => {
    if (!allDone || dismissed || preview || autoDismissedRef.current) return;
    autoDismissedRef.current = true;
    startTransition(() => {
      void dismissFirstWeekAction();
    });
  }, [allDone, dismissed, preview]);

  if ((dismissed && !preview) || hidden) {
    return null;
  }

  const handleHide = () => {
    setHidden(true);
    if (preview || autoDismissedRef.current) return;
    autoDismissedRef.current = true;
    startTransition(() => {
      void dismissFirstWeekAction();
    });
  };

  return (
    <>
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
            <span className="first-week__count">{done} of {rows.length} done</span>
          </div>
          <button
            type="button"
            className="first-week__hide"
            onClick={handleHide}
          >
            Hide this list
          </button>
        </header>

        {allDone ? (
          <p className="first-week__done">
            <span className="first-week__icon first-week__icon--done" aria-hidden="true">
              <VerdictCheck size={16} />
            </span>
            <span>All {rows.length} done.</span>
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
                ) : 'onClick' in row ? (
                  <button
                    type="button"
                    className="first-week__row first-week__link first-week__btn"
                    onClick={row.onClick}
                  >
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
                  </button>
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
      {showEmailRow ? (
        <GuestSaveSheet
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          onSaved={() => setEmailLinked(true)}
        />
      ) : null}
    </>
  );
}
