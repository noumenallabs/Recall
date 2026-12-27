import { Skeleton, SkeletonContainer } from "../ui/Skeleton";

const WEEK_BAR_HEIGHTS = [
  "22%",
  "36%",
  "28%",
  "78%",
  "44%",
  "56%",
  "64%",
] as const;

/**
 * Geometry-matched Home loading skeleton aligned with Today.tsx and the approved Stitch mockup.
 * Rendered inside <main className="student-main"> in app/page.tsx while StudentHomeContent streams.
 */
export function HomeSkeleton() {
  return (
    <SkeletonContainer label="Loading home" className="h2-home">
      <div className="h2-home__col">
        <div className="h2-home__header sk-home-header">
          <Skeleton width={140} height={14} radius="pill" />
          <div className="sk-home-title">
            <Skeleton width="72%" height={28} />
            <Skeleton width="56%" height={28} />
          </div>
        </div>

        <section className="h2-card h2-primary" aria-hidden="true">
          <div className="h2-primary__ring">
            <div className="sk-ring">
              <Skeleton width={20} height={16} />
              <Skeleton width={36} height={10} radius="pill" />
            </div>
            <Skeleton width={76} height={12} radius="pill" />
          </div>
          <div className="h2-primary__body sk-home-body">
            <Skeleton width="100%" height={46} radius="md" />
            <Skeleton width={116} height={14} radius="pill" />
          </div>
        </section>

        <section className="h2-card h2-tw" aria-hidden="true">
          <div className="h2-tw__head">
            <Skeleton width={96} height={16} />
            <Skeleton width={64} height={12} radius="pill" />
          </div>
          <div className="sk-week-box">
            <Skeleton width={68} height={10} radius="pill" />
            <div className="sk-week-bars">
              {WEEK_BAR_HEIGHTS.map((height, idx) => (
                <div key={idx} className="sk-week-col">
                  <Skeleton height={height} className="sk-week-bar" />
                  <Skeleton width={12} height={10} radius="pill" />
                </div>
              ))}
            </div>
          </div>
          <div className="h2-tw__legend">
            <Skeleton width={10} height={10} />
            <Skeleton width={96} height={12} radius="pill" />
          </div>
        </section>
      </div>

      <div className="h2-home__col">
        <section className="h2-bank" aria-hidden="true">
          <div className="h2-bank__head">
            <Skeleton width={144} height={16} />
            <Skeleton width={96} height={12} radius="pill" />
          </div>
          <div className="sk-treemap">
            <div className="sk-treemap__col-4">
              <div className="ui-skeleton sk-treemap__tile">
                <span className="ui-skeleton--inner ui-skeleton--circle sk-inner-dot" />
                <span className="ui-skeleton--inner sk-inner-title--md" />
                <span className="ui-skeleton--inner ui-skeleton--pill sk-inner-sub--lg" />
              </div>
            </div>
            <div className="sk-treemap__col-5">
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--55">
                <span className="ui-skeleton--inner ui-skeleton--circle sk-inner-dot" />
                <span className="ui-skeleton--inner sk-inner-title--lg" />
                <span className="ui-skeleton--inner ui-skeleton--pill sk-inner-sub--md" />
              </div>
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--45">
                <span className="ui-skeleton--inner ui-skeleton--circle sk-inner-dot" />
                <span className="ui-skeleton--inner sk-inner-title--xl" />
                <span className="ui-skeleton--inner ui-skeleton--pill sk-inner-sub--md" />
              </div>
            </div>
            <div className="sk-treemap__col-3">
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--68">
                <span className="ui-skeleton--inner ui-skeleton--circle sk-inner-dot" />
                <span className="ui-skeleton--inner sk-inner-title--sm" />
                <span className="ui-skeleton--inner ui-skeleton--pill sk-inner-sub--sm" />
              </div>
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--32">
                <span className="ui-skeleton--inner ui-skeleton--circle sk-inner-dot--sm" />
                <span className="ui-skeleton--inner sk-inner-title--xs" />
              </div>
            </div>
          </div>
        </section>
      </div>
    </SkeletonContainer>
  );
}

