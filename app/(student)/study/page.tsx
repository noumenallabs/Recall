import type { Metadata } from "next";
import { requireStudent } from "../../../lib/traps";
import { StudyFlow } from "../../../components/student/StudyFlow";
import { nextCard } from "../../../lib/traps";

export const metadata: Metadata = { title: "Study" };

export const dynamic = "force-dynamic";

export default async function StudyPage() {
  await requireStudent();
  const card = (await nextCard())?.value ?? null;
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <StudyFlow initial={card} />
    </main>
  );
}
