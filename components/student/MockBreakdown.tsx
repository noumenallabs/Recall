import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import {LinkButton} from '../ui';
import type {ServerMockResult} from '../../lib/traps';
import {practiceHref, subjectPracticeHref} from '../../lib/bank-links';

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * "Where the marks went" diagnostic breakdown for a submitted timed mock.
 * Rendered immediately after submission in ServerMockFlow and persisted on /mock/review/[session].
 */
export function MockBreakdown({
  result,
  showReviewLink = false,
  headingLevel = 'h1',
}: {
  result: ServerMockResult;
  showReviewLink?: boolean;
  headingLevel?: 'h1' | 'h2';
}) {
  const confRows = [
    {label: 'Sure', stat: result.byConfidence.sure},
    {label: 'Unsure', stat: result.byConfidence.unsure},
    {label: 'Guess', stat: result.byConfidence.guess},
    {label: 'Unmarked', stat: result.byConfidence.unmarked},
  ].filter((r) => r.stat.right + r.stat.wrong > 0);
  const guessRatePct = result.guessAccuracy.rate !== null
    ? Math.round(result.guessAccuracy.rate > 1 ? result.guessAccuracy.rate : result.guessAccuracy.rate * 100)
    : null;
  const breakEvenPct = Math.round(
    result.guessAccuracy.breakEvenRate > 1 ? result.guessAccuracy.breakEvenRate : result.guessAccuracy.breakEvenRate * 100,
  );
  const Heading = headingLevel;

  return (
    <div className="student-stack">
      <header className="student-section">
        <p className="ui-small student-muted">{result.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · Server-graded</p>
        <Heading className={headingLevel === 'h1' ? 'student-h1' : 'ui-heading'}>Where the marks went</Heading>
        <p className="ui-num">
          <strong>{fmtMarks(result.score)} / {fmtMarks(result.maxScore)}</strong> · {result.correct} right, {result.wrong} wrong, {result.skipped} skipped.
        </p>
      </header>

      {confRows.length > 0 ? (
        <section className="ui-card student-section" aria-label="Marks by confidence">
          <h2 className="ui-heading">By confidence</h2>
          <table className="student-table">
            <thead>
              <tr>
                <th scope="col">Confidence</th>
                <th scope="col">Right</th>
                <th scope="col">Wrong</th>
                <th scope="col">Net marks</th>
              </tr>
            </thead>
            <tbody>
              {confRows.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  <td className="ui-num">{row.stat.right}</td>
                  <td className={`ui-num${row.label === 'Sure' && row.stat.wrong > 0 ? ' msheet-pen' : ''}`}>
                    {row.stat.wrong}
                  </td>
                  <td className="ui-num">{row.stat.marks >= 0 ? `+${fmtMarks(row.stat.marks)}` : fmtMarks(row.stat.marks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {showReviewLink && result.wrong > 0 ? (
        <LinkButton href={`/mock/review/${result.sessionId}`} variant="secondary">
          Review wrong answers
        </LinkButton>
      ) : null}

      {result.confidentMisses.count > 0 ? (
        <section className="ui-card student-section" aria-label="Confident misses">
          <h2 className="ui-heading">Sure, but wrong</h2>
          <p className="ui-num">
            <strong>{result.confidentMisses.count}</strong> {result.confidentMisses.count === 1 ? 'question' : 'questions'} cost{' '}
            <strong className="msheet-pen">−{fmtMarks(result.confidentMisses.marksLost)}</strong> marks.
          </p>
          <ul className="student-list">
            {result.confidentMisses.items.slice(0, 8).map((it) => (
              <li key={it.itemId}>
                <Link
                  href={practiceHref({subject: it.subject, concept: it.conceptId}, 'all')}
                  className="student-row student-row--link"
                  aria-label={`Practise ${it.title} (${it.subject})`}
                >
                  <span className="student-row__title">{it.title}</span>
                  <span className="student-actions-row">
                    <span className="ui-small student-muted">{it.subject}</span>
                    <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <LinkButton href={`/practice?mock=${result.sessionId}`} size="lg" className="student-cta">
            Practise these misses
          </LinkButton>
        </section>
      ) : null}

      <section className="ui-card student-section" aria-label="Guessing vs break-even">
        <h2 className="ui-heading">Guessing vs break-even</h2>
        {result.guessAccuracy.answered === 0 ? (
          <p className="ui-small student-muted">You did not mark any answers as Guess.</p>
        ) : (
          <p className="ui-small ui-num">
            <strong>{result.guessAccuracy.correct} of {result.guessAccuracy.answered}</strong> guesses right ({guessRatePct}%).
            Break-even for {result.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} is {breakEvenPct}%.
          </p>
        )}
      </section>

      {result.recurringTopics.length > 0 ? (
        <section className="ui-card student-section" aria-label="Recurring topics missed">
          <h2 className="ui-heading">Missed across multiple mocks</h2>
          <ul className="student-list">
            {result.recurringTopics.map((t) => (
              <li key={t.conceptId}>
                <Link
                  href={practiceHref({subject: t.subject, concept: t.conceptId}, 'all')}
                  className="student-row student-row--link"
                  aria-label={`Practise ${t.title} (${t.subject}, missed in ${t.mocksMissed} mocks)`}
                >
                  <div className="student-row__main">
                    <span className="student-row__title">{t.title}</span>
                    <span className="ui-small student-muted">{t.subject}</span>
                  </div>
                  <div className="student-actions-row">
                    <span className="ui-small ui-num">{t.mocksMissed} mocks</span>
                    <ChevronRight size={16} className="ms2-chev" aria-hidden="true" />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {result.bySubject.length > 0 ? (
        <section className="ui-card student-section" aria-label="Per-subject breakdown">
          <h2 className="ui-heading">By subject</h2>
          <table className="student-table">
            <thead>
              <tr>
                <th scope="col">Subject</th>
                <th scope="col">Right</th>
                <th scope="col">Wrong</th>
                <th scope="col">Skipped</th>
              </tr>
            </thead>
            <tbody>
              {result.bySubject.map((s) => (
                <tr key={s.subject}>
                  <th scope="row">
                    <Link
                      href={subjectPracticeHref(s.subject, {hasWrong: s.wrong > 0})}
                      className="student-link"
                      aria-label={`Practise ${s.subject} (${s.correct} right, ${s.wrong} wrong, ${s.skipped} skipped)`}
                    >
                      {s.subject}
                    </Link>
                  </th>
                  <td className="ui-num">{s.correct}</td>
                  <td className="ui-num">{s.wrong}</td>
                  <td className="ui-num">{s.skipped}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
