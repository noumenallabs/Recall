'use client';

import {useState} from 'react';
import type {BankConcept, BankSourceCounts} from '../../lib/traps';
import type {SetSize} from '../../lib/paged-run';
import {practiceHref} from '../../lib/bank-links';
import {LinkButton} from '../ui/Button';
import {SetSizePicker} from './SetSizePicker';
import {ConceptExplorer} from './charts/ConceptExplorer';

const fmt = (x: number) => x.toLocaleString('en-IN');

export function SubjectPracticeShell({
  subject,
  concepts,
  poolCounts,
  initialSetSize,
  preview = false,
}: {
  subject: string;
  concepts: BankConcept[];
  poolCounts: BankSourceCounts | null;
  initialSetSize: SetSize;
  preview?: boolean;
}) {
  const [setSize, setSetSize] = useState<SetSize>(initialSetSize);

  const fallbackTotal = concepts.reduce((s, c) => s + c.total, 0);
  const fallbackAnswered = concepts.reduce((s, c) => s + c.answered, 0);
  const fallbackWrong = concepts.reduce((s, c) => s + c.wrong, 0);

  const totalCount = poolCounts ? poolCounts.all : fallbackTotal;
  const unseenCount = poolCounts ? poolCounts.unseen : Math.max(0, fallbackTotal - fallbackAnswered);
  const wrongCount = poolCounts ? poolCounts.wrong : fallbackWrong;

  return (
    <>
      <div className="mp-subject-start">
        <SetSizePicker value={setSize} onChange={setSetSize} preview={preview} />
        <div className="student-cta-group">
          {unseenCount > 0 ? (
            <LinkButton href={practiceHref({subject}, 'unseen', setSize)} size="lg" className="student-cta">
              New questions ({fmt(unseenCount)})
            </LinkButton>
          ) : null}
          {wrongCount > 0 ? (
            <LinkButton
              href={practiceHref({subject}, 'wrong', setSize)}
              variant={unseenCount > 0 ? 'secondary' : 'primary'}
              size="lg"
              className="student-cta"
            >
              Fix my mistakes ({fmt(wrongCount)})
            </LinkButton>
          ) : null}
          {totalCount > 0 ? (
            <LinkButton href={practiceHref({subject}, 'all', setSize)} variant="secondary" size="lg" className="student-cta">
              Random from all {fmt(totalCount)}
            </LinkButton>
          ) : null}
        </div>
      </div>

      <ConceptExplorer subject={subject} concepts={concepts} setSize={setSize} />
    </>
  );
}
