export declare const DEFAULT_SETTINGS_DEBOUNCE_MS: number;

export type SettingsSaveResult = { ok: true } | { ok: false; message?: string };

export type SettingsSaveFailure<T> = {
  confirmed: T;
  message: string;
  seq: number;
};

export type SettingsSaveCoordinator<T extends Record<string, unknown>> = {
  getConfirmed: () => T;
  patchConfirmed: (partial: Partial<T>) => void;
  hasPending: () => boolean;
  cancelPending: () => void;
  scheduleDebounced: (next: T) => void;
  flushPending: () => Promise<boolean> | null;
  saveImmediate: (next: T) => Promise<boolean>;
};

export declare function createSettingsSaveCoordinator<
  T extends Record<string, unknown>,
>(options: {
  initialConfirmed: T;
  save: (next: T) => Promise<SettingsSaveResult>;
  onStart?: (seq: number) => void;
  onSuccess?: (saved: T, seq: number) => void;
  onFailure?: (failure: SettingsSaveFailure<T>) => void;
  onSettled?: (seq: number) => void;
  debounceMs?: number;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (id: ReturnType<typeof setTimeout>) => void;
}): SettingsSaveCoordinator<T>;
