import Link from 'next/link';
import {LinkButton} from '../ui/Button';
import type {ServerMockResult} from '../../lib/traps';
import {formatAllottedSeconds, formatTotalDuration, getTargetSeconds} from '../../lib/pacing';
import {formatSignedMarks, mockSwitchTakeaway} from '../../lib/answer-changes';
import {formatDay} from './format';
import {FocusHeader} from './FocusHeader';

function fmtMarks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Persisted "Where the marks went" scorecard for a submitted timed mock (§7.2).
 * Shared by /mock/result/[session] and the /preview/mock-result design-system preview.
 */
export function MockScoreReport({
  result,
  exitHref = '/traps',
}: {
  result: ServerMockResult;
  exitHref?: string;
}) {
  const confRows = [
    {label: 'Sure', stat: result.byConfidence.sure},
    {label: 'Unsure', stat: result.byConfidence.unsure},
    {label: 'Guess', stat: result.byConfidence.guess},
    {label: 'Unmarked', stat: result.byConfidence.unmarked},
  ].filter((r) => r.stat.right + r.stat.wrong > 0);
  const guessRatePct = result.guessAccuracy.rate !== null ? Math.round(result.guessAccuracy.rate * 100) : null;
  const breakEvenPct = Math.round(result.guessAccuracy.breakEvenRate * 100);

  const timing = result.timing ?? null;
  const hasTiming = Boolean(timing && timing.measuredCount > 0 && timing.avgSecPerQuestion !== null);
  const targetSec = timing?.targetSecPerQuestion ?? getTargetSeconds(result.profileId);
  const answerChanges = result.answerChanges ?? null;
  const hasAnswerChanges = Boolean(answerChanges && answerChanges.trackedCount > 0);
  const netTone = answerChanges
    ? answerChanges.netMarks < 0
      ? 'trap'
      : answerChanges.netMarks > 0
        ? 'ok'
        : 'muted'
    : 'muted';
  const submittedDay = result.submittedAt ? formatDay(result.submittedAt.slice(0, 10)) : null;

  return (
    <div className="student-stack focus-session">
      <FocusHeader label="Mock results" exitHref={exitHref} />
      <header className="student-section">
        <p className="ui-small student-muted">
          {result.customBlock ? 'Custom block · ' : ''}
          {result.profileId === 'ini-cet' ? 'INI-CET' : 'NEET-PG'} · Server-graded
          {submittedDay ? ` · ${submittedDay}` : ''}
          {result.customBlock?.subjectSummary ? ` · ${result.customBlock.subjectSummary}` : ''}
        </p>
        <h1 className="student-h1">Where the marks went</h1>
        <p className="msheet-score__value mp-report-score">
          {fmtMarks(result.score)}{' '}<small>/{fmtMarks(result.maxScore)}</small>
        </p>
        <p className="ui-small student-muted ui-num">
          {result.correct} right, {result.wrong} wrong, {result.skipped} skipped.
        </p>
      </header>

      <div className="mp-report-actions ui-print-hide">
        {result.wrong > 0 ? (
          <LinkButton href={`/practice?mock=${result.sessionId}&scope=wrong`}>
            Practise {result.wrong} wrong {result.wrong === 1 ? 'question' : 'questions'}
          </LinkButton>
        ) : null}
        {result.skipped > 0 ? (
          <LinkButton
            href={`/practice?mock=${result.sessionId}&scope=wrong_or_skipped`}
            variant={result.wrong > 0 ? 'secondary' : 'primary'}
          >
            Practise wrong &amp; skipped ({result.wrong + result.skipped})
          </LinkButton>
        ) : null}
        <LinkButton href={`/mock/review/${result.sessionId}`} variant="secondary">
          Review paper
        </LinkButton>
      </div>

      {hasTiming && timing ? (
        <section className="ui-card student-section" aria-label="Mock pacing">
          <h2 className="ui-heading">Pacing</h2>
          <p className="ui-small ui-num">
            <strong>{formatTotalDuration(timing.totalElapsedMs)}</strong> total ·{' '}
            <strong>{Math.round(timing.avgSecPerQuestion!)}s</strong> avg per question ({targetSec}s target) ·{' '}
            <strong>{timing.overtimeCount}</strong> slow (&gt;{targetSec}s) ·{' '}
            <strong className={timing.rushedWrongCount > 0 ? 'msheet-pen' : undefined}>{timing.rushedWrongCount}</strong> rushed wrong (&lt;20s).
          </p>
          {timing.bySection.length > 0 ? (
            <div className="msheet-table-wrap" role="group" tabIndex={0} aria-label="Pacing by section, scrollable table">
              <table className="msheet-table">
                <thead>
                  <tr>
                    <th scope="col">Section</th>
                    <th scope="col" className="msheet-num">Time used</th>
                    <th scope="col" className="msheet-num">Allotted</th>
                    <th scope="col" className="msheet-num">Avg / Q</th>
                    <th scope="col" className="msheet-num">Overtime</th>
                  </tr>
                </thead>
                <tbody>
                  {timing.bySection.map((sec) => (
                    <tr key={sec.index}>
                      <th scope="row">{sec.label}</th>
                      <td className="msheet-num ui-num">{sec.elapsedMs !== null ? formatTotalDuration(sec.elapsedMs) : '–'}</td>
                      <td className="msheet-num ui-num">{formatAllottedSeconds(sec.allottedSeconds)}</td>
                      <td className="msheet-num ui-num">{sec.avgSecPerQuestion !== null ? `${Math.round(sec.avgSecPerQuestion)}s` : '–'}</td>
                      <td className={`msheet-num ui-num${sec.overtimeCount > 0 ? ' msheet-pen' : ''}`}>{sec.overtimeCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      {hasAnswerChanges && answerChanges ? (
        <section className="ui-card student-section mp-changes-card" aria-label="Answer changes">
          <div className="mp-changes-card__head">
            <h2 className="ui-heading">Answer changes</h2>
            <span className="mp-changes-card__net ui-num" data-tone={netTone}>
              {formatSignedMarks(answerChanges.netMarks)} net marks from switching
            </span>
          </div>
          <div className="msheet-table-wrap" role="group" tabIndex={0} aria-label="Answer changes breakdown, scrollable table">
            <table className="msheet-table">
              <thead>
                <tr>
                  <th scope="col">Switch type</th>
                  <th scope="col" className="msheet-num">Questions</th>
                  <th scope="col" className="msheet-num">Mark impact</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Right to wrong</th>
                  <td className="msheet-num ui-num" data-tone={answerChanges.rightToWrong > 0 ? 'trap' : 'muted'}>
                    {answerChanges.rightToWrong}
                  </td>
                  <td className="msheet-num ui-num" data-tone={answerChanges.rightToWrongMarks < 0 ? 'trap' : 'muted'}>
                    {formatSignedMarks(answerChanges.rightToWrongMarks)}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Wrong to right</th>
                  <td className="msheet-num ui-num" data-tone={answerChanges.wrongToRight > 0 ? 'ok' : 'muted'}>
                    {answerChanges.wrongToRight}
                  </td>
                  <td className="msheet-num ui-num" data-tone={answerChanges.wrongToRightMarks > 0 ? 'ok' : 'muted'}>
                    {formatSignedMarks(answerChanges.wrongToRightMarks)}
                  </td>
                </tr>
                <tr>
                  <th scope="row">Wrong to wrong</th>
                  <td className="msheet-num ui-num student-muted">{answerChanges.wrongToWrong}</td>
                  <td className="msheet-num ui-num student-muted">0</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="ui-small student-muted">{mockSwitchTakeaway(answerChanges)}</p>
          <div className="mp-changes-card__links ui-print-hide">
            {answerChanges.totalChanged > 0 ? (
              <Link
                href={`/mock/review/${result.sessionId}?filter=changed`}
                className="mp-changes-card__link mp-changes-card__link--primary"
              >
                Review {answerChanges.totalChanged} changed {answerChanges.totalChanged === 1 ? 'answer' : 'answers'}
              </Link>
            ) : null}
            <Link href="/progress#answer-switching" className="mp-changes-card__link">
              See lifetime trend on Mark sheet
            </Link>
          </div>
        </section>
      ) : null}

      <div className={result.confidentMisses.count > 0 ? 'mp-report-grid' : undefined}>
        <section className="ui-card student-section" aria-label="Marks by confidence">
          <h2 className="ui-heading">By confidence</h2>
          <div className="msheet-table-wrap" role="group" tabIndex={0} aria-label="Marks by confidence, scrollable table">
            <table className="msheet-table">
              <thead>
                <tr>
                  <th scope="col">Confidence</th>
                  <th scope="col" className="msheet-num">Right</th>
                  <th scope="col" className="msheet-num">Wrong</th>
                  <th scope="col" className="msheet-num">Net marks</th>
                </tr>
              </thead>
              <tbody>
                {confRows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td className="msheet-num ui-num">{row.stat.right}</td>
                    <td className={`msheet-num ui-num${row.label === 'Sure' && row.stat.wrong > 0 ? ' msheet-pen' : ''}`}>
                      {row.stat.wrong}
                    </td>
                    <td className="msheet-num ui-num">{row.stat.marks >= 0 ? `+${fmtMarks(row.stat.marks)}` : fmtMarks(row.stat.marks)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {result.confidentMisses.count > 0 ? (
          <section className="ui-card student-section" aria-label="Confident misses">
            <h2 className="ui-heading">Sure, but wrong</h2>
            <p className="ui-num">
              <strong>{result.confidentMisses.count}</strong> {result.confidentMisses.count === 1 ? 'question' : 'questions'} cost{' '}
              <strong className="msheet-pen">−{fmtMarks(result.confidentMisses.marksLost)}</strong> marks.
            </p>
            <ul className="student-list">
              {result.confidentMisses.items.slice(0, 8).map((it) => (
                <li key={it.itemId} className="student-row">
                  <span className="student-row__title">{it.title}</span>
                  <span className="ui-small student-muted">{it.subject}</span>
                </li>
              ))}
            </ul>
            <LinkButton
              href={`/practice?mock=${result.sessionId}&scope=sure_wrong`}
              variant="secondary"
              className="student-cta"
            >
              Practise these misses
            </LinkButton>
          </section>
        ) : null}
      </div>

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
              <li key={t.conceptId} className="student-row">
                <div className="student-row__main">
                  <span className="student-row__title">{t.title}</span>
                  <span className="ui-small student-muted">{t.subject}</span>
                </div>
                <span className="ui-small ui-num">{t.mocksMissed} mocks</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {result.bySubject.length > 0 ? (
        <section className="ui-card student-section" aria-label="Per-subject breakdown">
          <h2 className="ui-heading">By subject</h2>
          <div className="msheet-table-wrap" role="group" tabIndex={0} aria-label="Marks by subject, scrollable table">
            <table className="msheet-table">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col" className="msheet-num">Right</th>
                  <th scope="col" className="msheet-num">Wrong</th>
                  <th scope="col" className="msheet-num">Skipped</th>
                  {hasTiming ? <th scope="col" className="msheet-num">Avg time</th> : null}
                </tr>
              </thead>
              <tbody>
                {result.bySubject.map((s) => (
                  <tr key={s.subject}>
                    <th scope="row">{s.subject}</th>
                    <td className="msheet-num ui-num">{s.correct}</td>
                    <td className="msheet-num ui-num">{s.wrong}</td>
                    <td className="msheet-num ui-num">{s.skipped}</td>
                    {hasTiming ? (
                      <td className="msheet-num ui-num">
                        {s.avgSecPerQuestion != null ? `${Math.round(s.avgSecPerQuestion)}s` : '–'}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <div className="student-actions-row student-actions-row--stack ui-print-hide">
        <LinkButton href="/mock" variant="secondary">Back to Timed mock</LinkButton>
        <LinkButton href="/progress" variant="ghost" flush>See Mark sheet</LinkButton>
      </div>
    </div>
  );
}
