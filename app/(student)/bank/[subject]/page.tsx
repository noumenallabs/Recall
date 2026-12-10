import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {bankConcepts, requireStudent} from '../../../../lib/traps';
import type {BankFilter} from '../../../../lib/traps';
import {LinkButton} from '../../../../components/ui';

export const dynamic = 'force-dynamic';

const n = (x: number) => x.toLocaleString('en-IN');

function practiceHref(target: {subject?: string; concept?: string}, filter: BankFilter) {
  const q = new URLSearchParams();
  if (target.subject) q.set('subject', target.subject);
  if (target.concept) q.set('concept', target.concept);
  q.set('filter', filter);
  return `/bank/practice?${q}`;
}

/** One subject: practise all of it (unseen, wrong or everything), or pick a concept. */
export default async function BankSubjectPage({params}: {params: Promise<{subject: string}>}) {
  await requireStudent();
  const subject = decodeURIComponent((await params).subject);
  const concepts = await bankConcepts(subject);
  if (!concepts) redirect('/');
  if (concepts.length === 0) notFound();
  const total = concepts.reduce((s, c) => s + c.total, 0);
  const answered = concepts.reduce((s, c) => s + c.answered, 0);
  const wrong = concepts.reduce((s, c) => s + c.wrong, 0);
  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-caption"><Link href="/bank">All questions</Link></p>
        <h1 className="student-h1">{subject}</h1>
        <p className="student-muted">
          {n(total)} {total === 1 ? 'question' : 'questions'} in {n(concepts.length)} {concepts.length === 1 ? 'concept' : 'concepts'}. {n(answered)} answered, {n(wrong)} wrong last time.
        </p>
        <div className="student-cta-group">
          {answered < total ? (
            <LinkButton href={practiceHref({subject}, 'unseen')} size="lg" className="student-cta">
              New questions ({n(total - answered)})
            </LinkButton>
          ) : null}
          {wrong > 0 ? (
            <LinkButton href={practiceHref({subject}, 'wrong')} variant="secondary" size="lg" className="student-cta">
              Fix my mistakes ({n(wrong)})
            </LinkButton>
          ) : null}
          <LinkButton href={practiceHref({subject}, 'all')} variant="secondary" size="lg" className="student-cta">
            Mix of everything
          </LinkButton>
        </div>
        <h2 className="student-h2">By concept</h2>
        <ul className="student-list">
          {concepts.map((c) => (
            <li key={c.conceptId}>
              <Link className="student-row" href={practiceHref({concept: c.conceptId}, c.answered < c.total ? 'unseen' : 'all')}>
                <div className="student-row__main">
                  <p className="student-row__title">{c.title}</p>
                  <p className="ui-caption student-muted">
                    {n(c.answered)} of {n(c.total)} answered{c.wrong > 0 ? ` · ${n(c.wrong)} wrong` : ''}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
