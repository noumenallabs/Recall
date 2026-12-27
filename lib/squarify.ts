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
