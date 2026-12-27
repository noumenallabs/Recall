export type ActionFailure = {
  ok: false;
  message: string;
  sessionExpired?: boolean;
  versionChanged?: boolean;
  networkError?: boolean;
  versionSkew?: boolean;
};

export type ResilientOptions = {
  onSuccess?: () => void;
  retryDelayMs?: number;
  noRetry?: boolean;
};

function succeeded(result: unknown): boolean {
  return !(
    result &&
    typeof result === "object" &&
    "ok" in result &&
    result.ok === false
  );
}

/**
 * Wraps a server action so transport errors retry once and resolve to a typed Failure
 * (`networkError: true`) instead of throwing, while server-action version mismatches
 * resolve immediately with `versionSkew: true` without retrying.
 */
export function createResilient<A extends unknown[], R>(
  action: (...args: A) => Promise<R>,
  options: ResilientOptions = {},
): (...args: A) => Promise<R | ActionFailure> {
  const { onSuccess, retryDelayMs = 800, noRetry = false } = options;
  return async (...args: A) => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return {
        ok: false,
        message: "Could not reach Recall. Check your connection and try again.",
        networkError: true,
      };
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await action(...args);
        if (succeeded(result)) onSuccess?.();
        return result;
      } catch (error) {
        const text = error instanceof Error ? error.message : "";
        if (/server action/i.test(text)) {
          return {
            ok: false,
            message:
              "Recall was updated. Reload the page to continue; your answers so far are saved.",
            versionSkew: true,
          };
        }
        if (
          noRetry ||
          attempt >= 1 ||
          (typeof navigator !== "undefined" && navigator.onLine === false)
        ) {
          return {
            ok: false,
            message:
              "Could not reach Recall. Check your connection and try again.",
            networkError: true,
          };
        }
        if (retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
      }
    }
  };
}
