import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authConfig, verifiedUser } from "../../lib/session";
import Access from "../access";
import { AccessShell } from "../shell";
import { MakerMark } from "../../components/brand/MakerMark";
import { buttonClassName } from "../../components/ui/Button";
import { GuestUpgradeForm } from "../../components/student/GuestUpgradeForm";

export const metadata: Metadata = { title: "Sign in" };

export const dynamic = "force-dynamic";

export default async function SignIn() {
  const config = authConfig();
  if (!config) redirect("/");
  if (!config.smtp && !config.guest) redirect("/");
  const user = await verifiedUser();
  const isGuest = Boolean(
    config.guest && (user as { isAnonymous?: boolean } | null)?.isAnonymous,
  );
  if (user && (!isGuest || !config.smtp)) redirect("/");

  if (isGuest) {
    return (
      <AccessShell title="Save your progress">
        <p className="access-byline">
          by <MakerMark />
        </p>
        <p>
          Link an email address to keep your answers, logged mistakes, and study
          schedule across devices.
        </p>
        <GuestUpgradeForm redirectTo="/" />
        <details className="access-alt">
          <summary className="access-alt__summary ui-small">
            Sign in to a different invited account
          </summary>
          <div className="access-alt__body">
            <p className="ui-small student-muted">
              Signing in to another account leaves this guest session behind
              without linking it.
            </p>
            <Access />
          </div>
        </details>
        <p className="access-back ui-small">
          <Link href="/" className="access-back__link">
            Back to Recall
          </Link>
        </p>
      </AccessShell>
    );
  }

  return (
    <AccessShell
      title={config.smtp ? "Sign in to Recall" : "Continue as a guest"}
    >
      <p className="access-byline">
        by <MakerMark />
      </p>
      {config.guest ? (
        <form method="post" action="/start" className="student-section">
          <p>
            {config.smtp
              ? "Practising in guest mode? Renew your guest session in one tap to keep studying."
              : "Your guest session ended. Renew it in one tap to continue practising and save any queued answers."}
          </p>
          <button type="submit" className={buttonClassName("primary", "lg")}>
            Renew guest session
          </button>
        </form>
      ) : null}
      {config.smtp ? (
        <>
          <p>
            {config.guest
              ? "Enter your linked or invited email to get a sign-in code."
              : "Recall is invite-only during the pilot. Enter your invited email to get a sign-in code."}
          </p>
          <Access />
        </>
      ) : null}
    </AccessShell>
  );
}
