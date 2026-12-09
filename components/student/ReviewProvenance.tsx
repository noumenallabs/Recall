import type {ReactNode} from 'react';

/** Says how a card or question was checked. Renders nothing when no review basis is recorded. */
const LABEL = {
  ai: {text: 'AI-reviewed', spoken: 'Reviewed by two AI models against the answer key'},
  clinician: {text: 'Clinician-reviewed', spoken: 'Reviewed by a clinician against the answer key'},
} as const;

export function ReviewProvenance({basis}: {basis: 'ai' | 'clinician' | null}): ReactNode {
  if (!basis) return null;
  const label = LABEL[basis];
  return (
    <span className="ui-tag" role="note" aria-label={label.spoken}>
      {label.text}
    </span>
  );
}
