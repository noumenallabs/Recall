// Pure resilient wrapper for student server actions: retries once on transport
// errors and classifies server-action version skew vs network failures.

export type ActionFailure = {
  ok: false;
  message: string;
  sessionExpired?: boolean;
  versionChanged?: boolean;
  networkError?: boolean;
  versionSkew?: boolean;
};

function succeeded(result: unknown): boolean {
  return !(result && typeof result === 'object' && 'ok' in result && result.ok === false);
}

export function createResilient<A extends unknown[], R>(
  action: (...args: A) => Promise<R>,
  options: {onSuccess?: () => void; retryDelayMs?: number} = {},
): (...args: A) => Promise<R | ActionFailure> {
  const retryDelayMs = options.retryDelayMs ?? 800;
  return async (...args: A) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await action(...args);
        if (succeeded(result)) options.onSuccess?.();
        return result;
      } catch (error) {
        const text = error instanceof Error ? error.message : '';
        if (/server action/i.test(text)) {
          return {
            ok: false,
            message: 'Recall was updated. Reload the page to continue; your answers so far are saved.',
            versionSkew: true,
          };
        }
        if (attempt >= 1) {
          return {
            ok: false,
            message: 'Could not reach Recall. Check your connection and try again.',
            networkError: true,
          };
        }
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      }
    }
  };
}
