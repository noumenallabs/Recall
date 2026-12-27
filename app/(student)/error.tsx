"use client";

import { ErrorView } from "../../components/errors/ErrorView";

// Inside the student layout, so the app bar and tabs stay and the student can move on.
export default function StudentError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorView error={error} retry={retry} inApp />;
}
