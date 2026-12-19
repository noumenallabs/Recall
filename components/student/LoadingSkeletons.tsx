import {Skeleton, SkeletonContainer} from '../ui';

const WEEK_BAR_HEIGHTS = ['22%', '36%', '28%', '78%', '44%', '56%', '64%'] as const;

/**
 * Geometry-matched Home loading skeleton aligned with Today.tsx and the approved Stitch mockup.
 * Preserves top bar and bottom navigation in app/loading.tsx while rendering placeholders for
 * the greeting header, Today's paper ring card, 7-bar This week chart card, and subject treemap.
 */
export function HomeSkeleton() {
  return (
    <SkeletonContainer label="Loading home" className="h2-home">
      <div className="h2-home__col">
        <div className="h2-home__header" style={{gap: 8, paddingBottom: 2}}>
          <Skeleton width={140} height={14} radius="pill" />
          <div style={{display: 'grid', gap: 8, paddingTop: 2}}>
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
          <div className="h2-primary__body" style={{gap: 12}}>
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
                <span className="ui-skeleton--inner ui-skeleton--circle" style={{width: 16, height: 16}} />
                <span className="ui-skeleton--inner" style={{width: 64, height: 14}} />
                <span className="ui-skeleton--inner ui-skeleton--pill" style={{width: 40, height: 10}} />
              </div>
            </div>
            <div className="sk-treemap__col-5">
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--55">
                <span className="ui-skeleton--inner ui-skeleton--circle" style={{width: 16, height: 16}} />
                <span className="ui-skeleton--inner" style={{width: 80, height: 14}} />
                <span className="ui-skeleton--inner ui-skeleton--pill" style={{width: 34, height: 10}} />
              </div>
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--45">
                <span className="ui-skeleton--inner ui-skeleton--circle" style={{width: 16, height: 16}} />
                <span className="ui-skeleton--inner" style={{width: 96, height: 14}} />
                <span className="ui-skeleton--inner ui-skeleton--pill" style={{width: 34, height: 10}} />
              </div>
            </div>
            <div className="sk-treemap__col-3">
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--68">
                <span className="ui-skeleton--inner ui-skeleton--circle" style={{width: 16, height: 16}} />
                <span className="ui-skeleton--inner" style={{width: 48, height: 14}} />
                <span className="ui-skeleton--inner ui-skeleton--pill" style={{width: 28, height: 10}} />
              </div>
              <div className="ui-skeleton sk-treemap__tile sk-treemap__tile--32">
                <span className="ui-skeleton--inner ui-skeleton--circle" style={{width: 14, height: 14}} />
                <span className="ui-skeleton--inner" style={{width: 48, height: 12}} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </SkeletonContainer>
  );
}

/**
 * Shared fallback skeleton for all routes under app/(student)/ without a bespoke loading.tsx.
 */
export function StudentFallbackSkeleton() {
  return (
    <main className="student-main">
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
    </main>
  );
}

/**
 * Mark sheet (/progress) loading skeleton matching ProgressView geometry.
 */
export function ProgressSkeleton() {
  return (
    <main className="student-main">
      <SkeletonContainer label="Loading mark sheet" className="ms2">
        <div className="ms2-header" aria-hidden="true">
          <Skeleton width={156} height={32} />
          <Skeleton width={120} height={14} radius="pill" />
        </div>

        <div className="ms2-tiles" aria-hidden="true">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="ms2-tile sk-ms-tile">
              <Skeleton width={56} height={36} radius={idx === 0 ? 'pill' : 'sm'} />
              <Skeleton width="76%" height={12} radius="pill" />
            </div>
          ))}
        </div>

        <div className="sk-row--tight" aria-hidden="true">
          <Skeleton width={88} height={34} radius="pill" />
          <Skeleton width={96} height={34} radius="pill" />
          <Skeleton width={82} height={34} radius="pill" />
        </div>

        <section className="ms2-section" aria-hidden="true">
          <div className="ms2-section__head">
            <Skeleton width={104} height={18} />
            <Skeleton width={76} height={12} radius="pill" />
          </div>
          <div className="ms2-subjects">
            {[78, 64, 86, 58, 72].map((w, idx) => (
              <div key={idx} className="ms2-subj-row">
                <Skeleton width={`${w * 0.45}%`} height={16} />
                <Skeleton width={36} height={13} radius="pill" style={{marginLeft: 'auto'}} />
                <Skeleton width={34} height={14} radius="pill" />
                <Skeleton width={68} height={8} radius="pill" />
                <Skeleton width={38} height={13} radius="pill" />
              </div>
            ))}
          </div>
        </section>

        <section className="ms2-section" aria-hidden="true">
          <Skeleton width={132} height={18} />
          <div className="sk-list" style={{marginTop: 6}}>
            {[72, 54, 36, 48].map((w, idx) => (
              <div key={idx} className="sk-row">
                <Skeleton width={104} height={14} />
                <Skeleton width={`${w}%`} height={10} radius="pill" />
                <Skeleton width={24} height={14} radius="pill" />
              </div>
            ))}
          </div>
        </section>
      </SkeletonContainer>
    </main>
  );
}

/**
 * Questions bank (/bank) loading skeleton matching BankPage + SetBuilder + BankFilterList geometry.
 */
export function BankSkeleton() {
  return (
    <main className="student-main rd-bank-page">
      <SkeletonContainer label="Loading questions">
        <div className="rd-bank-head" aria-hidden="true">
          <Skeleton width={136} height={30} />
          <div className="sk-row--tight">
            <Skeleton width={76} height={14} radius="pill" />
            <Skeleton width={116} height={14} radius="pill" />
          </div>
        </div>

        <div className="sk-bank-builder" aria-hidden="true">
          <Skeleton width={148} height={16} />
          <Skeleton width={18} height={18} radius="circle" />
        </div>

        <div className="rd-bank-wrap" aria-hidden="true">
          <div className="rd-bank-search">
            <Skeleton width={18} height={18} radius="circle" />
            <Skeleton width="62%" height={16} />
          </div>

          <div className="rd-bank-chips">
            {[62, 82, 84, 68].map((w, idx) => (
              <Skeleton key={idx} width={w} height={34} radius="pill" />
            ))}
          </div>

          <div className="rd-bank-list" style={{marginTop: 14}}>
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
      </SkeletonContainer>
    </main>
  );
}

/**
 * Focus-mode practice loading skeleton for /practice and /bank/practice.
 * Intentionally omits BottomNav and StudentAppBar to match live focus-mode session chrome.
 */
export function PracticeSkeleton({label = 'Loading practice session'}: {label?: string}) {
  return (
    <main className="student-main">
      <SkeletonContainer label={label} className="student-stack focus-session q2-session">
        <div className="q2-header" aria-hidden="true">
          <div className="q2-header__close">
            <Skeleton width={22} height={22} radius="circle" />
          </div>
          <div className="q2-header__segments" style={{gridTemplateColumns: 'repeat(10, minmax(0, 1fr))'}}>
            {Array.from({length: 10}, (_, i) => (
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

        <div className="sk-practice-footer" aria-hidden="true">
          <Skeleton width="100%" height={50} radius="md" />
        </div>
      </SkeletonContainer>
    </main>
  );
}
