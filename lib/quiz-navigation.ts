// Pure navigation and per-item state machine for QuizFlow.
import type {Graded} from './traps';

export type QuizConfidence = 'sure' | 'unsure' | 'guess';
export type DeferReason = 'bury' | 'suspend';
export type QuizSegmentState = 'done' | 'current' | 'todo';

export type UnansweredItemState = {
  status: 'unanswered';
};

export type QueuedOfflineItemState = {
  status: 'queued_offline';
  selected: number[];
  eliminated: number[];
  confidence: QuizConfidence | null;
};

export type AnsweredItemState<TReveal = Graded> = {
  status: 'answered';
  selected: number[];
  eliminated: number[];
  confidence: QuizConfidence | null;
  reveal: TReveal;
};

export type DeferredItemState<TReveal = Graded> = {
  status: 'deferred';
  reason: DeferReason;
  previous?: AnsweredItemState<TReveal> | QueuedOfflineItemState;
};

export type QuizItemNavState<TReveal = Graded> =
  | UnansweredItemState
  | QueuedOfflineItemState
  | AnsweredItemState<TReveal>
  | DeferredItemState<TReveal>;

export type QuizItemStatus = QuizItemNavState['status'];
export type QuizNavMap<TReveal = Graded> = Record<string, QuizItemNavState<TReveal>>;

const UNANSWERED_STATE: UnansweredItemState = Object.freeze({status: 'unanswered'});

export function getItemNavState<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string | undefined,
): QuizItemNavState<TReveal> {
  if (!itemId) return UNANSWERED_STATE;
  return map[itemId] ?? UNANSWERED_STATE;
}

export function markAnswered<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string,
  snapshot: {
    selected: readonly number[];
    eliminated: readonly number[];
    confidence: QuizConfidence | null;
    reveal: TReveal;
  },
): QuizNavMap<TReveal> {
  return {
    ...map,
    [itemId]: {
      status: 'answered',
      selected: [...snapshot.selected],
      eliminated: [...snapshot.eliminated],
      confidence: snapshot.confidence,
      reveal: snapshot.reveal,
    },
  };
}

export function markQueuedOffline<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string,
  snapshot: {
    selected: readonly number[];
    eliminated: readonly number[];
    confidence: QuizConfidence | null;
  },
): QuizNavMap<TReveal> {
  return {
    ...map,
    [itemId]: {
      status: 'queued_offline',
      selected: [...snapshot.selected],
      eliminated: [...snapshot.eliminated],
      confidence: snapshot.confidence,
    },
  };
}

export function markDeferred<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string,
  reason: DeferReason,
): QuizNavMap<TReveal> {
  const prev = map[itemId];
  const previous =
    prev?.status === 'answered' || prev?.status === 'queued_offline'
      ? prev
      : prev?.status === 'deferred'
        ? prev.previous
        : undefined;
  return {
    ...map,
    [itemId]: previous ? {status: 'deferred', reason, previous} : {status: 'deferred', reason},
  };
}

export function undoAnswered<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string,
): QuizNavMap<TReveal> {
  if (!(itemId in map)) return map as QuizNavMap<TReveal>;
  const next: QuizNavMap<TReveal> = {...map};
  delete next[itemId];
  return next;
}

export function undoDeferred<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  itemId: string,
): QuizNavMap<TReveal> {
  const entry = map[itemId];
  if (!entry || entry.status !== 'deferred') return map as QuizNavMap<TReveal>;
  const next: QuizNavMap<TReveal> = {...map};
  if (entry.previous) {
    next[itemId] = entry.previous;
  } else {
    delete next[itemId];
  }
  return next;
}

export function pruneSettledNavState<TReveal = Graded>(
  map: Readonly<QuizNavMap<TReveal>>,
  keptIds: ReadonlySet<string>,
): QuizNavMap<TReveal> {
  let changed = false;
  const pruned: QuizNavMap<TReveal> = {};
  for (const [id, entry] of Object.entries(map)) {
    if (keptIds.has(id)) {
      pruned[id] = entry;
    } else {
      changed = true;
    }
  }
  return changed ? pruned : (map as QuizNavMap<TReveal>);
}