/**
 * Shared fallback skeleton for student routes, rendered inside the route's <main> landmark.
 */
export function StudentFallbackSkeleton() {
  return (
    <SkeletonContainer label="Loading page" className="sk-page">
      <div className="sk-header" aria-hidden="true">
        <Skeleton width={110} height={14} radius="pill" />
        <Skeleton width={210} height={28} />
      </div>

      <section className="sk-card" aria-hidden="true">
        <Skeleton width="45%" height={18} />
        <Skeleton width="100%" height={14} />
        <Skeleton width="82%" height={14} />
        <Skeleton width="100%" height={46} radius="md" />
      </section>

      <section className="sk-card" aria-hidden="true">
        <div className="sk-row">
          <Skeleton width={132} height={16} />
          <Skeleton width={64} height={12} radius="pill" />
        </div>
        <div className="sk-list">
          {[74, 62, 80, 56].map((pct, idx) => (
            <div key={idx} className="sk-list__item">
              <Skeleton width={`${pct}%`} height={16} />
              <Skeleton width={48} height={14} radius="pill" />
            </div>
          ))}
        </div>
      </section>
    </SkeletonContainer>
  );
}

/**
 * Mark sheet (/progress) loading skeleton matching ProgressView geometry,
 * rendered inside the route's <main className="student-main"> landmark.
 */
