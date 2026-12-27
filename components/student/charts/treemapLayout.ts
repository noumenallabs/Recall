import { squarify, type SquarifyRect } from "../../../lib/squarify.ts";

export type TreemapSubjectRow = {
  subject: string;
  total: number;
  slipping: number;
};

export const SHORT_SUBJECT: Record<string, string> = {
  "Community Medicine": "Community Med",
  "Obstetrics & Gynaecology": "OBG",
  "Obstetrics and Gynaecology": "OBG",
  Otorhinolaryngology: "ENT",
  "Forensic Medicine": "Forensic Med",
  "General Medicine": "Medicine",
  "General Surgery": "Surgery",
};

export const COMPACT_SUBJECT: Record<string, string> = {
  Pharmacology: "Pharmac",
  Physiology: "Physio",
  Ophthalmology: "Ophthal",
  Orthopaedics: "Ortho",
  Orthopedics: "Ortho",
  Dermatology: "Derm",
  Anaesthesia: "Anaes",
  Anesthesia: "Anaes",
  Psychiatry: "Psych",
  Radiology: "Radio",
  "Forensic Medicine": "FMT",
  "Community Medicine": "PSM",
  Pediatrics: "Paeds",
  Paediatrics: "Paeds",
  Microbiology: "Micro",
  Biochemistry: "Biochem",
  "Obstetrics & Gynaecology": "OBG",
  "Obstetrics and Gynaecology": "OBG",
  Otorhinolaryngology: "ENT",
  "General Medicine": "Medicine",
  "General Surgery": "Surgery",
};

export const REF_W = 350;
export const REF_H = 184;
export const MIN_TILE_W = 40;
export const MIN_TILE_H = 28;

// Semi-bold UI glyphs average ~0.73em; tiles have 2px slot + 12px tile horizontal inset.
const GLYPH_WIDTH_EM = 0.73;
const TILE_H_INSET = 14;

export function pickLabel(
  subject: string,
  tileW: number,
  _tileH: number,
): { text: string; small: boolean } {
  const candidates = [
    subject,
    SHORT_SUBJECT[subject],
    COMPACT_SUBJECT[subject],
  ].filter((v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx);
  const avail = Math.max(0, tileW - TILE_H_INSET);
  // First try 12px font
  for (const cand of candidates) {
    if (cand.length * 12 * GLYPH_WIDTH_EM <= avail) {
      return { text: cand, small: false };
    }
  }
  // Then try 10px font
  for (const cand of candidates) {
    if (cand.length * 10 * GLYPH_WIDTH_EM <= avail) {
      return { text: cand, small: true };
    }
  }
  return { text: candidates[candidates.length - 1], small: true };
}

/**
 * Computes a proportional squarified treemap layout using lib/squarify.ts in the
 * canonical REF_W x REF_H space and scales rects to the measured container size.
 * Trailing subjects whose rendered tiles would become unreadable slivers are
 * collected into an overflow list so visible tiles stay legible without distorting area math.
 */
export function layoutSubjectTreemap<T extends TreemapSubjectRow>(
  rows: ReadonlyArray<T>,
  width: number,
  height: number,
): { rects: SquarifyRect<T>[]; overflow: T[] } {
  const nonEmpty = rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total);
  if (nonEmpty.length === 0 || width <= 0 || height <= 0) {
    return { rects: [], overflow: [] };
  }

  const scaleX = width / REF_W;
  const scaleY = height / REF_H;
  const scaleRects = (base: SquarifyRect<T>[]): SquarifyRect<T>[] =>
    base.map((r) => ({
      ...r,
      x: r.x * scaleX,
      y: r.y * scaleY,
      width: r.width * scaleX,
      height: r.height * scaleY,
    }));

  let visible = nonEmpty;
  const overflow: T[] = [];

  while (visible.length > 1) {
    const rects = scaleRects(
      squarify(
        visible.map((r) => ({ id: r.subject, value: r.total, data: r })),
        REF_W,
        REF_H,
      ),
    );
    const hasSliver = rects.some(
      (r) => r.width < MIN_TILE_W || r.height < MIN_TILE_H,
    );
    if (!hasSliver) {
      return { rects, overflow };
    }
    overflow.unshift(visible[visible.length - 1]);
    visible = visible.slice(0, -1);
  }

  const rects = scaleRects(
    squarify(
      visible.map((r) => ({ id: r.subject, value: r.total, data: r })),
      REF_W,
      REF_H,
    ),
  );
  return { rects, overflow };
}
