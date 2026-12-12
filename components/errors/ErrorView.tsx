'use client';

import Link from 'next/link';
import {useEffect} from 'react';
import {buttonClassName} from '../ui/Button';
import {MakerMark} from '../brand/MakerMark';

/**
 * Shared body of the error pages. Server errors arrive with a generic message and a digest that
 * matches the server log, so the digest is shown as a reference and the message is not.
 */
export function ErrorView({error, retry, inApp = false}: {error: unknown; retry: () => void; inApp?: boolean}) {
  const digest = error instanceof Error && 'digest' in error && typeof error.digest === 'string' ? error.digest : null;
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className={inApp ? 'student-main' : 'accessmain'}>
      <article className="error-view">
        <p className="eyebrow">RECALL</p>
        <h1>Something went wrong</h1>
        <p>This page couldn’t load. Your answers that were already checked are saved.</p>
        <div className="error-view__actions">
          <button type="button" className={buttonClassName('primary')} onClick={() => retry()}>Try again</button>
          <Link href="/" className={buttonClassName('secondary')}>Back to Recall</Link>
        </div>
        {digest ? <p className="error-view__ref">Reference: {digest}</p> : null}
        <p className="maker-line">Recall · <MakerMark /></p>
      </article>
    </main>
  );
}
