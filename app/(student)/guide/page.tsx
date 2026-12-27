import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideView } from "../../../components/student/GuideView";
import { onboardingEnabled, type ExamKey } from "../../../lib/onboarding";
import { onboardingState, requireStudent } from "../../../lib/traps";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "How Recall works",
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function GuidePage({
  searchParams,
}: {
  searchParams: Search;
}) {
  if (!onboardingEnabled()) notFound();
  await requireStudent();

  const [state, query] = await Promise.all([onboardingState(), searchParams]);
  const exam: ExamKey = state?.exam === "inicet" ? "inicet" : "neetpg";
  const targetSitting = state?.targetSitting ?? null;
  const from = typeof query.from === "string" ? query.from : null;

  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <GuideView exam={exam} targetSitting={targetSitting} from={from} />
    </main>
  );
}
