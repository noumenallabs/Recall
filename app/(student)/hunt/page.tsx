import { redirect } from "next/navigation";
import { requireStudent } from "../../../lib/traps";

export const dynamic = "force-dynamic";

export default async function HuntPage({
  searchParams,
}: {
  searchParams?: Promise<{ subject?: string | string[] }>;
}) {
  await requireStudent();
  const params = searchParams ? await searchParams : {};
  const raw = Array.isArray(params.subject)
    ? params.subject[0]
    : params.subject;
  const subject = typeof raw === "string" ? raw.trim() : "";
  if (subject) redirect(`/bank/${encodeURIComponent(subject)}`);
  redirect("/bank");
}
