'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {
  MAX_HIGHLIGHT_BATCH,
  chunkHighlightBatchEntries,
  hasAnyQuestionHighlights,
  highlightVersionKey,
  mergeQuestionHighlights,
  normalizeQuestionHighlights,
  type QuestionHighlights,
  type TextRange,
} from '../../lib/question-tools';
import type {StudentActions} from './actions';

export type HighlightSyncStatus = 'idle' | 'saving' | 'saved' | 'error';

const EMPTY_HIGHLIGHTS: QuestionHighlights = {stem: [], rationales: {}};
const SAVE_DEBOUNCE_MS = 350;

type HighlightActions = Partial<
  Pick<
    StudentActions,
    'saveQuestionHighlightsAction' | 'saveQuestionHighlightsBatchAction' | 'getQuestionHighlightsAction'
  >
>;

/**
 * Whether useQuestionHighlights needs to call getQuestionHighlightsAction for the current item.
 * Skips the server action whenever the RPC already embedded `highlights` (including explicit `null`),
 * and falls back only when the field is absent (`undefined`, e.g. during a rolling deploy).
 */
export function shouldFetchQuestionHighlights(
  initialHighlights: QuestionHighlights | null | undefined,
): boolean {
  return initialHighlights === undefined;
}

/**
 * Synchronously normalizes embedded highlights for first-paint rendering,
 * returning null when absent or empty.
 */
export function resolveInitialQuestionHighlights(
  initialHighlights: QuestionHighlights | null | undefined,
): QuestionHighlights | null {
  if (!initialHighlights) return null;
  const clean = normalizeQuestionHighlights(initialHighlights);
  return hasAnyQuestionHighlights(clean) ? clean : null;
}

/**
 * Manages version-scoped stem and rationale highlights with optimistic UI updates,
 * debounced server persistence, flush-on-navigation/unmount, and sync status reporting.
 */
