'use client';

import React from 'react';

/**
 * High-precision, dark-mode-safe clinical SVG visuals for Cardiovascular concepts.
 * Designed with strict CSS inversion immunity and WCAG 2.2 AA contrast.
 */
export function ClinicalVisual({ unitId }: { unitId: string }) {
  const visual = getVisualSpec(unitId);
  if (!visual) return null;

  return (
    <figure
      className="rc-card rc-stack"
      style={{ gap: 10, margin: 0, background: 'var(--surface-1)' }}
      aria-label={visual.alt}
    >
      <div className="rc-between">
        <span className="rc-eyebrow">{visual.eyebrow}</span>
        <span className="rc-chip">{visual.badge}</span>
      </div>
      <div
        style={{
          background: '#11161b',
          borderRadius: 8,
          padding: 12,
          border: '1px solid #26313d',
          overflowX: 'auto',
        }}
      >
        {visual.svg}
      </div>
      <figcaption style={{ fontSize: '0.82rem', color: 'var(--text-2)', lineHeight: 1.45 }}>
        <strong>Clinical reading:</strong> {visual.caption}
      </figcaption>
    </figure>
  );
}

function EcgGrid() {
  return (
    <defs>
      <pattern id="ecgSmall" width="8" height="8" patternUnits="userSpaceOnUse">
        <path d="M 8 0 L 0 0 0 8" fill="none" stroke="#1e2a34" strokeWidth="0.6" />
      </pattern>
      <pattern id="ecgLarge" width="40" height="40" patternUnits="userSpaceOnUse">
        <rect width="40" height="40" fill="url(#ecgSmall)" />
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#2c3e4e" strokeWidth="1" />
      </pattern>
    </defs>
  );
}

