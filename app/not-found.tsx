import type { Metadata } from "next";
import Link from "next/link";
import { buttonClassName } from "../components/ui/Button";
import { MakerMark } from "../components/brand/MakerMark";
import { buildSupportHref } from "../lib/support";
import { myRole } from "../lib/traps";

export const metadata: Metadata = { title: "Page not found" };

// Shown for unknown URLs and for notFound() anywhere in the app.
export default async function NotFound() {
  let isStudent = false;
  try {
    isStudent = (await myRole()) === "student";
  } catch {
    isStudent = false;
  }
  const supportHref = buildSupportHref({ subject: "Recall broken link (404)" });

  return (
    <main id="main-content" tabIndex={-1} className="accessmain">
      <article className="error-view">
        <p className="eyebrow">RECALL</p>
        <h1>Page not found</h1>
        <p>
          This link doesn’t lead anywhere in Recall. It may be old, or mistyped.
        </p>
        <div className="error-view__actions">
          <Link href="/" className={buttonClassName("primary")}>
            Back to Recall
          </Link>
          {isStudent ? (
            <Link href="/support" className={buttonClassName("secondary")}>
              Contact support
            </Link>
          ) : (
            <a href={supportHref} className={buttonClassName("secondary")}>
              Contact support
            </a>
          )}
        </div>
        <p className="maker-line">
          Recall · <MakerMark />
        </p>
      </article>
    </main>
  );
}
