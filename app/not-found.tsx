import type { Metadata } from "next";
import Link from "next/link";
import { buttonClassName } from "../components/ui/Button";
import { MakerMark } from "../components/brand/MakerMark";

export const metadata: Metadata = { title: "Page not found" };

// Shown for unknown URLs and for notFound() anywhere in the app.
export default function NotFound() {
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
        </div>
        <p className="maker-line">
          Recall · <MakerMark />
        </p>
      </article>
    </main>
  );
}
