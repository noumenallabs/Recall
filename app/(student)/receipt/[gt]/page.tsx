import type { Metadata } from "next";
import { requireStudent } from "../../../../lib/traps";
import { notFound } from "next/navigation";
import { ReceiptView } from "../../../../components/student/ReceiptView";
import { errorCode, receipt } from "../../../../lib/traps";
import type { Receipt } from "../../../../lib/traps";

export const metadata: Metadata = { title: "GT receipt" };

export const dynamic = "force-dynamic";

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ gt: string }>;
}) {
  await requireStudent();
  const { gt } = await params;
  if (!UUID.test(gt)) notFound();
  let r: Receipt | null;
  try {
    r = await receipt(gt);
  } catch (error) {
    if (errorCode(error) === "42501") notFound();
    throw error;
  }
  if (!r) throw new Error("Failed to load test receipt.");
  return (
    <main id="main-content" tabIndex={-1} className="student-main">
      <ReceiptView receipt={r} />
    </main>
  );
}