export function isItemDoneStatus(status: QuizItemStatus): boolean {
  return status === 'answered' || status === 'queued_offline';
}

export function isItemNavigable<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  targetIndex: number,
  minIndex: number,
  furthestIndex: number,
): boolean {
  const clampedMin = Math.max(0, minIndex);
  const clampedMax = Math.min(furthestIndex, itemIds.length - 1);
  if (targetIndex < clampedMin || targetIndex > clampedMax) return false;
  return getItemNavState(map, itemIds[targetIndex]).status !== 'deferred';
}

export function getPrevNavigableIndex<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  currentIndex: number,
  minIndex: number,
): number | null {
  const floor = Math.max(0, minIndex);
  const start = Math.min(currentIndex - 1, itemIds.length - 1);
  for (let i = start; i >= floor; i -= 1) {
    if (getItemNavState(map, itemIds[i]).status !== 'deferred') {
      return i;
    }
  }
  return null;
}

export function getNextNavigableIndex<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  currentIndex: number,
  furthestIndex: number,
): number | null {
  const ceiling = Math.min(furthestIndex, itemIds.length - 1);
  for (let i = Math.max(0, currentIndex + 1); i <= ceiling; i += 1) {
    if (getItemNavState(map, itemIds[i]).status !== 'deferred') {
      return i;
    }
  }
  return null;
}

export function getFirstUnansweredIndex<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  startIndex = 0,
  excludeIndex?: number,
): number | null {
  const start = Math.max(0, startIndex);
  for (let i = start; i < itemIds.length; i += 1) {
    if (i === excludeIndex) continue;
    if (getItemNavState(map, itemIds[i]).status === 'unanswered') {
      return i;
    }
  }
  return null;
}

export function countDoneItems<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  startIndex = 0,
  endIndex = itemIds.length,
): number {
  const start = Math.max(0, startIndex);
  const end = Math.min(endIndex, itemIds.length);
  let count = 0;
  for (let i = start; i < end; i += 1) {
    if (isItemDoneStatus(getItemNavState(map, itemIds[i]).status)) {
      count += 1;
    }
  }
  return count;
}

export function getDisabledSegmentIndices<TReveal = Graded>(
  itemIds: readonly string[],
  map: Readonly<QuizNavMap<TReveal>>,
  {
    total,
    startIndex = 0,
    segmentOffset = 0,
  }: {
    total: number;
    startIndex?: number;
    segmentOffset?: number;
  },
): number[] {
  const disabled: number[] = [];
  for (let segIdx = 0; segIdx < total; segIdx += 1) {
    if (segIdx < segmentOffset) continue;
    const itemIdx = startIndex + (segIdx - segmentOffset);
    if (itemIdx >= 0 && itemIdx < itemIds.length) {
      if (getItemNavState(map, itemIds[itemIdx]).status === 'deferred') {
        disabled.push(segIdx);
      }
    }
  }
  return disabled;
}

export function computeSegmentStates<TReveal = Graded>({
  itemIds,
  map,
  total,
  currentSegmentIndex,
  startIndex = 0,
  segmentOffset = 0,
}: {
  itemIds: readonly string[];
  map: Readonly<QuizNavMap<TReveal>>;
  total: number;
  currentSegmentIndex: number;
  startIndex?: number;
  segmentOffset?: number;
}): QuizSegmentState[] {
  return Array.from({length: total}, (_, segIdx) => {
    if (segIdx === currentSegmentIndex) return 'current';
    if (segIdx < segmentOffset) return 'done';
    const itemIdx = startIndex + (segIdx - segmentOffset);
    if (itemIdx >= 0 && itemIdx < itemIds.length) {
      if (isItemDoneStatus(getItemNavState(map, itemIds[itemIdx]).status)) {
        return 'done';
      }
    }
    return 'todo';
  });
}
