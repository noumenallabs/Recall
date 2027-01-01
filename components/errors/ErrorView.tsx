'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect, useState} from 'react';
import {buttonClassName} from '../ui/Button';
import {MakerMark} from '../brand/MakerMark';
import {buildSupportHref} from '../../lib/support';

/**
 * Shared body of the error pages. Server errors arrive with a generic message and a digest that
 * matches the server log, so the digest is shown as a reference and the message is not.
 */
export function ErrorView({error, retry, inApp = false}: {error: unknown; retry: () => void; inApp?: boolean}) {
  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  const pathname = usePathname();
  const [copied, setCopied] = useState(false);
  const supportHref = buildSupportHref(digest);
  const inAppSupportHref = (() => {
    const params = new URLSearchParams({category: 'ui_bug'});
    const cleanFrom = pathname ? pathname.trim().split(/[?#]/)[0].slice(0, 120) : '';
    if (cleanFrom && /^\/[a-zA-Z0-9/_-]*$/.test(cleanFrom)) {
      params.set('from', cleanFrom);
    }
    const cleanDigest = digest ? digest.trim() : '';
    if (cleanDigest && cleanDigest.length <= 64 && /^[a-zA-Z0-9._-]+$/.test(cleanDigest)) {
      params.set('digest', cleanDigest);
    }
    return `/support?${params.toString()}`;
  })();

  useEffect(() => {
    console.error(error);
  }, [error]);

  async function copyDigest() {
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback when clipboard permissions are unavailable.
      setCopied(false);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className={inApp ? 'student-main' : 'accessmain'}>
      <article className="error-view">
        <p className="eyebrow">RECALL</p>
        <h1>Something went wrong</h1>
        <p>This page couldn’t load. Your answers that were already checked are saved.</p>
        <div className="error-view__actions">
          <button type="button" className={buttonClassName('primary')} onClick={() => retry()}>Try again</button>
          <Link href="/" className={buttonClassName('secondary')}>Back to Recall</Link>
          {inApp ? (
            <Link href={inAppSupportHref} className={buttonClassName('ghost')}>Contact support</Link>
          ) : (
            <a href={supportHref} className={buttonClassName('ghost')}>Contact support</a>
          )}
        </div>
        {digest ? (
          <div className="error-view__ref-row">
            <p className="error-view__ref">Reference: <code>{digest}</code></p>
            <button
              type="button"
              className={buttonClassName('secondary', 'md')}
              onClick={() => void copyDigest()}
            >
              {copied ? 'Copied reference' : 'Copy reference'}
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {copied ? 'Error reference copied to clipboard.' : ''}
            </span>
          </div>
        ) : null}
        <p className="maker-line">Recall · <MakerMark /></p>
      </article>
    </main>
  );
}