export function useQuestionHighlights({
  act,
  active,
  itemId,
  versionId,
  initialHighlights,
  preview = false,
}: {
  act: HighlightActions;
  active: boolean;
  itemId: string | null;
  versionId: string | null;
  initialHighlights?: QuestionHighlights | null;
  preview?: boolean;
}) {
  const [byKey, setByKey] = useState<Record<string, QuestionHighlights>>({});
  const [syncStatusByKey, setSyncStatusByKey] = useState<Record<string, HighlightSyncStatus>>({});

  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const fetchedKeysRef = useRef<Set<string>>(new Set());
  const activeKey = itemId && versionId ? highlightVersionKey(itemId, versionId) : null;
  const hasStoredActive = activeKey ? Object.prototype.hasOwnProperty.call(byKey, activeKey) : false;
  const embeddedActive =
    activeKey && !hasStoredActive && !dirtyKeysRef.current.has(activeKey)
      ? resolveInitialQuestionHighlights(initialHighlights)
      : null;

  const byKeyRef = useRef<Record<string, QuestionHighlights>>({});
  byKeyRef.current =
    activeKey && !hasStoredActive && embeddedActive ? {...byKey, [activeKey]: embeddedActive} : byKey;
  const pendingSavesRef = useRef<
    Map<string, {itemId: string; versionId: string; data: QuestionHighlights; timer: ReturnType<typeof setTimeout>}>
  >(new Map());
  const seqByKeyRef = useRef<Map<string, number>>(new Map());
  const actRef = useRef(act);
  actRef.current = act;
  const previewRef = useRef(preview);
  previewRef.current = preview;

  const persistNow = useCallback(async (targetItemId: string, targetVersionId: string, data: QuestionHighlights) => {
    const key = highlightVersionKey(targetItemId, targetVersionId);
    const saveFn = actRef.current.saveQuestionHighlightsAction;
    if (!saveFn) return;
    const seq = (seqByKeyRef.current.get(key) ?? 0) + 1;
    seqByKeyRef.current.set(key, seq);
    setSyncStatusByKey((prev) => ({...prev, [key]: 'saving'}));
    try {
      const res = await saveFn(targetItemId, targetVersionId, data);
      if (seqByKeyRef.current.get(key) !== seq) return;
      if (res.ok) {
        setSyncStatusByKey((prev) => ({
          ...prev,
          [key]: hasAnyQuestionHighlights(data) ? 'saved' : 'idle',
        }));
      } else {
        setSyncStatusByKey((prev) => ({...prev, [key]: 'error'}));
      }
    } catch {
      if (seqByKeyRef.current.get(key) === seq) {
        setSyncStatusByKey((prev) => ({...prev, [key]: 'error'}));
      }
    }
  }, []);

  const persistBatchNow = useCallback(
    async (items: ReadonlyArray<{itemId: string; versionId: string; data: QuestionHighlights}>) => {
      const batchFn = actRef.current.saveQuestionHighlightsBatchAction;
      if (!batchFn || items.length === 0) return;
      for (const chunk of chunkHighlightBatchEntries(items, MAX_HIGHLIGHT_BATCH)) {
        const tracked = chunk.map((item) => {
          const key = highlightVersionKey(item.itemId, item.versionId);
          const seq = (seqByKeyRef.current.get(key) ?? 0) + 1;
          seqByKeyRef.current.set(key, seq);
          return {...item, key, seq};
        });
        setSyncStatusByKey((prev) => {
          const next = {...prev};
          for (const t of tracked) next[t.key] = 'saving';
          return next;
        });
        try {
          const res = await batchFn(
            tracked.map((t) => ({
              itemId: t.itemId,
              versionId: t.versionId,
              stem: t.data.stem,
              rationales: t.data.rationales,
            })),
            {merge: false},
          );
          setSyncStatusByKey((prev) => {
            const next = {...prev};
            for (const t of tracked) {
              if (seqByKeyRef.current.get(t.key) !== t.seq) continue;
              next[t.key] = res.ok ? (hasAnyQuestionHighlights(t.data) ? 'saved' : 'idle') : 'error';
            }
            return next;
          });
        } catch {
          setSyncStatusByKey((prev) => {
            const next = {...prev};
            for (const t of tracked) {
              if (seqByKeyRef.current.get(t.key) === t.seq) next[t.key] = 'error';
            }
            return next;
          });
        }
      }
    },
    [],
  );

  const flushPendingKey = useCallback(
    (key: string) => {
      const pending = pendingSavesRef.current.get(key);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingSavesRef.current.delete(key);
      void persistNow(pending.itemId, pending.versionId, pending.data);
    },
    [persistNow],
  );

  const flushAllPending = useCallback(() => {
    const entries = Array.from(pendingSavesRef.current.entries());
    if (entries.length === 0) return;
    pendingSavesRef.current.clear();
    for (const [, pending] of entries) {
      clearTimeout(pending.timer);
    }
    if (entries.length > 1 && actRef.current.saveQuestionHighlightsBatchAction) {
      void persistBatchNow(entries.map(([, pending]) => pending));
      return;
    }
    for (const [, pending] of entries) {
      void persistNow(pending.itemId, pending.versionId, pending.data);
    }
  }, [persistBatchNow, persistNow]);

  const scheduleSave = useCallback(
    (targetItemId: string, targetVersionId: string, data: QuestionHighlights) => {
      const key = highlightVersionKey(targetItemId, targetVersionId);
      const existing = pendingSavesRef.current.get(key);
      if (existing) clearTimeout(existing.timer);
      setSyncStatusByKey((prev) => ({...prev, [key]: 'saving'}));
      const timer = setTimeout(() => {
        pendingSavesRef.current.delete(key);
        void persistNow(targetItemId, targetVersionId, data);
      }, SAVE_DEBOUNCE_MS);
      pendingSavesRef.current.set(key, {itemId: targetItemId, versionId: targetVersionId, data, timer});
    },
    [persistNow],
  );

  // Flush any pending save when unmounting.
  useEffect(() => {
    return () => {
      flushAllPending();
    };
  }, [flushAllPending]);

  // Hydrate persisted highlights when the active item/version changes.
  useEffect(() => {
    if (!active || !itemId || !versionId) return;
    const key = highlightVersionKey(itemId, versionId);
    if (!shouldFetchQuestionHighlights(initialHighlights)) {
      fetchedKeysRef.current.add(key);
      if (dirtyKeysRef.current.has(key)) return;
      const clean = resolveInitialQuestionHighlights(initialHighlights);
      if (clean) {
        setByKey((prev) => (Object.prototype.hasOwnProperty.call(prev, key) ? prev : {...prev, [key]: clean}));
        setSyncStatusByKey((prev) =>
          Object.prototype.hasOwnProperty.call(prev, key) ? prev : {...prev, [key]: 'saved'},
        );
      }
      return;
    }
    if (fetchedKeysRef.current.has(key) || dirtyKeysRef.current.has(key)) return;
    const getFn = actRef.current.getQuestionHighlightsAction;
    if (!getFn) return;
    fetchedKeysRef.current.add(key);

    void getFn([itemId]).then((res) => {
      if (!res.ok) {
        fetchedKeysRef.current.delete(key);
        return;
      }
      if (!res.data) return;
      const entry = res.data[key];
      if (!entry) return;
      const clean = normalizeQuestionHighlights(entry);
      if (!hasAnyQuestionHighlights(clean)) return;
      if (dirtyKeysRef.current.has(key)) {
        // The learner marked text before their saved highlights arrived: keep both.
        const merged = mergeQuestionHighlights(clean, byKeyRef.current[key] ?? EMPTY_HIGHLIGHTS);
        byKeyRef.current = {...byKeyRef.current, [key]: merged};
        setByKey((prev) => ({...prev, [key]: merged}));
        scheduleSave(itemId, versionId, merged);
        return;
      }
      setByKey((prev) => ({...prev, [key]: clean}));
      setSyncStatusByKey((prev) => ({...prev, [key]: 'saved'}));
    });
  }, [active, initialHighlights, itemId, scheduleSave, versionId]);

  const hydrateHighlights = useCallback(
    (targetItemId: string, targetVersionId: string, raw: QuestionHighlights | null | undefined) => {
      if (!raw) return;
      const key = highlightVersionKey(targetItemId, targetVersionId);
      if (dirtyKeysRef.current.has(key)) return;
      const clean = normalizeQuestionHighlights(raw);
      if (!hasAnyQuestionHighlights(clean)) return;
      fetchedKeysRef.current.add(key);
      setByKey((prev) => ({...prev, [key]: clean}));
      setSyncStatusByKey((prev) => ({...prev, [key]: 'saved'}));
    },
    [],
  );

  const updateStemHighlights = useCallback(
    (targetItemId: string, targetVersionId: string, nextStem: TextRange[]) => {
      const key = highlightVersionKey(targetItemId, targetVersionId);
      dirtyKeysRef.current.add(key);
      const current = byKeyRef.current[key] ?? EMPTY_HIGHLIGHTS;
      const next = normalizeQuestionHighlights({stem: nextStem, rationales: current.rationales});
      byKeyRef.current = {...byKeyRef.current, [key]: next};
      setByKey((prev) => ({...prev, [key]: next}));
      if (previewRef.current) {
        setSyncStatusByKey((prev) => ({...prev, [key]: hasAnyQuestionHighlights(next) ? 'saved' : 'idle'}));
        void actRef.current.saveQuestionHighlightsAction?.(targetItemId, targetVersionId, next);
        return;
      }
      scheduleSave(targetItemId, targetVersionId, next);
    },
    [scheduleSave],
  );

  const updateRationaleHighlights = useCallback(
    (targetItemId: string, targetVersionId: string, optionIndex: number, nextRanges: TextRange[]) => {
      const key = highlightVersionKey(targetItemId, targetVersionId);
      dirtyKeysRef.current.add(key);
      const current = byKeyRef.current[key] ?? EMPTY_HIGHLIGHTS;
      const nextRationales: Record<string, TextRange[]> = {...current.rationales};
      if (nextRanges.length > 0) {
        nextRationales[String(optionIndex)] = nextRanges;
      } else {
        delete nextRationales[String(optionIndex)];
      }
      const next = normalizeQuestionHighlights({stem: current.stem, rationales: nextRationales});
      byKeyRef.current = {...byKeyRef.current, [key]: next};
      setByKey((prev) => ({...prev, [key]: next}));
      if (previewRef.current) {
        setSyncStatusByKey((prev) => ({...prev, [key]: hasAnyQuestionHighlights(next) ? 'saved' : 'idle'}));
        void actRef.current.saveQuestionHighlightsAction?.(targetItemId, targetVersionId, next);
        return;
      }
      scheduleSave(targetItemId, targetVersionId, next);
    },
    [scheduleSave],
  );

  const activeHighlights = (activeKey ? byKey[activeKey] : undefined) ?? embeddedActive ?? EMPTY_HIGHLIGHTS;
  const activeSyncStatus: HighlightSyncStatus =
    (activeKey ? syncStatusByKey[activeKey] : undefined) ?? (embeddedActive ? 'saved' : 'idle');

  return {
    highlights: activeHighlights,
    syncStatus: activeSyncStatus,
    hydrateHighlights,
    updateStemHighlights,
    updateRationaleHighlights,
    flushPendingKey,
    flushAllPending,
  };
}
