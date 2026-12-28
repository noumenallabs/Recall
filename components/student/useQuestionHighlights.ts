'use client';

import {useCallback, useEffect, useRef, useState} from 'react';
import {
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

type HighlightActions = Partial<Pick<StudentActions, 'saveQuestionHighlightsAction' | 'getQuestionHighlightsAction'>>;

/**
 * Manages version-scoped stem and rationale highlights with optimistic UI updates,
 * debounced server persistence, flush-on-navigation/unmount, and sync status reporting.
 */
export function useQuestionHighlights({
  act,
  active,
  itemId,
  versionId,
  preview = false,
}: {
  act: HighlightActions;
  active: boolean;
  itemId: string | null;
  versionId: string | null;
  preview?: boolean;
}) {
  const [byKey, setByKey] = useState<Record<string, QuestionHighlights>>({});
  const [syncStatusByKey, setSyncStatusByKey] = useState<Record<string, HighlightSyncStatus>>({});

  const byKeyRef = useRef<Record<string, QuestionHighlights>>({});
  byKeyRef.current = byKey;

  const dirtyKeysRef = useRef<Set<string>>(new Set());
  const fetchedKeysRef = useRef<Set<string>>(new Set());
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
    pendingSavesRef.current.clear();
    for (const [, pending] of entries) {
      clearTimeout(pending.timer);
      void persistNow(pending.itemId, pending.versionId, pending.data);
    }
  }, [persistNow]);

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
  }, [active, itemId, scheduleSave, versionId]);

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

  const activeKey = itemId && versionId ? highlightVersionKey(itemId, versionId) : null;
  const activeHighlights = (activeKey ? byKey[activeKey] : null) ?? EMPTY_HIGHLIGHTS;
  const activeSyncStatus: HighlightSyncStatus = (activeKey ? syncStatusByKey[activeKey] : null) ?? 'idle';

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