export function ProgressSkeleton() {
  return (
    <SkeletonContainer label="Loading mark sheet" className="ms2">
      <div className="ms2-grid" aria-hidden="true">
        <div className="ms2-col ms2-col--primary">
          <div className="ms2-header">
            <div className="ms2-header__main">
              <Skeleton width={156} height={32} />
              <Skeleton width={120} height={14} radius="pill" />
            </div>
            <div className="ms2-export sk-ms-export">
              <Skeleton width={56} height={14} radius="pill" />
            </div>
          </div>

          <div className="ms2-tiles">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="ms2-tile sk-ms-tile">
                <Skeleton
                  width={56}
                  height={36}
                  radius={idx === 0 ? "pill" : "sm"}
                />
                <Skeleton width="76%" height={12} radius="pill" />
              </div>
            ))}
          </div>

          <div className="sk-row--tight">
            <Skeleton width={88} height={34} radius="pill" />
            <Skeleton width={96} height={34} radius="pill" />
            <Skeleton width={82} height={34} radius="pill" />
          </div>

          <section className="ms2-section">
            <div className="ms2-section__head">
              <Skeleton width={104} height={18} />
              <Skeleton width={76} height={12} radius="pill" />
            </div>
            <div className="ms2-subjects">
              {[78, 64, 86, 58, 72].map((w, idx) => (
                <div key={idx} className="ms2-subj-row">
                  <Skeleton width={`${w * 0.45}%`} height={16} />
                  <Skeleton
                    width={36}
                    height={13}
                    radius="pill"
                    className="sk-ml-auto"
                  />
                  <Skeleton width={34} height={14} radius="pill" />
                  <Skeleton width={68} height={8} radius="pill" />
                  <Skeleton width={38} height={13} radius="pill" />
                </div>
              ))}
            </div>
          </section>
        </div>

        <div className="ms2-col ms2-col--secondary">
          <section className="ms2-section">
            <Skeleton width={132} height={18} />
            <div className="sk-list sk-list--spaced">
              {[72, 54, 36, 48].map((w, idx) => (
                <div key={idx} className="sk-row">
                  <Skeleton width={104} height={14} className="sk-no-shrink" />
                  <div className="sk-ms-reason-track">
                    <Skeleton width={`${w}%`} height={10} radius="pill" />
                  </div>
                  <Skeleton
                    width={24}
                    height={14}
                    radius="pill"
                    className="sk-no-shrink"
                  />
                </div>
              ))}
            </div>
          </section>

          <div className="ms2-links">
            {[148, 128].map((w, idx) => (
              <div key={idx} className="ms2-link-row sk-ms-link-row">
                <Skeleton width={w} height={15} />
                <Skeleton
                  width={52}
                  height={13}
                  radius="pill"
                  className="sk-ml-auto"
                />
                <Skeleton width={14} height={14} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </SkeletonContainer>
  );
}

/**
 * Questions bank (/bank) loading skeleton matching BankPage + BankHub + SetBuilder + BankFilterList geometry,
 * rendered inside the route's <main className="student-main rd-bank-page"> landmark.
 */
export function BankSkeleton() {
  return (
    <SkeletonContainer label="Loading questions">
      <div className="rd-bank-head" aria-hidden="true">
        <Skeleton width={136} height={30} />
        <div className="sk-row--tight">
          <Skeleton width={76} height={14} radius="pill" />
          <Skeleton width={116} height={14} radius="pill" />
        </div>
      </div>

      <div className="rd-bank-hub" aria-hidden="true">
        <div className="ui-segmented">
          {[56, 44, 68].map((w, idx) => (
            <div
              key={idx}
              className={
                idx === 0
                  ? "ui-segmented__item sk-bank-tab sk-bank-tab--active"
                  : "ui-segmented__item sk-bank-tab"
              }
            >
              <Skeleton width={w} height={14} radius="pill" />
              <Skeleton width={18} height={13} radius="pill" />
            </div>
          ))}
        </div>

        <div className="rd-bank-grid">
          <div className="rd-bank-builder">
            <div className="sk-bank-builder">
              <Skeleton width={148} height={16} />
              <Skeleton width={18} height={18} radius="circle" />
            </div>
          </div>

          <div className="rd-bank-wrap">
            <div className="rd-bank-search">
              <Skeleton width={18} height={18} radius="circle" />
              <Skeleton width="62%" height={16} />
            </div>

            <div className="rd-bank-chips">
              {[62, 82, 84, 68].map((w, idx) => (
                <Skeleton key={idx} width={w} height={36} radius="pill" />
              ))}
            </div>

            <div className="rd-bank-list sk-bank-list">
              {[54, 42, 60, 48, 56, 44].map((w, idx) => (
                <div key={idx} className="sk-bank-row">
                  <Skeleton width={34} height={34} radius="sm" />
                  <div className="sk-bank-row__body">
                    <div className="sk-row">
                      <Skeleton width={`${w}%`} height={16} />
                      <Skeleton width={56} height={18} radius="pill" />
                    </div>
                    <Skeleton width="42%" height={12} radius="pill" />
                    <Skeleton width="100%" height={6} radius="pill" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </SkeletonContainer>
  );
}

/**
 * Focus-mode practice loading skeleton for /practice, /bank/practice, and /offline-practice,
 * rendered inside the route's <main className="student-main"> landmark.
 * Intentionally omits BottomNav and StudentAppBar to match live focus-mode session chrome.
 */
export function PracticeSkeleton({
  label = "Loading practice session",
}: {
  label?: string;
}) {
  return (
    <>
      <SkeletonContainer
        label={label}
        className="student-stack focus-session q2-session"
      >
        <div className="q2-header" aria-hidden="true">
          <div className="q2-header__close">
            <Skeleton width={22} height={22} radius="circle" />
          </div>
          <div className="q2-header__segments sk-practice-segments">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} height={4} radius="pill" />
            ))}
          </div>
          <Skeleton width={32} height={14} radius="pill" />
        </div>

        <div className="q2-meta-row" aria-hidden="true">
          <Skeleton width={88} height={22} radius="pill" />
          <Skeleton width={112} height={22} radius="pill" />
        </div>

        <div className="q2-question" aria-hidden="true">
          <div className="sk-practice-stem">
            <Skeleton width="100%" height={20} />
            <Skeleton width="94%" height={20} />
            <Skeleton width="86%" height={20} />
            <Skeleton width="58%" height={20} />
          </div>

          <div className="q2-options">
            {[72, 60, 82, 66].map((w, idx) => (
              <div key={idx} className="sk-practice-opt">
                <Skeleton width={26} height={26} radius="circle" />
                <Skeleton width={`${w}%`} height={16} />
              </div>
            ))}
          </div>
        </div>
      </SkeletonContainer>

      <div className="student-sticky q2-sticky" aria-hidden="true">
        <Skeleton width="100%" height={50} radius="sm" />
      </div>
    </>
  );
}
