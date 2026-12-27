"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buttonClassName } from "../ui/Button";
import { MakerMark } from "../brand/MakerMark";

const DEFAULT_SUPPORT_EMAIL = "support@noumenallabs.com";

function buildSupportHref(digest: string | null): string {
  const configuredUrl = process.env.NEXT_PUBLIC_SUPPORT_URL?.trim();
  if (configuredUrl && /^(https?:\/\/|mailto:|\/)/i.test(configuredUrl)) {
    if (digest && configuredUrl.startsWith("mailto:")) {
      const sep = configuredUrl.includes("?") ? "&" : "?";
      return `${configuredUrl}${sep}subject=${encodeURIComponent(`Recall error (${digest})`)}&body=${encodeURIComponent(`Error reference: ${digest}\n\nWhat happened:\n`)}`;
    }
    return configuredUrl;
  }
  const email =
    process.env.NEXT_PUBLIC_SUPPORT_EMAIL?.trim() || DEFAULT_SUPPORT_EMAIL;
  const subject = digest
    ? `Recall error (${digest})`
    : "Recall support request";
  const body = digest
    ? `Error reference: ${digest}\n\nWhat happened:\n`
    : "What happened:\n";
  return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/**
 * Shared body of the error pages. Server errors arrive with a generic message and a digest that
 * matches the server log, so the digest is shown as a reference and the message is not.
 */
export function ErrorView({
  error,
  retry,
  inApp = false,
}: {
  error: unknown;
  retry: () => void;
  inApp?: boolean;
}) {
  const digest =
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
      ? error.digest
      : null;
  const [copied, setCopied] = useState(false);
  const supportHref = buildSupportHref(digest);

  useEffect(() => {
    console.error(error);
  }, [error]);

  async function copyDigest() {
    if (!digest) return;
    try {
      await navigator.clipboard.writeText(digest);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Fallback when clipboard permissions are unavailable.
      setCopied(false);
    }
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={inApp ? "student-main" : "accessmain"}
    >
      <article className="error-view">
        <p className="eyebrow">RECALL</p>
        <h1>Something went wrong</h1>
        <p>
          This page couldn’t load. Your answers that were already checked are
          saved.
        </p>
        <div className="error-view__actions">
          <button
            type="button"
            className={buttonClassName("primary")}
            onClick={() => retry()}
          >
            Try again
          </button>
          <Link href="/" className={buttonClassName("secondary")}>
            Back to Recall
          </Link>
          <a href={supportHref} className={buttonClassName("ghost")}>
            Contact support
          </a>
        </div>
        {digest ? (
          <div className="error-view__ref-row">
            <p className="error-view__ref">
              Reference: <code>{digest}</code>
            </p>
            <button
              type="button"
              className={buttonClassName("secondary", "md")}
              onClick={() => void copyDigest()}
            >
              {copied ? "Copied reference" : "Copy reference"}
            </button>
            <span className="sr-only" role="status" aria-live="polite">
              {copied ? "Error reference copied to clipboard." : ""}
            </span>
          </div>
        ) : null}
        <p className="maker-line">
          Recall · <MakerMark />
        </p>
      </article>
    </main>
  );
}
