// Keeps preloaded pages honest. Tabs are preloaded (components/ui/useTabWarmup) and kept for up to 5
// minutes, and some writes cannot refresh pages from the server: during a paper, baseline or recheck
// a server-side revalidatePath would redraw the session screen under the student. So the client
// notes each write here, and components/FreshAfterChange refreshes at a safe moment: at once on an
// ordinary page, or on arrival at the next page after a session. `epoch` counts finished refreshes,
// so the tab warm-up loads tabs again after the refresh cleared them.

let changed = false;
let epoch = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function markDataChanged() {
  changed = true;
  emit();
}

/** Returns whether data changed since the last call, and clears the mark. */
export function takeDataChanged(): boolean {
  const was = changed;
  changed = false;
  return was;
}

export function hasDataChanged(): boolean {
  return changed;
}

export function bumpRefreshEpoch() {
  epoch += 1;
  emit();
}

export function refreshEpoch(): number {
  return epoch;
}

export function subscribeFreshness(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
