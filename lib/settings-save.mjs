/**
 * Settings preference save coordinator.
 *
 * Keeps the last server-confirmed snapshot separate from in-progress form edits so:
 * - Rapid multi-keystroke edits never corrupt the rollback snapshot.
 * - Failed saves always restore the last confirmed server preferences.
 * - Pending debounced numeric saves can be flushed on blur, pagehide, visibilitychange, or unmount.
 * - Immediate saves cancel any pending debounced timer so older edits never overwrite newer ones.
 */

export const DEFAULT_SETTINGS_DEBOUNCE_MS = 350;

export function createSettingsSaveCoordinator({
  initialConfirmed,
  save,
  onStart,
  onSuccess,
  onFailure,
  onSettled,
  debounceMs = DEFAULT_SETTINGS_DEBOUNCE_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  let confirmed = { ...initialConfirmed };
  let confirmedSeq = 0;
  let saveSeq = 0;
  let timerId = null;
  let pending = null;

  function cancelPending() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
    pending = null;
  }

  async function runSave(next) {
    const seq = ++saveSeq;
    const snapshot = { ...next };
    if (onStart) onStart(seq);
    try {
      const result = await save(snapshot);
      if (result && result.ok) {
        if (seq > confirmedSeq) {
          confirmed = snapshot;
          confirmedSeq = seq;
        }
        if (seq !== saveSeq) return false;
        if (onSuccess) onSuccess(snapshot, seq);
        return true;
      }
      if (seq !== saveSeq) return false;
      if (onFailure) {
        onFailure({
          confirmed: { ...confirmed },
          message:
            (result && typeof result.message === "string" && result.message) ||
            "Could not save settings. Check your connection and try again.",
          seq,
        });
      }
      return false;
    } catch {
      if (seq !== saveSeq) return false;
      if (onFailure) {
        onFailure({
          confirmed: { ...confirmed },
          message:
            "Could not save settings. Check your connection and try again.",
          seq,
        });
      }
      return false;
    } finally {
      if (seq === saveSeq && onSettled) {
        onSettled(seq);
      }
    }
  }

  function saveImmediate(next) {
    cancelPending();
    return runSave(next);
  }

  function scheduleDebounced(next) {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
    pending = { ...next };
    timerId = setTimer(() => {
      timerId = null;
      const toSave = pending;
      pending = null;
      if (toSave) {
        void runSave(toSave);
      }
    }, debounceMs);
  }

  function flushPending() {
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
    const toSave = pending;
    pending = null;
    if (!toSave) return null;
    return runSave(toSave);
  }

  function getConfirmed() {
    return { ...confirmed };
  }

  function patchConfirmed(partial) {
    confirmed = { ...confirmed, ...partial };
  }

  function hasPending() {
    return pending !== null;
  }

  return {
    getConfirmed,
    patchConfirmed,
    hasPending,
    cancelPending,
    scheduleDebounced,
    flushPending,
    saveImmediate,
  };
}
