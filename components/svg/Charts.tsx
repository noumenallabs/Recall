import { MOCK_PROFILES } from "../../lib/mock-exam";

export function ProgressRing({
  value,
  max,
  size = 44,
  strokeWidth = 3.5,
  tone = "blue",
  label,
  className,
}: {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  tone?: "blue" | "ok" | "pen";
  label: string;
  className?: string;
}) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const stroke =
    tone === "ok"
      ? "var(--ok)"
      : tone === "pen"
        ? "var(--pen)"
        : "var(--ink-blue)";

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

function formatGaugeMark(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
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
  const net = safeGain - safePenalty;
  const ariaLabel = `Marks gained plus ${formatGaugeMark(safeGain)}, marks lost minus ${formatGaugeMark(safePenalty)}, net ${net >= 0 ? "+" : ""}${formatGaugeMark(net)}`;

  if (compact) {
    const maxMag = Math.max(safeGain, safePenalty, 1);
    const mid = width / 2;
    const halfSpan = mid - 6;
    const leftW = (safePenalty / maxMag) * halfSpan;
    const rightW = (safeGain / maxMag) * halfSpan;
    const barY = 4;
    const barH = 10;

    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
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
          <rect
            x={mid}
            y={barY}
            width={rightW}
            height={barH}
            rx={2}
            fill="var(--ok)"
          />
        )}
        <line
          x1={mid}
          y1={barY - 4}
          x2={mid}
          y2={barY + barH + 4}
          stroke="var(--ink)"
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  const total = safeGain + safePenalty;
  const zeroPct = total > 0 ? (safePenalty / total) * 100 : 50;
  const gainPct = total > 0 ? (safeGain / total) * 100 : 0;
  const netPct =
    total === 0
      ? 50
      : net >= 0
        ? safeGain > 0
          ? zeroPct + (net / safeGain) * gainPct
          : zeroPct
        : safePenalty > 0
          ? zeroPct - (Math.abs(net) / safePenalty) * zeroPct
          : zeroPct;
  const zeroLabelPct = Math.min(96, Math.max(4, zeroPct));
  const clampedNetPct = Math.min(98, Math.max(2, netPct));
  const netLabel = net > 0 ? `+${formatGaugeMark(net)}` : formatGaugeMark(net);

  return (
    <div
      className={className ? `ms2-coach-gauge ${className}` : "ms2-coach-gauge"}
    >
      <div className="ms2-coach-gauge__axis ui-num">
        <span className="ms2-coach-gauge__loss">
          {safePenalty > 0 ? `-${formatGaugeMark(safePenalty)}` : "0"} marks
          lost
        </span>
        <span className="ms2-coach-gauge__gain">
          {safeGain > 0 ? `+${formatGaugeMark(safeGain)}` : "0"} marks gained
        </span>
      </div>
      <svg
        width="100%"
        height={44}
        role="img"
        aria-label={ariaLabel}
        className="ms2-coach-gauge__svg"
      >
        <text
          x={`${zeroLabelPct.toFixed(2)}%`}
          y="10"
          textAnchor="middle"
          className="ms2-coach-gauge__zero ui-num"
        >
          0
        </text>
        <rect
          x="0%"
          y="16"
          width="100%"
          height="14"
          rx="3"
          fill="var(--surface-2)"
        />
        {safePenalty > 0 && (
          <rect
            x="0%"
            y="16"
            width={`${zeroPct.toFixed(2)}%`}
            height="14"
            rx="2"
            fill="url(#recall-hatch-pen)"
            stroke="var(--pen)"
            strokeWidth="1.2"
          />
        )}
        {safeGain > 0 && (
          <rect
            x={`${zeroPct.toFixed(2)}%`}
            y="16"
            width={`${gainPct.toFixed(2)}%`}
            height="14"
            rx="2"
            fill="var(--ok)"
          />
        )}
        <line
          x1={`${zeroPct.toFixed(2)}%`}
          y1="13"
          x2={`${zeroPct.toFixed(2)}%`}
          y2="33"
          stroke="var(--ink)"
          strokeWidth="1.75"
        />
        <svg
          x={`${clampedNetPct.toFixed(2)}%`}
          y="33"
          width="10"
          height="10"
          overflow="visible"
          aria-hidden="true"
        >
          <polygon
            points="0,0 5,5 0,10 -5,5"
            fill={net >= 0 ? "var(--ink-blue)" : "var(--pen)"}
          />
        </svg>
      </svg>
      <p className="chart-legend ms2-coach-gauge__legend">
        <span>
          <i className="key" data-s="wrong" aria-hidden="true" />
          Marks lost
        </span>
        <span>
          <i className="key" data-s="right" aria-hidden="true" />
          Marks gained
        </span>
        <span className="ui-num">
          <i
            className="ms2-coach-gauge__diamond"
            data-neg={net < 0 ? "true" : undefined}
            aria-hidden="true"
          />
          Net swing ({netLabel})
        </span>
      </p>
    </div>
  );
}

