import Link from 'next/link';
import {notFound} from 'next/navigation';
import {LinkButton} from '../../../../../components/ui';
import {getSourceQuestion, sourceRevision, sourceUuid} from '../../../../../lib/source-bank';
import {requireStudent} from '../../../../../lib/traps';
import SourceChoices from './SourceChoices';
import '../source-bank.css';

export default async function MedMcqaQuestion({params, searchParams}: {
  params: Promise<{id: string}>; searchParams: Promise<{version?: string}>;
}) {
  await requireStudent();
  const [{id}, {version}] = await Promise.all([params, searchParams]);
  if (!sourceUuid.test(id) || (version !== undefined && (typeof version !== 'string' || !sourceRevision.test(version)))) notFound();
  const q = await getSourceQuestion(version ?? null, id);
  if (!q) notFound();
  const href = (target: string) => `/bank/medmcqa/${target}?version=${q.revision}`;
  return <main className="student-main">
    <div className="student-stack">
      <p className="ui-caption"><Link href={{pathname:'/bank/medmcqa', query:{subject:q.subject}}}>MedMCQA · {q.subject}</Link></p>
      <h1 className="student-h2 source-bank__text">{q.stem || 'Source record'}</h1>
      <p className="ui-caption student-muted">{[q.topic, q.keyed ? 'MedMCQA source key' : 'Unscored', q.split].filter(Boolean).join(' · ')}</p>
      <SourceChoices key={`${q.revision}:${q.id}`} id={q.id} revision={q.revision} options={q.options} keyed={q.keyed} />
      {q.next && <LinkButton href={href(q.next)} prefetch={false} variant="secondary">Next source question</LinkButton>}
      <details className="source-bank__details">
        <summary>Source details</summary>
        <p>MedMCQA source ID <code>{q.id}</code></p>
        <p>Split {q.split}, row {q.sourceLine}</p>
        {q.sourceChoiceType && <p>Source format {q.sourceChoiceType}</p>}
        {q.conceptId && <p>Recall concept <code>{q.conceptId}</code></p>}
        {q.recallId && <p>Recall question ID <code>{q.recallId}</code></p>}
        {q.canonical !== q.id && <p><Link href={href(q.canonical)} prefetch={false}>Open the representative source record</Link></p>}
        {q.aliases.length > 0 && <ul>
          {q.aliases.map((alias) => <li key={alias}><Link href={href(alias)} prefetch={false}>{alias}</Link></li>)}
        </ul>}
        <p><a href="https://github.com/medmcqa/medmcqa">MedMCQA dataset</a></p>
        <p className="ui-caption">Source version <code>{q.sourceRevision}</code></p>
        <p className="ui-caption">Row SHA-256 <code>{q.sourceHash}</code></p>
      </details>
    </div>
  </main>;
}
