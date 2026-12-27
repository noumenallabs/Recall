import type { Metadata } from "next";
import { mockBundle, requireStudent } from "../../../lib/traps";
import { ServerMockFlow } from "../../../components/student/ServerMockFlow";

export const metadata: Metadata = { title: "Timed mock" };

export const dynamic = "force-dynamic";

/** Server-graded timed mock: keys and rationales stay on the server until submission. */
export default async function MockExamPage() {
  await requireStudent();
  // mockBundle runs active_mock before recent_mocks(10) in one transaction so expired sessions auto-submit first.
  const bundle = await mockBundle();
  const prefs = bundle?.prefs ?? null;
  const active = bundle?.activeMock ?? null;
  const recent = bundle?.recentMocks ?? null;
  const defaultProfile = prefs?.exam === "inicet" ? "ini-cet" : "neet-pg";
  return (
    <main id="main-content" tabIndex={-1} className="student-main mp-mock-page">
      <ServerMockFlow
        defaultProfile={defaultProfile}
        initialSession={active}
        recent={recent ?? []}
      />
    </main>
  );
}
