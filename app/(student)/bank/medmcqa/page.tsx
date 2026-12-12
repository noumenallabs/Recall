import Link from 'next/link';
import {browseSourceBank} from '../../../../lib/source-bank';
import {requireStudent} from '../../../../lib/traps';
import {Button, LinkButton} from '../../../../components/ui';
import './source-bank.css';

const number = (n: number) => n.toLocaleString('en-IN');
const filter = (x: unknown) => typeof x === 'string' ? x.trim().slice(0, 100) : '';

export default async function MedMcqaBank({searchParams}: {searchParams: Promise<Record<string, string | string[] | undefined>>}) {
  await requireStudent();
  const params = await searchParams;
  const subject = filter(params.subject);
  const query = filter(params.q);
  const parsed = typeof params.after === 'string' && /^\d{1,10}$/.test(params.after) ? Number(params.after) : 0;
  const after = parsed < 2147483647 ? parsed : 0;
  const catalog = await browseSourceBank(subject || null, query || null, after);
  const rows = catalog?.rows.slice(0, 40) ?? [];
  const next = catalog && catalog.rows.length > 40 ? rows.at(-1)?.ordinal : undefined;

  return <main className="student-main">
    <div className="student-stack">
      <p className="ui-caption"><Link href="/bank">All questions</Link></p>
      <h1 className="student-h1">MedMCQA</h1>
      {catalog ? <>
        <p className="student-muted">{number(catalog.total)} source questions. Source practice is separate from your Recall progress.</p>
        <form className="source-bank__filters" action="/bank/medmcqa">
          <label>Subject
            <select name="subject" defaultValue={subject} className="ui-input">
              <option value="">All subjects</option>
              {catalog.subjects.map((entry) => <option key={entry.name} value={entry.name}>{entry.name} ({number(entry.count)})</option>)}
            </select>
          </label>
          <label>Search questions
            <input name="q" defaultValue={query} maxLength={100} type="search" className="ui-input" />
          </label>
          <Button type="submit">Search</Button>
        </form>
        {rows.length ? <ul className="student-list">
          {rows.map((row) => <li key={row.id}>
            <Link className="student-row" href={`/bank/medmcqa/${row.id}?version=${catalog.revision}`} prefetch={false}>
              <div className="student-row__main">
                <p className="student-row__title">{row.stem || 'Source record'}</p>
                <p className="ui-caption student-muted">
                  {[row.subject, row.topic, row.keyed ? 'Source-keyed' : 'Unscored', row.alias ? 'Related source record' : null].filter(Boolean).join(' · ')}
                </p>
              </div>
            </Link>
          </li>)}
        </ul> : <p className="student-muted">No questions match these filters.</p>}
        <div className="student-cta-group">
          {after > 0 && <LinkButton href={{pathname: '/bank/medmcqa', query: {subject, q: query}}} variant="secondary">First page</LinkButton>}
          {next !== undefined && <LinkButton href={{pathname: '/bank/medmcqa', query: {subject, q: query, after: next}}} prefetch={false}>Next page</LinkButton>}
        </div>
      </> : <p className="student-muted">The MedMCQA catalog is unavailable.</p>}
    </div>
  </main>;
}
