"use client";

import { ErrorView } from "../components/errors/ErrorView";

// Catches errors in any page outside the student area (landing, review desk, readiness).
export default function Error({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorView error={error} retry={retry} />;
}
