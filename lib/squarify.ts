export type SquarifyInput<T = unknown> = {
  id: string;
  value: number;
  data?: T;
};

export type SquarifyRect<T = unknown> = {
  id: string;
  value: number;
  data?: T;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type SquarifyFloorOptions = {
  minWidth: number;
  minHeight: number;
};

export type SquarifyFloorResult<T = unknown> = {
  rects: SquarifyRect<T>[];
  overflow: SquarifyInput<T>[];
};

function worstAspectRatio(row: number[], side: number): number {
  if (row.length === 0 || side <= 0) return Number.POSITIVE_INFINITY;
  const sum = row.reduce((a, b) => a + b, 0);
  if (sum <= 0) return Number.POSITIVE_INFINITY;
  const maxVal = Math.max(...row);
  const minVal = Math.min(...row);
  const sideSq = side * side;
  const sumSq = sum * sum;
  return Math.max((sideSq * maxVal) / sumSq, sumSq / (sideSq * minVal));
}

/**
 * Bruls, Huizing, and van Wijk squarified treemap layout.
 * Returns non-overlapping rectangles inside [0, width] x [0, height] whose areas
 * are proportional to positive item values (sorted descending).
 */
export function squarify<T>(
  items: ReadonlyArray<SquarifyInput<T>>,
  width: number,
  height: number,
): SquarifyRect<T>[] {
  if (width <= 0 || height <= 0) return [];
  const positive = items
    .filter((item) => Number.isFinite(item.value) && item.value > 0)
    .sort((a, b) => b.value - a.value);
  if (positive.length === 0) return [];

  const totalValue = positive.reduce((acc, item) => acc + item.value, 0);
  const totalArea = width * height;
  const scaled = positive.map((item) => ({
    item,
    area: (item.value / totalValue) * totalArea,
  }));

  const rects: SquarifyRect<T>[] = [];
  let x = 0;
  let y = 0;
  let w = width;
  let h = height;
  let row: typeof scaled = [];

  const layoutRow = (currentRow: typeof scaled) => {
    const rowArea = currentRow.reduce((acc, entry) => acc + entry.area, 0);
    if (w >= h) {
      const stripW = h > 0 ? rowArea / h : 0;
      let cy = y;
      for (const entry of currentRow) {
        const rectH = stripW > 0 ? entry.area / stripW : 0;
        rects.push({
          id: entry.item.id,
          value: entry.item.value,
          data: entry.item.data,
          x,
          y: cy,
          width: stripW,
          height: rectH,
        });
        cy += rectH;
      }
      x += stripW;
      w = Math.max(0, w - stripW);
    } else {
      const stripH = w > 0 ? rowArea / w : 0;
      let cx = x;
      for (const entry of currentRow) {
        const rectW = stripH > 0 ? entry.area / stripH : 0;
        rects.push({
          id: entry.item.id,
          value: entry.item.value,
          data: entry.item.data,
          x: cx,
          y,
          width: rectW,
          height: stripH,
        });
        cx += rectW;
      }
      y += stripH;
      h = Math.max(0, h - stripH);
    }
  };

  for (const entry of scaled) {
    const shortSide = Math.min(w, h);
    if (row.length === 0) {
      row = [entry];
      continue;
    }
    const currentAreas = row.map((r) => r.area);
    const nextAreas = [...currentAreas, entry.area];
    if (
      worstAspectRatio(nextAreas, shortSide) <=
      worstAspectRatio(currentAreas, shortSide)
    ) {
      row.push(entry);
    } else {
      layoutRow(row);
      row = [entry];
    }
  }

  if (row.length > 0) {
    layoutRow(row);
  }

  return rects;
}

const FLOOR_EPS = 1e-6;
const MAX_BOOST_ITERS = 30;

function layoutWithFloor<T>(
  active: ReadonlyArray<SquarifyInput<T>>,
  width: number,
  height: number,
  minWidth: number,
  minHeight: number,
): SquarifyRect<T>[] | null {
  if (active.length === 0) return [];
  const weights = new Map<string, number>();
  for (const item of active) {
    weights.set(item.id, item.value);
  }

  for (let iter = 0; iter < MAX_BOOST_ITERS; iter++) {
    const weighted: SquarifyInput<SquarifyInput<T>>[] = active.map((item) => ({
      id: item.id,
      value: weights.get(item.id) ?? item.value,
      data: item,
    }));
    const laidOut = squarify(weighted, width, height);
    let allFit = true;
    for (const r of laidOut) {
      const wDeficit =
        minWidth > 0 && r.width < minWidth - FLOOR_EPS
          ? minWidth / Math.max(r.width, 1e-3)
          : 1;
      const hDeficit =
        minHeight > 0 && r.height < minHeight - FLOOR_EPS
          ? minHeight / Math.max(r.height, 1e-3)
          : 1;
      const deficit = Math.max(wDeficit, hDeficit);
      if (deficit > 1) {
        allFit = false;
        const prev = weights.get(r.id) ?? r.data!.value;
        weights.set(r.id, prev * Math.min(deficit * 1.05, 16));
      }
    }
    if (allFit) {
      return laidOut.map((r) => ({
        id: r.id,
        value: r.data!.value,
        data: r.data!.data,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
      }));
    }
  }

  return null;
}

/**
 * Squarified treemap layout that enforces a minimum tile width and height floor.
 * Small items have their layout weights lifted only as much as needed so every rendered
 * tile meets `minWidth` x `minHeight` (preserving original `value` and `data`).
 * If too many items exist for all tiles to satisfy the floor inside [0, width] x [0, height],
 * the smallest items are moved to `overflow` (sorted descending by value).
 */
export function squarifyWithFloor<T>(
  items: ReadonlyArray<SquarifyInput<T>>,
  width: number,
  height: number,
  options: SquarifyFloorOptions,
): SquarifyFloorResult<T> {
  const minWidth = Math.max(0, options.minWidth);
  const minHeight = Math.max(0, options.minHeight);
  if (width <= 0 || height <= 0) return { rects: [], overflow: [] };

  const positive = items
    .filter((item) => Number.isFinite(item.value) && item.value > 0)
    .sort((a, b) => b.value - a.value);
  if (positive.length === 0) return { rects: [], overflow: [] };

  if (minWidth === 0 && minHeight === 0) {
    return { rects: squarify(positive, width, height), overflow: [] };
  }

  if (width + FLOOR_EPS < minWidth || height + FLOOR_EPS < minHeight) {
    return { rects: [], overflow: positive };
  }

  const maxByArea =
    minWidth > 0 && minHeight > 0
      ? Math.max(1, Math.floor((width * height) / (minWidth * minHeight)))
      : positive.length;

  const active = positive.slice(0, maxByArea);
  const overflow = positive.slice(maxByArea);

  while (active.length > 0) {
    const rects = layoutWithFloor(active, width, height, minWidth, minHeight);
    if (rects) {
      overflow.sort((a, b) => b.value - a.value);
      return { rects, overflow };
    }
    const popped = active.pop();
    if (popped) overflow.push(popped);
  }

  overflow.sort((a, b) => b.value - a.value);
  return { rects: [], overflow };
}
