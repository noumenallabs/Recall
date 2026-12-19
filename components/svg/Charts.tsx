import {MOCK_PROFILES} from '../../lib/mock-exam';

export function ProgressRing({
  value,
  max,
  size = 44,
  strokeWidth = 3.5,
  tone = 'blue',
  label,
  className,
}: {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  tone?: 'blue' | 'ok' | 'pen';
  label: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const stroke =
    tone === 'ok' ? 'var(--ok)' : tone === 'pen' ? 'var(--pen)' : 'var(--ink-blue)';

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      className={className}
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--line)"
        strokeWidth={strokeWidth}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={stroke}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - ratio)}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

export function StreakDots({
  days,
  className,
}: {
  days: Array<{ label: string; met: boolean; today?: boolean }>;
  className?: string;
}) {
  const count = Math.max(days.length, 1);
  const pitch = 12;
  const width = count * pitch;
  const metCount = days.filter((d) => d.met).length;

  return (
    <svg
      width={width}
      height={14}
      viewBox={`0 0 ${width} 14`}
      role="img"
      aria-label={`${metCount} of ${days.length} recent days completed`}
      className={className}
    >
      {days.map((d, i) => {
        const cx = i * pitch + pitch / 2;
        return (
          <g key={`${d.label}-${i}`}>
            {d.today && (
              <circle cx={cx} cy={7} r={5.6} fill="none" stroke="var(--ink-2)" strokeWidth="1" />
            )}
            <circle
              cx={cx}
              cy={7}
              r={3.4}
              fill={d.met ? 'var(--ink-blue)' : 'none'}
              stroke={d.met ? 'var(--ink-blue)' : 'var(--line-strong)'}
              strokeWidth="1.4"
            />
          </g>
        );
      })}
    </svg>
  );
}

export function DecaySparkline({
  rStart,
  rEnd,
  rNow,
  nowFrac = 0.45,
  width = 112,
  height = 28,
  className,
}: {
  rStart: number;
  rEnd: number;
  rNow: number;
  nowFrac?: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  const pad = 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const yOf = (r: number) => pad + (1 - clamp(r)) * (height - pad * 2);
  const y0 = yOf(rStart);
  const y1 = yOf(rEnd);
  const y70 = yOf(0.7);
  const xc = width * 0.36;
  const yc = y0 + 0.72 * (y1 - y0);
  const xNow = pad + clamp(nowFrac) * (width - pad * 2);
  const yNow = yOf(rNow);
  const danger = rNow < 0.45;
  const curve = `M ${pad} ${y0.toFixed(1)} Q ${xc.toFixed(1)} ${yc.toFixed(1)} ${width - pad} ${y1.toFixed(1)}`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Estimated recall ${Math.round(clamp(rNow) * 100)} percent`}
      className={className}
    >
      <line
        x1={pad}
        y1={y70}
        x2={width - pad}
        y2={y70}
        stroke="var(--line-strong)"
        strokeWidth="1"
        strokeDasharray="2.5 2.5"
      />
      {danger && (
        <path
          d={`${curve} L ${width - pad} ${height - pad} L ${pad} ${height - pad} Z`}
          fill="url(#recall-hatch-ink)"
          opacity="0.35"
        />
      )}
      <path
        d={curve}
        fill="none"
        stroke={danger ? 'var(--ink)' : 'var(--ink-blue)'}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <circle
        cx={xNow}
        cy={yNow}
        r="2.75"
        fill={danger ? 'var(--ink)' : 'var(--ink-blue)'}
        stroke="var(--bg)"
        strokeWidth="1.2"
      />
    </svg>
  );
}

export function CalibrationGauge({
  gainMarks,
  penaltyMarks,
  width = 260,
  height = 36,
  compact = false,
  className,
}: {
  gainMarks: number;
  penaltyMarks: number;
  width?: number;
  height?: number;
  compact?: boolean;
  className?: string;
}) {
  const safeGain = Math.max(0, gainMarks);
  const safePenalty = Math.max(0, penaltyMarks);
  const maxMag = Math.max(safeGain, safePenalty, 1);
  const mid = width / 2;
  const halfSpan = mid - (compact ? 6 : 12);
  const leftW = (safePenalty / maxMag) * halfSpan;
  const rightW = (safeGain / maxMag) * halfSpan;
  const net = safeGain - safePenalty;
  const netX = mid + (Math.max(-maxMag, Math.min(maxMag, net)) / maxMag) * halfSpan;
  const barY = compact ? 4 : 9;
  const barH = compact ? 10 : 14;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Marks gained plus ${safeGain.toFixed(1)}, marks lost minus ${safePenalty.toFixed(1)}, net ${net >= 0 ? '+' : ''}${net.toFixed(1)}`}
      className={className}
    >
      {leftW > 0 && (
        <rect
          x={mid - leftW}
          y={barY}
          width={leftW}
          height={barH}
          rx={2}
          fill="url(#recall-hatch-pen)"
          stroke="var(--pen)"
          strokeWidth="1.2"
        />
      )}
      {rightW > 0 && (
        <rect x={mid} y={barY} width={rightW} height={barH} rx={2} fill="var(--ok)" />
      )}
      <line x1={mid} y1={barY - 4} x2={mid} y2={barY + barH + 4} stroke="var(--ink)" strokeWidth="1.5" />
      {!compact && (
        <path
          d={`M ${netX} ${barY + barH + 2} L ${netX + 4} ${barY + barH + 7} L ${netX} ${barY + barH + 11} L ${netX - 4} ${barY + barH + 7} Z`}
          fill={net >= 0 ? 'var(--ink-blue)' : 'var(--pen)'}
        />
      )}
    </svg>
  );
}

