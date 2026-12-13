import type {Metadata} from 'next';
import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {bankConcepts, requireStudent} from '../../../../lib/traps';
import {byTitle, practiceHref} from '../../../../lib/bank-links';
import {LinkButton, SubjectMark} from '../../../../components/ui';
import {ChartTip} from '../../../../components/student/charts/ChartTip';
import {ConceptExplorer} from '../../../../components/student/charts/ConceptExplorer';
import {CoverageBar, CoverageLegend} from '../../../../components/student/charts/CoverageBar';

export const dynamic = 'force-dynamic';

export async function generateMetadata({params}: {params: Promise<{subject: string}>}): Promise<Metadata> {
  const raw = (await params).subject;
  let subject = raw;
  try { subject = decodeURIComponent(raw); } catch { /* the page itself handles a bad link */ }
  return {title: `${subject} questions`};
}

const n = (x: number) => x.toLocaleString('en-IN');

/** One subject: practise all of it (new, mistakes or random), or find a concept on the map or in the list. */
export default async function BankSubjectPage({params}: {params: Promise<{subject: string}>}) {
  await requireStudent();
  const subject = decodeURIComponent((await params).subject);
  const found = await bankConcepts(subject);
  if (!found) redirect('/');
  if (found.length === 0) notFound();
  const concepts = byTitle(found);
  const total = concepts.reduce((s, c) => s + c.total, 0);
  const answered = concepts.reduce((s, c) => s + c.answered, 0);
  const correct = concepts.reduce((s, c) => s + c.correct, 0);
  const wrong = concepts.reduce((s, c) => s + c.wrong, 0);
  return (
    <main className="student-main">
      <div className="student-stack">
        <p className="ui-caption"><Link href="/bank">All questions</Link></p>
        <div className="subject-head">
          <SubjectMark subject={subject} size={56} />
          <h1 className="student-h1">{subject}</h1>
        </div>
        <p className="student-muted">
          {n(total)} {total === 1 ? 'question' : 'questions'} in {n(concepts.length)} {concepts.length === 1 ? 'concept' : 'concepts'}.{' '}
          {answered === 0 ? 'None answered yet.' : `${n(answered)} answered${wrong > 0 ? `, ${n(wrong)} to fix` : ''}.`}
        </p>
        <ChartTip>
          <CoverageBar right={correct} wrong={wrong} total={total} label={subject} />
        </ChartTip>
        <CoverageLegend />
        <div className="student-cta-group">
          {answered < total ? (
            <LinkButton href={practiceHref({subject}, 'unseen')} size="lg" className="student-cta">
              New questions ({n(total - answered)})
            </LinkButton>
          ) : null}
          {wrong > 0 ? (
            <LinkButton href={practiceHref({subject}, 'wrong')} variant={answered < total ? 'secondary' : 'primary'} size="lg" className="student-cta">
              Fix my mistakes ({n(wrong)})
            </LinkButton>
          ) : null}
          <LinkButton href={practiceHref({subject}, 'all')} variant="secondary" size="lg" className="student-cta">
            Random from all {n(total)}
          </LinkButton>
        </div>
        <ConceptExplorer subject={subject} concepts={concepts} />
      </div>
    </main>
  );
}