export function SubjectBulletBar({
  value,
  max = 100,
  marker,
  tone = "blue",
  width = "100%",
  height = 14,
  label,
  className,
}: {
  value: number;
  max?: number;
  marker?: number;
  tone?: "blue" | "pen" | "ok";
  width?: number | string;
  height?: number;
  label: string;
  className?: string;
}) {
  const frac = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const fillPct = frac * 100;
  const markerPct =
    marker !== undefined && max > 0
      ? Math.min(1, Math.max(0, marker / max)) * 100
      : undefined;
  const fill =
    tone === "pen"
      ? "var(--pen)"
      : tone === "ok"
        ? "var(--ok)"
        : "var(--ink-blue)";

  return (
    <svg
      width={width}
      height={height}
      role="img"
      aria-label={label}
      className={className ? `ms2-bullet-svg ${className}` : "ms2-bullet-svg"}
    >
      <rect
        x="0%"
        y={height / 2 - 4}
        width="100%"
        height="8"
        rx="4"
        fill="var(--surface-2)"
        stroke="var(--line)"
        strokeWidth="1"
      />
      {fillPct > 0 && (
        <rect
          x="0%"
          y={height / 2 - 4}
          width={`${fillPct.toFixed(2)}%`}
          height="8"
          rx="4"
          fill={fill}
        />
      )}
      {markerPct !== undefined && (
        <line
          x1={`${markerPct.toFixed(2)}%`}
          y1="1"
          x2={`${markerPct.toFixed(2)}%`}
          y2={height - 1}
          stroke="var(--ink-2)"
          strokeWidth="1.5"
          strokeDasharray="2 1.5"
        />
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
    tone:
      | "blue"
      | "blue-soft"
      | "ok"
      | "pen-hatch"
      | "ink-hatch"
      | "buffer"
      | "line";
  }>;
  markerFrac?: number;
  markerDanger?: boolean;
  height?: number;
  label: string;
  className?: string;
}) {
  const total = segments.reduce((s, seg) => s + Math.max(0, seg.frac), 0) || 1;
  let offset = 0;
  const fillFor = (tone: (typeof segments)[number]["tone"]) => {
    switch (tone) {
      case "blue":
        return "var(--ink-blue)";
      case "blue-soft":
        return "var(--ink-blue-soft)";
      case "ok":
        return "var(--ok)";
      case "pen-hatch":
        return "url(#recall-hatch-pen)";
      case "ink-hatch":
        return "url(#recall-hatch-ink)";
      case "buffer":
        return "url(#recall-hatch-buffer)";
      case "line":
        return "var(--line)";
    }
  };
  const strokeFor = (tone: (typeof segments)[number]["tone"]) => {
    if (tone === "pen-hatch") return "var(--pen)";
    if (tone === "blue-soft") return "var(--ink-blue)";
    if (tone === "ink-hatch" || tone === "buffer") return "var(--ink-2)";
    return "none";
  };

  return (
    <svg
      width="100%"
      height={height}
      role="img"
      aria-label={label}
      className={className}
      style={{ display: "block", overflow: "visible" }}
    >
      <rect
        x="0%"
        y="3"
        width="100%"
        height={height - 6}
        rx="3"
        fill="var(--surface-2)"
      />
      {segments.map((seg, idx) => {
        const pct = (Math.max(0, seg.frac) / total) * 100;
        const xPct = offset;
        offset += pct;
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
            strokeWidth={strokeFor(seg.tone) === "none" ? 0 : 1}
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
          strokeDasharray={markerDanger ? "3 2" : undefined}
        />
      )}
    </svg>
  );
}

export function ExamStructureDiagram({
  exam,
  width = 300,
  height = 48,
  className,
}: {
  exam: "neet-pg" | "ini-cet";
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
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      className={className}
      style={{ maxWidth: width }}
    >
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
              fill={i === 0 ? "var(--surface)" : "url(#recall-hatch-buffer)"}
              stroke={i === 0 ? "var(--ink-blue)" : "var(--ink-2)"}
              strokeWidth={i === 0 ? 1.6 : 1.2}
            />
            {i < blocks - 1 && (
              <g aria-hidden="true">
                <rect
                  x={lockX - 3.5}
                  y={22}
                  width="7"
                  height="5.5"
                  rx="1"
                  fill="var(--surface)"
                  stroke="var(--ink-2)"
                  strokeWidth="1.2"
                />
                <path
                  d={`M ${lockX - 2} 22 V 19.8 A 2 2 0 0 1 ${lockX + 2} 19.8 V 22`}
                  fill="none"
                  stroke="var(--ink-2)"
                  strokeWidth="1.2"
                />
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
      className={
        className ? `examiner-score-mark ${className}` : "examiner-score-mark"
      }
      style={{ width, height }}
    >
      <span className="sr-only">
        Score {score} out of {total}
      </span>
      <svg
        width={width}
        height={height}
        viewBox="0 0 84 72"
        fill="none"
        aria-hidden="true"
        focusable="false"
        style={{ position: "absolute", inset: 0 }}
      >
        <path
          d="M44 5 C66 4 80 18 79 36 C78 55 61 67 41 66 C19 65 4 52 5 34 C6 17 21 6 39 7"
          stroke="var(--ink-blue)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      <span
        aria-hidden="true"
        style={{
          position: "relative",
          fontFamily: "var(--font-serif)",
          fontWeight: 600,
          fontSize: "1.25rem",
          color: "var(--ink)",
        }}
      >
        {score}/{total}
      </span>
    </span>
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
      <rect
        x="0"
        y="2"
        width={width}
        height="8"
        rx="2"
        fill="var(--surface-2)"
      />
      {w1 > 0 && (
        <rect
          x="0"
          y="2"
          width={w1}
          height="8"
          rx="2"
          fill="var(--ink-blue-soft)"
          stroke="var(--ink-blue)"
          strokeWidth="1"
        />
      )}
      <rect
        x="0"
        y="14"
        width={width}
        height="8"
        rx="2"
        fill="var(--surface-2)"
      />
      {w2 > 0 && (
        <rect x="0" y="14" width={w2} height="8" rx="2" fill="var(--ok)" />
      )}
    </svg>
  );
}

export function EditorialArrow({
  width = 22,
  height = 12,
  className,
}: {
  width?: number;
  height?: number;
  className?: string;
}) {
  return (
    <svg
      width={width}
      height={height}
      viewBox="0 0 22 12"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path
        d="M1.5 6 H19.5 M14.8 2 L19.8 6 L14.8 10"
        stroke="var(--ok)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
