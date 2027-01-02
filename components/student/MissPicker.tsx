'use client';

import {useEffect, useState} from 'react';
import Link from 'next/link';
import {useAnnouncer} from '../ui/LiveRegion';
import type {Confidence} from '../ui/ConfidenceStrip';
import type {ContrastCard} from '../../lib/traps';
import {MissReasonGlyph} from '../svg/ExamPrimitives';
import {shouldFetchContrastAfterMisses} from '../../lib/custom-runs';
import type {StudentActions} from './actions';

const REASONS = [
  {value: 'didnt_know', label: 'Didn’t know'},
  {value: 'mixed_up', label: 'Mixed it up'},
  {value: 'misread', label: 'Misread'},
  {value: 'trap', label: 'Fell for a trap'},
] as const;

/** After a wrong answer: 2x2 grid of one-tap reason chips. */
export function MissPicker({
  itemId,
  conceptId,
  act,
  initialContrastCard,
}: {
  itemId: string;
  conceptId?: string;
  act: StudentActions;
  confidence?: Confidence | null;
  initialContrastCard?: ContrastCard | null;
}) {
  const {announceAssertive, announcePolite} = useAnnouncer();
  const [picked, setPicked] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [contrast, setContrast] = useState<ContrastCard | null>(() => initialContrastCard ?? null);

  // Rolling-deploy fallback: only fetch when the reveal payload omitted contrastCard.
  useEffect(() => {
    if (!shouldFetchContrastAfterMisses(initialContrastCard, conceptId) || !conceptId) return;
    let alive = true;
    void act.contrastCardAfterMissesAction(conceptId).then((c) => {
      if (alive && c.ok && c.data) setContrast((prev) => prev ?? c.data);
    });
    return () => {
      alive = false;
    };
  }, [act, conceptId, initialContrastCard]);

  async function pick(reason: (typeof REASONS)[number]['value']) {
    if (picked === reason) return;
    const before = picked;
    setPicked(reason);
    setNote(null);
    const r = await act.tagMissAction(itemId, reason);
    if (!r.ok) {
      const msg = `Not saved. ${r.message}`;
      setPicked(before);
      setNote(msg);
      announceAssertive(msg);
      return;
    }
    setNote('Noted.');
    announcePolite('Noted.');
    if (reason === 'mixed_up' && conceptId) {
      const c = await act.contrastCardForConceptAction(conceptId);
      if (c.ok && c.data) setContrast(c.data);
    }
  }

  return (
    <div className="q2-miss" role="group" aria-labelledby={`miss-${itemId}`}>
      <p id={`miss-${itemId}`} className="q2-miss__title">
        Why did you miss it? <span className="q2-miss__hint">One tap</span>
      </p>
      <div className="q2-miss__grid">
        {REASONS.map((r) => (
          <button
            key={r.value}
            type="button"
            className="q2-miss__chip"
            aria-pressed={picked === r.value}
            onClick={() => void pick(r.value)}
          >
            <MissReasonGlyph reason={r.value} size={16} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      {note ? (
        <p className="q2-miss__note">
          {note}
        </p>
      ) : null}
      {contrast ? (
        <p className="ui-small">
          Compare look-alikes:{' '}
          <Link href={`/contrast/${contrast.cardId}`}>
            {contrast.titleA} vs {contrast.titleB}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
