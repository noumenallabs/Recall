import Link from 'next/link';
import type {RegisterRow} from '../../../lib/traps';
import {squarify} from '../../../lib/squarify';

const SHORT_SUBJECT: Record<string, string> = {
  'Community Medicine': 'Community Med',
  'Obstetrics & Gynaecology': 'OBG',
  'Obstetrics and Gynaecology': 'OBG',
  'Otorhinolaryngology': 'ENT',
  'Forensic Medicine': 'Forensic Med',
  'General Medicine': 'Medicine',
  'General Surgery': 'Surgery',
};

const COMPACT_SUBJECT: Record<string, string> = {
  Pharmacology: 'Pharmac',
  Physiology: 'Physio',
  Ophthalmology: 'Ophthal',
  Orthopaedics: 'Ortho',
  Orthopedics: 'Ortho',
  Dermatology: 'Derm',
  Anaesthesia: 'Anaes',
  Anesthesia: 'Anaes',
  Psychiatry: 'Psych',
  Radiology: 'Radio',
  'Forensic Medicine': 'FMT',
  'Community Medicine': 'PSM',
  Pediatrics: 'Paeds',
  Paediatrics: 'Paeds',
  Microbiology: 'Micro',
  Biochemistry: 'Biochem',
  'Obstetrics & Gynaecology': 'OBG',
  'Obstetrics and Gynaecology': 'OBG',
  'Otorhinolaryngology': 'ENT',
  'General Medicine': 'Medicine',
  'General Surgery': 'Surgery',
};

const REF_W = 350;
const REF_H = 184;

function pickLabel(subject: string, tileW: number, tileH: number): {text: string; small: boolean} | null {
  if (tileH < 20 || tileW < 22) return null;
  const candidates = [subject, SHORT_SUBJECT[subject], COMPACT_SUBJECT[subject]].filter(
    (v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx,
  );
  const avail = tileW - 10;
  // First try 12px font (char width ~0.55em)
  for (const cand of candidates) {
    if (cand.length * 12 * 0.55 <= avail) {
      return {text: cand, small: false};
    }
  }
  // Then try 10px font
  for (const cand of candidates) {
    if (cand.length * 10 * 0.55 <= avail) {
      return {text: cand, small: true};
    }
  }
  return null;
}

/**
 * Squarified treemap of the released question bank by subject.
 * Area is proportional to total questions; subjects with slipping > 0 get
 * --accent-soft fill and a small --pen ring in the bottom-right corner.
 */
export function SubjectTreemap({rows}: {rows: RegisterRow[]}) {
  const nonEmpty = rows.filter((r) => r.total > 0);
  if (nonEmpty.length === 0) return null;

  const rects = squarify(
    nonEmpty.map((r) => ({id: r.subject, value: r.total, data: r})),
    REF_W,
    REF_H,
  );

  const totalQuestions = nonEmpty.reduce((s, r) => s + r.total, 0);
  const dueSubjects = nonEmpty.filter((r) => r.slipping > 0).length;

  return (
    <div className="h2-treemap-wrap">
      <div
        className="h2-treemap"
        role="list"
        aria-label={`Question bank by subject: ${totalQuestions.toLocaleString('en-IN')} questions across ${nonEmpty.length} subjects${dueSubjects > 0 ? `, ${dueSubjects} with reviews due` : ''}`}
      >
        {rects.map((rect) => {
          const row = rect.data!;
          const hasDue = row.slipping > 0;
          const label = pickLabel(row.subject, rect.width, rect.height);
          const showCount = rect.width >= 60 && rect.height >= 34 && label !== null;
          // The link's name comes from its own text, so the visible label is always part of it.
          // Screen readers also hear what the tile is too small to show.
          const spoken = [
            label && label.text !== row.subject ? row.subject : null,
            showCount ? null : `${row.total.toLocaleString('en-IN')} questions`,
            hasDue ? `${row.slipping} due for review` : null,
          ].filter(Boolean).join(', ');
          const leftPct = (rect.x / REF_W) * 100;
          const topPct = (rect.y / REF_H) * 100;
          const widthPct = (rect.width / REF_W) * 100;
          const heightPct = (rect.height / REF_H) * 100;

          return (
            <div
              key={row.subject}
              role="listitem"
              className="h2-treemap__slot"
              style={{
                left: `${leftPct.toFixed(4)}%`,
                top: `${topPct.toFixed(4)}%`,
                width: `${widthPct.toFixed(4)}%`,
                height: `${heightPct.toFixed(4)}%`,
              }}
            >
            <Link
              href={`/bank/${encodeURIComponent(row.subject)}`}
              className="h2-treemap__link"
              title={`${row.subject}: ${row.total.toLocaleString('en-IN')} questions`}
            >
              <span className={`h2-treemap__tile${hasDue ? ' h2-treemap__tile--due' : ''}`}>
                {label ? (
                  <span className={`h2-treemap__name${label.small ? ' h2-treemap__name--sm' : ''}`}>
                    {label.text}
                  </span>
                ) : null}
                {showCount ? (
                  <span className="h2-treemap__count ui-num">
                    {row.total.toLocaleString('en-IN')}
                  </span>
                ) : null}
                {showCount ? <span className="sr-only"> questions</span> : null}
                {hasDue ? <span className="h2-treemap__dot" aria-hidden="true" /> : null}
                {label ? null : <span className="sr-only">{row.subject}</span>}
                {spoken ? <span className="sr-only">{`, ${spoken}`}</span> : null}
              </span>
            </Link>
            </div>
          );
        })}
      </div>
      <div className="h2-treemap__legend" aria-hidden="true">
        <span className="h2-treemap__legend-item">
          <span className="h2-treemap__legend-dot" />
          due for review
        </span>
      </div>
    </div>
  );
}
