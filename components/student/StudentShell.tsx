import { createHash } from "node:crypto";
import type { ReactNode } from "react";
import { BottomNav } from "../ui/BottomNav";
import { StudentAppBar } from "../ui/StudentAppBar";
import { PwaManager } from "../ui/PwaManager";
import { authConfig, verifiedUser } from "../../lib/session";
import { ProfileScope } from "./ProfileScope";
import { OfflineQueueFlusher } from "./OfflineQueueFlusher";

// An opaque, stable key for this account. The raw user id never reaches the browser.
export const profileKey = (userId: string) =>
  createHash("sha256")
    .update("recall-profile:" + userId)
    .digest("hex")
    .slice(0, 24);

export async function StudentShell({
  children,
  showGuide,
}: {
  children: ReactNode;
  showGuide: boolean;
}) {
  const user = await verifiedUser();
  const cfg = authConfig();
  const isAnonymous = Boolean(
    cfg?.guest &&
    (user as { isAnonymous?: boolean } | null)?.isAnonymous === true,
  );
  return (
    <>
      {user ? (
        <ProfileScope
          profile={profileKey(user.id)}
          guestMode={Boolean(cfg?.guest)}
          allowSignIn={Boolean(cfg?.smtp)}
          isAnonymous={isAnonymous}
        />
      ) : null}
      <StudentAppBar showGuide={showGuide} />
      <PwaManager />
      <OfflineQueueFlusher />
      {children}
      <BottomNav />
    </>
  );
}