function getVisualSpec(unitId: string): {
  eyebrow: string;
  badge: string;
  alt: string;
  caption: string;
  svg: React.ReactNode;
} | null {
  if (unitId === 'CV05' || unitId === 'CV42') {
    return {
      eyebrow: '12-Lead ECG · Lead II Reference',
      badge: '25 mm/s · 10 mm/mV',
      alt: 'Normal sinus rhythm ECG strip showing P wave, PR interval, QRS complex, and T wave',
      caption:
        'Normal sinus rhythm: upright P before every QRS, constant PR (120–200 ms), narrow QRS (<120 ms), symmetric T wave.',
      svg: (
        <svg viewBox="0 0 480 120" width="100%" height="120" role="img" aria-label="Normal sinus rhythm ECG">
          <EcgGrid />
          <rect width="480" height="120" fill="url(#ecgLarge)" />
          <path
            d="M0,72 L30,72 Q38,56 46,72 L64,72 L70,80 L78,24 L86,90 L92,72 L114,72 Q128,46 144,72 L200,72 Q208,56 216,72 L234,72 L240,80 L248,24 L256,90 L262,72 L284,72 Q298,46 314,72 L370,72 Q378,56 386,72 L404,72 L410,80 L418,24 L426,90 L432,72 L454,72 Q468,46 480,72"
            fill="none"
            stroke="#34d399"
            strokeWidth="2.2"
          />
          <text x="34" y="50" fill="#94a3b8" fontSize="11" fontFamily="monospace">P</text>
          <text x="72" y="18" fill="#94a3b8" fontSize="11" fontFamily="monospace">QRS</text>
          <text x="124" y="42" fill="#94a3b8" fontSize="11" fontFamily="monospace">T</text>
        </svg>
      ),
    };
  }

  if (unitId === 'CV24' || unitId === 'CV38' || unitId === 'CV50') {
    return {
      eyebrow: 'ACS / STEMI Tracing · Inferior Leads (II, III, aVF)',
      badge: 'Tombstone ST Elevation',
      alt: 'ECG strip demonstrating convex tombstone ST-segment elevation characteristic of acute transmural STEMI',
      caption:
        'Convex ST elevation (≥1 mm in ≥2 contiguous leads) with hyperacute T fusion. In inferior STEMI (RCA), check V4R for RV infarction before giving nitrates.',
      svg: (
        <svg viewBox="0 0 480 120" width="100%" height="120" role="img" aria-label="STEMI ST elevation ECG">
          <EcgGrid />
          <rect width="480" height="120" fill="url(#ecgLarge)" />
          <path
            d="M0,78 L36,78 Q44,64 52,78 L68,78 L74,84 L82,26 L90,48 C105,36 128,36 144,78 L216,78 Q224,64 232,78 L248,78 L254,84 L262,26 L270,48 C285,36 308,36 324,78 L396,78 Q404,64 412,78 L428,78 L434,84 L442,26 L450,48 C462,38 472,42 480,68"
            fill="none"
            stroke="#f87171"
            strokeWidth="2.4"
          />
          <text x="96" y="30" fill="#fca5a5" fontSize="11" fontFamily="monospace">ST ↑ (Tombstone)</text>
        </svg>
      ),
    };
  }

  if (unitId === 'CV43') {
    return {
      eyebrow: 'Pre-Excitation · Wolff-Parkinson-White (WPW)',
      badge: 'Short PR + Delta Wave',
      alt: 'ECG showing short PR interval, slurred QRS upstroke delta wave, and widened QRS complex',
      caption:
        'Short PR (<120 ms) + slurred QRS upstroke (delta wave) via Bundle of Kent. Avoid AV-nodal blockers (adenosine, verapamil, digoxin, beta-blockers) in pre-excited AF.',
      svg: (
        <svg viewBox="0 0 480 120" width="100%" height="120" role="img" aria-label="WPW delta wave ECG">
          <EcgGrid />
          <rect width="480" height="120" fill="url(#ecgLarge)" />
          <path
            d="M0,76 L34,76 Q42,60 50,76 L56,74 C66,64 72,56 78,24 L88,88 L96,76 L116,76 Q132,96 148,76 L214,76 Q222,60 230,76 L236,74 C246,64 252,56 258,24 L268,88 L276,76 L296,76 Q312,96 328,76 L394,76 Q402,60 410,76 L416,74 C426,64 432,56 438,24 L448,88 L456,76 L480,76"
            fill="none"
            stroke="#fbbf24"
            strokeWidth="2.3"
          />
          <text x="48" y="48" fill="#fde68a" fontSize="11" fontFamily="monospace">Delta wave</text>
        </svg>
      ),
    };
  }

  if (unitId === 'CV44') {
    return {
      eyebrow: 'AV Conduction Block · Mobitz Type I (Wenckebach)',
      badge: 'Progressive PR → Drop',
      alt: 'ECG showing progressive PR prolongation across beats followed by a non-conducted P wave',
      caption:
        'Mobitz I (AV nodal): PR lengthens progressively until a P wave drops. Contrast with Mobitz II (infranodal His-Purkinje): constant PR before an abrupt dropped beat — requires pacemaker.',
      svg: (
        <svg viewBox="0 0 480 120" width="100%" height="120" role="img" aria-label="Mobitz Type I Wenckebach ECG">
          <EcgGrid />
          <rect width="480" height="120" fill="url(#ecgLarge)" />
          <path
            d="M0,76 L18,76 Q26,60 34,76 L46,76 L52,26 L58,86 L64,76 L96,76 Q104,60 112,76 L138,76 L144,26 L150,86 L156,76 L196,76 Q204,60 212,76 L254,76 L260,26 L266,86 L272,76 L316,76 Q324,60 332,76 L410,76 Q418,60 426,76 L438,76 L444,26 L450,86 L456,76 L480,76"
            fill="none"
            stroke="#60a5fa"
            strokeWidth="2.2"
          />
          <text x="32" y="106" fill="#93c5fd" fontSize="10" fontFamily="monospace">PR1</text>
          <text x="118" y="106" fill="#93c5fd" fontSize="10" fontFamily="monospace">PR2 (longer)</text>
          <text x="220" y="106" fill="#93c5fd" fontSize="10" fontFamily="monospace">PR3 (longest)</text>
          <text x="314" y="50" fill="#fca5a5" fontSize="10" fontFamily="monospace">Dropped QRS</text>
        </svg>
      ),
    };
  }

  if (unitId === 'CV03' || unitId === 'CV46' || unitId === 'CV49') {
    return {
      eyebrow: 'Jugular Venous Pressure (JVP) Waveform',
      badge: 'a · c · x · v · y',
      alt: 'Jugular venous pressure waveform illustrating a wave, c wave, x descent, v wave, and y descent',
      caption:
        'a = atrial contraction (absent in AF; cannon in CHB) · c = RV isovolumetric tricuspid bulge · x = atrial relaxation · v = venous filling against closed tricuspid · y = passive RV filling (blunted in tamponade; steep in constriction).',
      svg: (
        <svg viewBox="0 0 480 120" width="100%" height="120" role="img" aria-label="JVP waveform">
          <EcgGrid />
          <rect width="480" height="120" fill="url(#ecgLarge)" />
          <path
            d="M0,78 C20,78 36,28 52,28 C64,28 70,60 82,56 C92,52 96,42 104,48 C118,60 132,96 156,96 C180,96 196,42 216,42 C236,42 250,84 274,84 C298,84 316,28 332,28 C344,28 350,60 362,56 C372,52 376,42 384,48 C398,60 412,96 436,96 C456,96 468,60 480,48"
            fill="none"
            stroke="#a78bfa"
            strokeWidth="2.4"
          />
          <text x="48" y="20" fill="#ddd6fe" fontSize="12" fontFamily="monospace">a</text>
          <text x="100" y="38" fill="#ddd6fe" fontSize="12" fontFamily="monospace">c</text>
          <text x="152" y="112" fill="#ddd6fe" fontSize="12" fontFamily="monospace">x</text>
          <text x="212" y="34" fill="#ddd6fe" fontSize="12" fontFamily="monospace">v</text>
          <text x="270" y="102" fill="#ddd6fe" fontSize="12" fontFamily="monospace">y</text>
        </svg>
      ),
    };
  }

  if (unitId === 'CV06' || unitId === 'CV07' || unitId === 'CV18' || unitId === 'CV39') {
    return {
      eyebrow: 'Left Ventricular Pressure–Volume Loop',
      badge: 'ESPVR · EDPVR · Stroke Work',
      alt: 'Left ventricular pressure-volume loop showing preload EDV, afterload, ESV, and stroke volume',
      caption:
        'Loop width = Stroke Volume (EDV − ESV). ↑Preload widens loop right; ↑Afterload raises height & narrows SV (↑ESV); ↑Contractility steepens ESPVR and reduces ESV.',
      svg: (
        <svg viewBox="0 0 480 150" width="100%" height="150" role="img" aria-label="LV Pressure-Volume loop">
          <EcgGrid />
          <rect width="480" height="150" fill="url(#ecgLarge)" />
          <line x1="60" y1="125" x2="420" y2="125" stroke="#64748b" strokeWidth="1.5" />
          <line x1="60" y1="15" x2="60" y2="125" stroke="#64748b" strokeWidth="1.5" />
          <line x1="80" y1="120" x2="255" y2="20" stroke="#38bdf8" strokeWidth="1.4" strokeDasharray="5 4" />
          <path
            d="M170,115 L315,112 L315,52 C295,28 210,24 170,42 Z"
            fill="rgba(52, 211, 153, 0.14)"
            stroke="#34d399"
            strokeWidth="2.4"
          />
          <text x="195" y="24" fill="#7dd3fc" fontSize="10" fontFamily="monospace">ESPVR</text>
          <text x="155" y="140" fill="#cbd5e1" fontSize="10" fontFamily="monospace">ESV (~50 mL)</text>
          <text x="292" y="140" fill="#cbd5e1" fontSize="10" fontFamily="monospace">EDV (~120 mL)</text>
          <text x="218" y="78" fill="#6ee7b7" fontSize="11" fontFamily="monospace">SV = 70 mL</text>
          <text x="10" y="28" fill="#94a3b8" fontSize="10" fontFamily="monospace">LVP</text>
        </svg>
      ),
    };
  }

  return null;
}
