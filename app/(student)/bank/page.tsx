import { randomBytes } from "node:crypto";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  bankPoolSourceCounts,
  bankSourceCounts,
  bankSubjects,
  getSetSize,
  listReleasedContrasts,
  recentCustomRuns,
  requireStudent,
  studentPrefs,
} from "../../../lib/traps";
import { parseBankTab, type BankTab } from "../../../lib/bank-tabs";
import type { BankChipFilter } from "../../../components/student/BankFilterList";
import { BankHub } from "../../../components/student/BankHub";
import { BankSkeleton } from "../../../components/student/LoadingSkeletons";

export const metadata: Metadata = { title: "Questions" };

export const dynamic = "force-dynamic";

const n = (x: number) => x.toLocaleString("en-IN");

function parseFilter(raw: string | string[] | undefined): BankChipFilter {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === "fix" || val === "started" || val === "new") return val;
  return "all";
}

async function BankContent({
  initialFilter,
  initialTab,
}: {
  initialFilter: BankChipFilter;
  initialTab: BankTab;
}) {
  const [subjects, poolCounts, savedSize, contrasts, prefs, recentRuns] =
    await Promise.all([
      bankSubjects(),
      bankPoolSourceCounts(null, null, "any").then(
        (c) => c ?? bankSourceCounts(null),
      ),
      getSetSize(),
      listReleasedContrasts(),
      studentPrefs(),
      recentCustomRuns(5),
    ]);
  if (!subjects) throw new Error("Failed to load question bank subjects.");
  if (!subjects) redirect("/");
  const defaultProfile = prefs?.exam === "inicet" ? "ini-cet" : "neet-pg";
  const total = subjects.reduce((s, x) => s + x.total, 0);
  const answered = subjects.reduce((s, x) => s + x.answered, 0);
  const correct = subjects.reduce((s, x) => s + x.correct, 0);
  const pct = answered > 0 ? Math.round((correct / answered) * 100) : 0;
  const savedSeed = randomBytes(16).toString("hex");
  const nowMs = Date.now();

  return (
    <>
      <div className="rd-bank-head">
        <h1 className="rd-h1">Questions</h1>
        <div className="rd-bank-head__links">
          <Link href="/mock" className="rd-link">
            Timed mock
          </Link>
          <Link href="/settings/paused" className="rd-link">
            Paused cards
          </Link>
          {subjects.length > 0 ? (
            <Link
              href="/progress"
              className="rd-link rd-num rd-bank-head__stat"
            >
              {n(answered)} answered{answered > 0 ? ` · ${pct}% right` : ""}
            </Link>
          ) : null}
        </div>
      </div>

      <BankHub
        subjects={subjects}
        total={total}
        poolCounts={poolCounts}
        savedSize={savedSize}
        contrasts={contrasts ?? []}
        recentRuns={recentRuns ?? []}
        nowMs={nowMs}
        initialFilter={initialFilter}
        initialTab={initialTab}
        savedSeed={savedSeed}
        defaultProfile={defaultProfile}
      />
    </>
  );
}

/** Questions: every released question, by subject, plus saved bookmarks and look-alike contrast cards. */
export default async function BankPage({
  searchParams,
}: {
  searchParams?: Promise<{
    f?: string | string[];
    subject?: string | string[];
    tab?: string | string[];
  }>;
}) {
  await requireStudent();
  const params = searchParams ? await searchParams : {};
  const rawSubject = Array.isArray(params.subject)
    ? params.subject[0]
    : params.subject;
  const requestedSubject =
    typeof rawSubject === "string" ? rawSubject.trim() : "";
  if (requestedSubject)
    redirect(`/bank/${encodeURIComponent(requestedSubject)}`);

  const initialFilter = parseFilter(params?.f);
  const initialTab = parseBankTab(params?.tab);

  return (
    <main id="main-content" tabIndex={-1} className="student-main rd-bank-page">
      <Suspense fallback={<BankSkeleton />}>
        <BankContent initialFilter={initialFilter} initialTab={initialTab} />
      </Suspense>
    </main>
  );
}
