import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { bankSubjectBundle, requireStudent } from "../../../../lib/traps";
import { byTitle } from "../../../../lib/bank-links";
import { SubjectMark } from "../../../../components/ui/SubjectMark";
import { ChartTip } from "../../../../components/student/charts/ChartTip";
import {
  CoverageBar,
  CoverageLegend,
} from "../../../../components/student/charts/CoverageBar";
import { SubjectPracticeShell } from "../../../../components/student/SubjectPracticeShell";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subject: string }>;
}): Promise<Metadata> {
  const raw = (await params).subject;
  let subject = raw;
  try {
    subject = decodeURIComponent(raw);
  } catch {
    /* the page itself handles a bad link */
  }
  return { title: `${subject} questions` };
}

const n = (x: number) => x.toLocaleString("en-IN");

/** One subject: practise all of it (new, mistakes or random), or find a concept on the map or in the list. */
export default async function BankSubjectPage({
  params,
}: {
  params: Promise<{ subject: string }>;
}) {
  await requireStudent();
  const subject = decodeURIComponent((await params).subject);
  const bundle = await bankSubjectBundle(subject);
  const found = bundle?.concepts ?? null;
  const poolCounts = bundle?.poolCounts ?? null;
  const savedSize = bundle?.savedSize ?? 20;
  if (!found) throw new Error("Failed to load subject concepts.");
  if (found.length === 0) notFound();
  const concepts = byTitle(found);
  const total = concepts.reduce((s, c) => s + c.total, 0);
  const answered = concepts.reduce((s, c) => s + c.answered, 0);
  const correct = concepts.reduce((s, c) => s + c.correct, 0);
  const wrong = concepts.reduce((s, c) => s + c.wrong, 0);
  const overview = (
    <>
      <p className="ui-caption">
        <Link className="student-back" href="/bank">
          All questions
        </Link>
      </p>
      <div className="subject-head">
        <SubjectMark subject={subject} size={56} />
        <h1 className="rd-h1">{subject}</h1>
      </div>
      <p className="student-muted">
        {n(total)} {total === 1 ? "question" : "questions"} in{" "}
        {n(concepts.length)} {concepts.length === 1 ? "concept" : "concepts"}.{" "}
        {answered === 0
          ? "None answered yet."
          : `${n(answered)} answered${wrong > 0 ? `, ${n(wrong)} to fix` : ""}.`}
      </p>
      <div className="rd-subject-coverage">
        <ChartTip>
          <CoverageBar
            right={correct}
            wrong={wrong}
            total={total}
            label={subject}
          />
        </ChartTip>
        <CoverageLegend />
      </div>
    </>
  );
  return (
    <main id="main-content" tabIndex={-1} className="student-main rd-bank-page">
      <SubjectPracticeShell
        subject={subject}
        concepts={concepts}
        poolCounts={poolCounts}
        initialSetSize={savedSize}
        overview={overview}
      />
    </main>
  );
}
