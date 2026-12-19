'use client';

import {Button, LinkButton} from '../ui';

export function OfflineQueueBanner({
  queuedCount,
  queuedVersionChanged,
  sessionExpired,
  flushing,
  onFlush,
}: {
  queuedCount: number;
  queuedVersionChanged: number;
  sessionExpired: boolean;
  flushing: boolean;
  onFlush: () => void;
}) {
  if (queuedCount <= 0 && queuedVersionChanged <= 0) return null;

  return (
    <>
      {queuedCount > 0 ? (
        <div className="mp-offline-banner" role="status" aria-live="polite">
          <div className="mp-offline-banner__row">
            <p className="ui-small">
              <strong>
                {queuedCount} {queuedCount === 1 ? 'answer is' : 'answers are'} not saved yet.
              </strong>{' '}
              Kept on this phone for 7 days.
            </p>
            {sessionExpired ? (
              <LinkButton href="/sign-in" variant="secondary" size="md">
                Sign in and save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'}
              </LinkButton>
            ) : (
              <Button variant="secondary" size="md" loading={flushing} onClick={onFlush}>
                Save {queuedCount} {queuedCount === 1 ? 'answer' : 'answers'} now
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {queuedVersionChanged > 0 ? (
        <p className="student-notice" role="status">
          {queuedVersionChanged}{' '}
          {queuedVersionChanged === 1
            ? 'question changed; answer it again.'
            : 'questions changed; answer them again.'}
        </p>
      ) : null}
    </>
  );
}
