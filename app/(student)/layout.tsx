import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { StudentShell } from "../../components/student/StudentShell";
import { myRole } from "../../lib/traps";
import { onboardingEnabled } from "../../lib/onboarding";

export const dynamic = "force-dynamic";

export default async function StudentLayout({
  children,
}: {
  children: ReactNode;
}) {
  const role = await myRole();
  if (role !== "student") redirect("/");
  return (
    <StudentShell showGuide={onboardingEnabled()}>{children}</StudentShell>
  );
}
