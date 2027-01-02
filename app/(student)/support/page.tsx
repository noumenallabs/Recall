import type {Metadata} from 'next';
import {AppBar} from '../../../components/ui/AppBar';
import {SupportCenter} from '../../../components/student/SupportCenter';
import {parseBugReportCategory, sanitizeBugDigest, sanitizeBugRoute} from '../../../lib/support';
import {runAsStudent, studyProfile} from '../../../lib/traps';

export const metadata: Metadata = {title: 'Help and Support'};
export const dynamic = 'force-dynamic';

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function SupportPage({searchParams}: {searchParams: Search}) {
  const [profile, params] = await Promise.all([runAsStudent(() => studyProfile()), searchParams]);
  const examMode = profile?.exam === 'inicet' ? 'inicet' : 'neetpg';
  const sourceRoute = sanitizeBugRoute(params.from);
  const initialCategory = parseBugReportCategory(params.category) ?? undefined;
  const errorDigest = sanitizeBugDigest(params.digest);

  return (
    <main id="main-content" tabIndex={-1} className="student-main support-page">
      <div className="student-stack">
        <AppBar
          as="p"
          title=""
          backHref="/settings"
          backLabel="Settings"
          className="rd-settings-subbar"
        />
        <header className="student-section">
          <h1 className="rd-h1">Help and Support</h1>
          <p className="ui-small student-muted">
            Find quick answers or report an app, sync, or account issue.
          </p>
        </header>
        <SupportCenter
          examMode={examMode}
          sourceRoute={sourceRoute}
          initialCategory={initialCategory}
          errorDigest={errorDigest}
        />
      </div>
    </main>
  );
}
