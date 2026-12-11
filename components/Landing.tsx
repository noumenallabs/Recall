import {buttonClassName} from './ui/Button';

/**
 * Signed-out landing for guest mode, in the marked-script look: the pitch on
 * the left, a small marked answer sheet and review schedule on the right
 * (decorative sample, hidden from screen readers), then three plain points.
 */

const SAMPLE: {chosen: number; key: number; sure: boolean}[] = [
  {chosen: 1, key: 1, sure: true},
  {chosen: 3, key: 0, sure: true},
  {chosen: 2, key: 2, sure: false},
  {chosen: 0, key: 3, sure: false},
  {chosen: 1, key: 1, sure: true},
];
const DAYS = [['Fri', 3], ['Sat', 5], ['Sun', 4], ['Mon', 11], ['Tue', 6]] as const;

export default function Landing({failed, allowSignIn = false}: {failed: boolean; allowSignIn?: boolean}) {
  return (
    <main className="land">
      <header className="land-bar">
        <p className="land-word">Recall</p>
      </header>
      <section className="land-hero">
        <div className="land-pitch">
          <h1 className="land-h1">NEET-PG practice that remembers what you miss</h1>
          <p className="land-lede">
            Answer a question, see why, and know when to review it again.
            Start with up to 20 baseline questions. You can pause after any answer you check.
          </p>
          {failed ? <p className="notice" role="alert">Recall couldn’t start. Try again.</p> : null}
          <form method="post" action="/start" className="land-form">
            <button type="submit" aria-describedby="guest-note" className={buttonClassName('primary', 'lg', 'land-start')}>Start my baseline</button>
            <p className="land-note" id="guest-note">No email needed. Your answers are saved to a guest profile on Recall. Return in this browser; clearing its cookies can cut off access.</p>
            {allowSignIn ? <a className="land-sign-in" href="/sign-in">Sign in with an invite</a> : null}
          </form>
        </div>
        <div className="land-art" aria-hidden="true">
          <div className="land-sheet">
            <p className="land-sheet__title">Today’s paper</p>
            {SAMPLE.map((q, i) => {
              const right = q.chosen === q.key;
              return (
                <div className="sheet__q" key={i}>
                  <span className="sheet__n">{i + 1}</span>
                  {[0, 1, 2, 3].map((o) => (
                    <span
                      key={o}
                      className="sheet__b"
                      data-s={o === q.chosen ? 'done' : undefined}
                      style={!right && o === q.key ? {borderColor: 'var(--pen)', borderWidth: 2} : undefined}
                    />
                  ))}
                  <span className="sheet__mark">{right ? '✓' : q.sure ? <>✗<span className="sheet__sure">sure!</span></> : '✗'}</span>
                </div>
              );
            })}
            <p className="land-score">3/5</p>
          </div>
          <div className="land-forecast">
            <p className="land-sheet__title">Scheduled for review</p>
            <div className="land-bars">
              {DAYS.map(([d, n]) => (
                <div key={d} className="forecast__day" data-peak={n === 11 ? 'true' : undefined}>
                  <span className="forecast__n">{n}</span>
                  <span className="forecast__bar" style={{height: `${n * 6}px`}} />
                  <span className="forecast__label">{d}</span>
                </div>
              ))}
            </div>
            <p className="home-hand land-forecast__note">11 scheduled for Monday.</p>
          </div>
        </div>
      </section>
      <section className="land-points" aria-label="How it works">
        <div>
          <p className="land-points__mark">1</p>
          <h2 className="home-h3">A daily paper</h2>
          <p>A short practice set, marked in red pen. Revise for NEET-PG and INI-CET without taking a timed mock.</p>
        </div>
        <div>
          <p className="land-points__mark">2</p>
          <h2 className="home-h3">A review schedule</h2>
          <p>Missed or guessed answers return sooner. Correct, confident answers are scheduled farther apart.</p>
        </div>
        <div>
          <p className="land-points__mark">3</p>
          <h2 className="home-h3">A day-30 recheck</h2>
          <p>Thirty days later, compare how you did on the same eligible questions. This measures repeat-question recall, not exam readiness.</p>
        </div>
      </section>
    </main>
  );
}