export function SubjectBulletBar({
  value,
  max = 100,
  marker,
  tone = 'blue',
  width = 120,
  height = 14,
  label,
  className,
}: {
  value: number;
  max?: number;
  marker?: number;
  tone?: 'blue' | 'pen' | 'ok';
  width?: number;
  height?: number;
  label: string;
  className?: string;
}) {
  const frac = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const fillW = frac * width;
  const markerX = marker !== undefined && max > 0 ? Math.min(1, Math.max(0, marker / max)) * width : undefined;
  const fill = tone === 'pen' ? 'var(--pen)' : tone === 'ok' ? 'var(--ok)' : 'var(--ink-blue)';

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={className}>
      <rect x="0" y={height / 2 - 3} width={width} height="6" rx="3" fill="var(--surface-2)" stroke="var(--line)" strokeWidth="1" />
      {fillW > 0 && <rect x="0" y={height / 2 - 3} width={fillW} height="6" rx="3" fill={fill} />}
      {markerX !== undefined && (
        <line x1={markerX} y1="1" x2={markerX} y2={height - 1} stroke="var(--ink-2)" strokeWidth="1.4" strokeDasharray="2 1.5" />
      )}
    </svg>
  );
}

export function TimelineBar({
  segments,
  markerFrac,
  markerDanger = false,
  height = 16,
  label,
  className,
}: {
  segments: Array<{
    frac: number;
    tone: 'blue' | 'blue-soft' | 'ok' | 'pen-hatch' | 'ink-hatch' | 'buffer' | 'line';
  }>;
  markerFrac?: number;
  markerDanger?: boolean;
  height?: number;
  label: string;
  className?: string;
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.frac), 0) || 1;
  const positionedSegments = segments.reduce<Array<{seg: (typeof segments)[number]; xPct: number; pct: number}>>((acc, seg) => {
    const pct = (Math.max(0, seg.frac) / total) * 100;
    const prev = acc[acc.length - 1];
    const xPct = prev ? prev.xPct + prev.pct : 0;
    acc.push({seg, xPct, pct});
    return acc;
  }, []);
  const fillFor = (tone: (typeof segments)[number]['tone']) => {
    switch (tone) {
      case 'blue': return 'var(--ink-blue)';
      case 'blue-soft': return 'var(--ink-blue-soft)';
      case 'ok': return 'var(--ok)';
      case 'pen-hatch': return 'url(#recall-hatch-pen)';
      case 'ink-hatch': return 'url(#recall-hatch-ink)';
      case 'buffer': return 'url(#recall-hatch-buffer)';
      case 'line': return 'var(--line)';
    }
  };
  const strokeFor = (tone: (typeof segments)[number]['tone']) => {
    if (tone === 'pen-hatch') return 'var(--pen)';
    if (tone === 'blue-soft') return 'var(--ink-blue)';
    if (tone === 'ink-hatch' || tone === 'buffer') return 'var(--ink-2)';
    return 'none';
  };

  return (
    <svg width="100%" height={height} role="img" aria-label={label} className={className} style={{ display: 'block', overflow: 'visible' }}>
      <rect x="0%" y="3" width="100%" height={height - 6} rx="3" fill="var(--surface-2)" />
      {positionedSegments.map(({seg, xPct, pct}, idx) => {
        if (pct <= 0) return null;
        return (
          <rect
            key={idx}
            x={`${xPct.toFixed(2)}%`}
            y="3"
            width={`${pct.toFixed(2)}%`}
            height={height - 6}
            fill={fillFor(seg.tone)}
            stroke={strokeFor(seg.tone)}
            strokeWidth={strokeFor(seg.tone) === 'none' ? 0 : 1}
          />
        );
      })}
      {markerFrac !== undefined && (
        <line
          x1={`${(Math.min(1, Math.max(0, markerFrac)) * 100).toFixed(2)}%`}
          y1="0"
          x2={`${(Math.min(1, Math.max(0, markerFrac)) * 100).toFixed(2)}%`}
          y2={height}
          stroke="var(--ink)"
          strokeWidth="2"
          strokeDasharray={markerDanger ? '3 2' : undefined}
        />
      )}
    </svg>
  );
}

