'use client';

import {useActionState} from 'react';
import {Button} from '../../../../../components/ui';
import {gradeSourceQuestion} from '../actions';

export default function SourceChoices({id, revision, options, keyed}: {
  id: string; revision: string; options: (string | null)[]; keyed: boolean;
}) {
  const [state, submit, pending] = useActionState(gradeSourceQuestion.bind(null, revision, id), null);
  if (!options.some((option) => option?.trim())) return <p className="student-muted">The source record has no choices.</p>;
  return <form action={submit} className="student-stack">
    <fieldset className="source-bank__choices" disabled={pending}>
      <legend className="ui-caption">Choose an option</legend>
      {options.map((text, index) => text?.trim() ? <label key={index} className="source-bank__choice">
        <input type="radio" name="option" value={index} required />
        <span>{String.fromCharCode(65 + index)}. {text}</span>
      </label> : null)}
    </fieldset>
    <Button type="submit" loading={pending}>{keyed ? 'Check source answer' : 'Submit choice'}</Button>
    {state && ('message' in state
      ? <p role="alert">{state.message}</p>
      : <div role="status" className="source-bank__result">
          <strong>{state.result.correct === null ? 'Unscored response' : state.result.correct ? 'Matches the source key' : 'Differs from the source key'}</strong>
          <p>Your choice {String.fromCharCode(65 + state.selected)}</p>
          {state.result.answerIndex !== null && <p>Source answer {String.fromCharCode(65 + state.result.answerIndex)}</p>}
          {state.result.explanation && <p className="source-bank__text">{state.result.explanation}</p>}
        </div>)}
  </form>;
}
