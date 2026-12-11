import type {ReactNode} from 'react';

/** Says how a card or question was checked. Renders nothing when no review basis is recorded. */
const LABEL = {
  ai: {text: 'AI-reviewed · no clinician sign-off', spoken: 'Checked by at least two independent AI reviews, each answering on its own and agreeing with the answer key. Not signed off by doctors.'},
  clinician: {text: 'Clinician-reviewed', spoken: 'Checked and signed off by clinicians'},
} as const;

export function ReviewProvenance({basis}: {basis: 'ai' | 'clinician' | null}): ReactNode {
  if (!basis) return null;
  const label = LABEL[basis];
  return (
    <span className="ui-tag student-provenance" role="note" aria-label={label.spoken}>
      {label.text}
    </span>
  );
}
