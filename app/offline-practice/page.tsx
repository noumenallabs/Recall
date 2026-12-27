import type { Metadata } from "next";
import { OfflinePracticeShell } from "../../components/student/OfflinePracticeShell";

export const metadata: Metadata = { title: "Today’s paper · Offline" };

/** Static shell precached by public/sw.js; loads profile-scoped daily pack from IndexedDB on the client. */
export default function OfflinePracticePage() {
  return <OfflinePracticeShell />;
}