export function ActivityBars({
  days,
  goal,
  width = 280,
  height = 96,
  label,
  className,
}: {
  days: Array<{ label: string; count: number; overflow?: boolean }>;
  goal?: number;
  width?: number;
  height?: number;
  label: string;
  className?: string;
}) {
  const maxVal = Math.max(goal ?? 0, ...days.map((d) => d.count), 1);
  const topPad = 8;
  const bottomPad = 14;
  const plotH = height - topPad - bottomPad;
  const slotW = width / Math.max(days.length, 1);
  const barW = Math.max(4, Math.min(24, slotW - 4));
  const goalY = goal !== undefined ? topPad + (1 - Math.min(1, goal / maxVal)) * plotH : undefined;

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={className}
      style={{ display: 'block' }}
    >
      <line x1="0" y1={height - bottomPad} x2={width} y2={height - bottomPad} stroke="var(--line-strong)" strokeWidth="1" />
      {goalY !== undefined && (
        <line
          x1="0"
          y1={goalY}
          x2={width}
          y2={goalY}
          stroke="var(--ink-2)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}
      {days.map((d, i) => {
        const h = d.count > 0 ? Math.max(3, (d.count / maxVal) * plotH) : 0;
        const x = i * slotW + (slotW - barW) / 2;
        const y = height - bottomPad - h;
        const isOverflow = Boolean(d.overflow || (goal !== undefined && d.count > goal));
        return (
          <g key={`${d.label}-${i}`}>
            {h > 0 && (
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="1.5"
                shapeRendering="crispEdges"
                fill={isOverflow ? 'url(#recall-hatch-ink)' : 'var(--ink-blue)'}
                stroke={isOverflow ? 'var(--ink-2)' : 'none'}
                strokeWidth={isOverflow ? 1.2 : 0}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function ExamStructureDiagram({
  exam,
  width = 300,
  height = 48,
  className,
}: {
  exam: 'neet-pg' | 'ini-cet';
  width?: number;
  height?: number;
  className?: string;
}) {
  // Read the structure from the scoring rules so the spoken label can't drift from the exam.
  const profile = MOCK_PROFILES[exam];
  const blocks = profile.sectionCount;
  const gap = 14;
  const blockW = (width - gap * (blocks - 1) - 8) / blocks;
  const label = `${profile.label} structure: ${blocks} locked sections of ${profile.questionsPerSection} questions and ${profile.sectionDurationMinutes} minutes each`;

  return (
    <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={className} style={{ maxWidth: width }}>
      {Array.from({ length: blocks }).map((_, i) => {
        const x = 4 + i * (blockW + gap);
        const lockX = x + blockW + gap / 2;
        return (
          <g key={i}>
            <rect
              x={x}
              y={8}
              width={blockW}
              height={32}
              rx="4"
              fill={i === 0 ? 'var(--surface)' : 'url(#recall-hatch-buffer)'}
              stroke={i === 0 ? 'var(--ink-blue)' : 'var(--ink-2)'}
              strokeWidth={i === 0 ? 1.6 : 1.2}
            />
            {i < blocks - 1 && (
              <g aria-hidden="true">
                <rect x={lockX - 3.5} y={22} width="7" height="5.5" rx="1" fill="var(--surface)" stroke="var(--ink-2)" strokeWidth="1.2" />
                <path d={`M ${lockX - 2} 22 V 19.8 A 2 2 0 0 1 ${lockX + 2} 19.8 V 22`} fill="none" stroke="var(--ink-2)" strokeWidth="1.2" />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function ExaminerScoreMark({
  score,
  total,
  width = 84,
  height = 72,
  className,
}: {
  score: number;
  total: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <span
      className={className ? `examiner-score-mark ${className}` : 'examiner-score-mark'}
      style={{ width, height }}
      aria-label={`Score ${score} out of ${total}`}
    >
      <svg
        width={width}
        height={height}
        viewBox="0 0 84 72"
        fill="none"
        aria-hidden="true"
        focusable="false"
        style={{ position: 'absolute', inset: 0 }}
      >
        <path
          d="M44 5 C66 4 80 18 79 36 C78 55 61 67 41 66 C19 65 4 52 5 34 C6 17 21 6 39 7"
          stroke="var(--ink-blue)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span style={{ position: 'relative', fontFamily: 'var(--font-serif)', fontWeight: 600, fontSize: '1.25rem', color: 'var(--ink)' }}>
        {score}/{total}
      </span>
    </span>
  );
}

export function HeroScoreRing({ size = 160, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 160 160"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}
    >
      <path
        d="M84 8 C126 6 153 38 151 81 C149 124 117 152 76 151 C34 150 7 118 9 77 C11 37 41 11 76 10"
        stroke="var(--ink-blue)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function PairedComparisonBar({
  firstPct,
  recheckPct,
  width = 140,
  height = 24,
  className,
}: {
  firstPct: number;
  recheckPct: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  const w1 = (clamp(firstPct) / 100) * width;
  const w2 = (clamp(recheckPct) / 100) * width;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`First attempt ${Math.round(firstPct)} percent, re-check ${Math.round(recheckPct)} percent`}
      className={className}
    >
      <rect x="0" y="2" width={width} height="8" rx="2" fill="var(--surface-2)" />
      {w1 > 0 && <rect x="0" y="2" width={w1} height="8" rx="2" fill="var(--ink-blue-soft)" stroke="var(--ink-blue)" strokeWidth="1" />}
      <rect x="0" y="14" width={width} height="8" rx="2" fill="var(--surface-2)" />
      {w2 > 0 && <rect x="0" y="14" width={w2} height="8" rx="2" fill="var(--ok)" />}
    </svg>
  );
}

export function EditorialArrow({ width = 22, height = 12, className }: { width?: number; height?: number; className?: string }) {
  return (
    <svg width={width} height={height} viewBox="0 0 22 12" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M1.5 6 H19.5 M14.8 2 L19.8 6 L14.8 10" stroke="var(--ok)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
