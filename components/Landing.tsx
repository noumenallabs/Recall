import { buttonClassName } from "./ui/Button";
import {
  ForecastChartHero,
  OmrSheetHero,
  StepCircle,
} from "./svg/EditorialArt";
import { TrapUnderline } from "./svg/ExamPrimitives";
import { MakerMark } from "./brand/MakerMark";
import { MAKER_NAME } from "../lib/brand";

/**
 * Signed-out landing for guest mode, in the marked-script look: the pitch on
 * the left, SVG editorial OMR sheet & 7-day forecast plates on the right,
 * then three plain points with crimson circled margin steps.
 */
export default function Landing({
  failed,
  allowSignIn = false,
}: {
  failed: boolean;
  allowSignIn?: boolean;
}) {
  return (
    <main className="land">
      <header className="land-bar">
        <div className="land-bar__inner">
          <div
            style={{ display: "inline-flex", flexDirection: "column", gap: 2 }}
          >
            <p className="land-word">Recall</p>
            <TrapUnderline width={48} />
          </div>
        </div>
      </header>
      <section className="land-hero">
        <div className="land-pitch">
          <h1 className="land-h1">
            NEET-PG and INI-CET practice that remembers what you miss
          </h1>
          <p className="land-lede">
            Answer a question, see why, and it comes back when you’re about to
            forget it.
          </p>
          {failed ? (
            <p className="notice" role="alert">
              Recall couldn’t start. Try again.
            </p>
          ) : null}
          <form method="post" action="/start" className="land-form">
            <button
              type="submit"
              aria-describedby="start-note guest-note"
              className={buttonClassName("primary", "lg", "land-start")}
            >
              Get started
            </button>
            <p className="land-note" id="start-note">
              No setup and no test first: your home screen and today’s paper are
              ready.
            </p>
            <p className="land-note" id="guest-note">
              No email needed. Your answers are saved to a guest profile tied to
              this browser; clearing its cookies can cut off access.
            </p>
            {allowSignIn ? (
              <a className="land-sign-in" href="/sign-in">
                Sign in with an invite
              </a>
            ) : null}
          </form>
        </div>
        <div
          className="land-art"
          aria-hidden="true"
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            alignItems: "center",
          }}
        >
          <OmrSheetHero />
          <ForecastChartHero />
        </div>
      </section>
      <section className="land-points" aria-label="How it works">
        <div>
          <StepCircle step={1} />
          <h2 className="home-h3">Say how sure you are</h2>
          <p>
            Sure but wrong is a trap. Traps come back first, so the mistakes
            that cost marks get fixed.
          </p>
        </div>
        <div>
          <StepCircle step={2} />
          <h2 className="home-h3">Misses come back tomorrow</h2>
          <p>
            What you got right comes back further apart. Today’s paper is 20
            questions, picked for you.
          </p>
        </div>
        <div>
          <StepCircle step={3} />
          <h2 className="home-h3">See what stuck after 30 days</h2>
          <p>
            Take the optional 20-question baseline and it comes back once, a
            month later. It measures what you remember, not exam readiness.
          </p>
        </div>
      </section>
      <footer className="land-foot">
        <p>
          Recall is made by <MakerMark />
        </p>
        <p>© 2026 {MAKER_NAME}</p>
      </footer>
    </main>
  );
}
