import { redirect } from "next/navigation";
import { requireStudent } from "../../../lib/traps";

export const dynamic = "force-dynamic";

/** Legacy route: confident-miss review now lives at /practice?queue=confident_misses. */
export default async function BlindSpotsPage() {
  await requireStudent();
  redirect("/practice?queue=confident_misses");
}
