import {buttonClassName} from './ui/Button';
import {ForecastChartHero, OmrSheetHero, StepCircle} from './svg/EditorialArt';
import {TrapUnderline} from './svg/ExamPrimitives';
import {MakerMark} from './brand/MakerMark';
import {MAKER_NAME} from '../lib/brand';

/**
 * Signed-out landing for guest mode, in the marked-script look: the pitch on
 * the left, SVG editorial OMR sheet & 7-day forecast plates on the right,
 * then three plain points with crimson circled margin steps.
 */
export default function Landing({failed, allowSignIn = false}: {failed: boolean; allowSignIn?: boolean}) {
  return (
    <main className="land">
      <header className="land-bar">
        <div style={{display: 'inline-flex', flexDirection: 'column', gap: 2}}>
          <p className="land-word" style={{margin: 0}}>Recall</p>
          <TrapUnderline width={48} />
        </div>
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
        <div className="land-art" aria-hidden="true" style={{display: 'flex', flexDirection: 'column', gap: 16, alignItems: 'center'}}>
          <OmrSheetHero />
          <ForecastChartHero />
        </div>
      </section>
      <section className="land-points" aria-label="How it works">
        <div>
          <StepCircle step={1} />
          <h2 className="home-h3">A daily paper</h2>
          <p>A short practice set, marked in red pen. Revise for NEET-PG and INI-CET without taking a timed mock.</p>
        </div>
        <div>
          <StepCircle step={2} />
          <h2 className="home-h3">A review schedule</h2>
          <p>Missed or guessed answers return sooner. Correct, confident answers are scheduled farther apart.</p>
        </div>
        <div>
          <StepCircle step={3} />
          <h2 className="home-h3">A day-30 recheck</h2>
          <p>Thirty days later, compare how you did on the same eligible questions. This measures repeat-question recall, not exam readiness.</p>
        </div>
      </section>
      <footer className="land-foot">
        <p>Recall is made by <MakerMark /></p>
        <p>© 2026 {MAKER_NAME}</p>
      </footer>
    </main>
  );
}
