import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {mockResult, mockReview, requireStudent} from '../../../../../lib/traps';
import {FocusHeader} from '../../../../../components/student/FocusHeader';
import {MockBreakdown} from '../../../../../components/student/MockBreakdown';
import {EmptyState, LinkButton, OptionButton} from '../../../../../components/ui';

export const metadata: Metadata = {title: 'Mock review'};

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const letter = (i: number) => String.fromCharCode(65 + i);
const CONFIDENCE: Record<'sure' | 'unsure' | 'guess', string> = {sure: 'Sure', unsure: 'Unsure', guess: 'Guess'};

/** Persisted "Where the marks went" breakdown plus wrong answers from a submitted mock, Sure misses first. */
export default async function MockReviewPage({params}: {params: Promise<{session: string}>}) {
  await requireStudent();
  const {session} = await params;
  if (!UUID.test(session)) notFound();
  // Both RPCs enforce student ownership and submitted status; refused for an unsubmitted mock or another student's session.
  const [result, items] = await Promise.all([
    mockResult(session).catch(() => null),
    mockReview(session).catch(() => null),
  ]);
  if (items === null && result === null) notFound();
  const wrongItems = items ?? [];
  const sureCount = wrongItems.filter((it) => it.confidence === 'sure').length;

  return (
    <main className="student-main">
      <div className="student-stack focus-session">
        <FocusHeader label="Mock review" exitHref="/mock" />
        {result ? <MockBreakdown result={result} headingLevel="h1" /> : null}

        <section className="student-section" aria-labelledby="wrong-answers-h">
          {result ? (
            <h2 id="wrong-answers-h" className="ui-heading">Wrong answers</h2>
          ) : (
            <h1 id="wrong-answers-h" className="student-h1">Wrong answers</h1>
          )}
          {wrongItems.length === 0 ? (
            <EmptyState
              title="No wrong answers in this mock."
              body="Skipped questions aren’t shown here."
              action={<LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>}
            />
          ) : (
            <>
              <p className="ui-small student-muted ui-num">
                {wrongItems.length} {wrongItems.length === 1 ? 'question' : 'questions'}
                {sureCount > 0 ? `, ${sureCount} marked Sure (shown first)` : ''}.
              </p>
              {sureCount > 0 && !result ? (
                <LinkButton href={`/practice?mock=${session}`} size="lg" className="student-cta">
                  Practise the Sure misses
                </LinkButton>
              ) : null}
              <ol className="student-list" aria-label="Wrong answers">
                {wrongItems.map((it) => (
                  <li key={it.itemIndex} className="ui-card student-section">
                    <p className="ui-small student-muted ui-num">
                      Q{it.itemIndex + 1} · {it.subject} · {it.title}
                      {it.confidence ? ` · You chose ${CONFIDENCE[it.confidence]}` : ''}
                    </p>
                    <p className="q2-stem">{it.stem}</p>
                    <div className="student-stack" role="list">
                      {it.options.map((o, i) => {
                        const isKey = it.answerIndices.includes(i);
                        const picked = it.selectedIndices.includes(i);
                        return (
                          <div role="listitem" key={i}>
                            <OptionButton
                              letter={letter(i)}
                              state={isKey ? 'correct' : picked ? 'wrong' : 'dimmed'}
                              disabled
                              compact
                            >
                              {o.text}
                            </OptionButton>
                            {o.rationale && (isKey || picked) ? (
                              <section className={isKey ? 'q2-why q2-why--ok' : 'q2-why q2-why--wrong'}>
                                <p>
                                  <strong>{isKey ? `Why ${letter(i)}.` : `Why not ${letter(i)}.`}</strong> {o.rationale}
                                </p>
                              </section>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ol>
              <LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
