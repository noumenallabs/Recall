"use client";

import "./globals.css";
import { ErrorView } from "../components/errors/ErrorView";

// Replaces the root layout when it fails, so it brings its own document, styles and title.
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <html lang="en-IN">
      <body>
        <title>Something went wrong · Recall</title>
        <ErrorView error={error} retry={retry} />
      </body>
    </html>
  );
}
