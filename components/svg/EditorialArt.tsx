export function OmrSheetHero({ className }: { className?: string }) {
  const rows = [
    { y: 38, filled: 1, wrong: false },
    { y: 74, filled: 1, wrong: true, key: 2 },
    { y: 110, filled: 0, wrong: false },
    { y: 146, filled: 3, wrong: false },
  ];
  const cols = [62, 102, 142, 182];

  return (
    <figure
      className={className}
      style={{ position: "relative", display: "inline-block", margin: 0 }}
    >
      <svg
        width={280}
        height={180}
        viewBox="0 0 280 180"
        fill="none"
        role="img"
        aria-label="Marked OMR answer sheet showing a trap on question 2 corrected in red pen"
        style={{ display: "block", maxWidth: "100%", height: "auto" }}
      >
        <rect
          x="6"
          y="6"
          width="268"
          height="168"
          rx="8"
          fill="var(--surface)"
          stroke="var(--line-strong)"
          strokeWidth="1.5"
        />
        <line
          x1="42"
          y1="6"
          x2="42"
          y2="174"
          stroke="var(--line-strong)"
          strokeWidth="1.2"
        />
        {rows.map((row, rIdx) => (
          <g key={rIdx}>
            <line
              x1="16"
              y1={row.y}
              x2="32"
              y2={row.y}
              stroke="var(--ink-2)"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            {cols.map((cx, cIdx) => {
              const isFilled = row.filled === cIdx;
              const isKey = row.wrong && row.key === cIdx;
              return (
                <g key={cIdx}>
                  <circle
                    cx={cx}
                    cy={row.y}
                    r="9.5"
                    fill={isFilled ? "var(--ink-blue)" : "none"}
                    stroke={
                      isKey
                        ? "var(--ok)"
                        : isFilled
                          ? "var(--ink-blue)"
                          : "var(--ink-2)"
                    }
                    strokeWidth={isKey ? "2" : "1.4"}
                  />
                  {row.wrong && isFilled && (
                    <>
                      <path
                        d={`M ${cx - 12} ${row.y - 10} L ${cx + 12} ${row.y + 10}`}
                        stroke="var(--pen)"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M ${cx + 12} ${row.y - 10} L ${cx - 12} ${row.y + 10}`}
                        stroke="var(--pen)"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                      <path
                        d={`M ${cx + 6} ${row.y - 12} Q ${cx + 22} ${row.y - 24} ${cols[row.key!] - 2} ${row.y - 12}`}
                        stroke="var(--pen)"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        fill="none"
                      />
                    </>
                  )}
                </g>
              );
            })}
            <line
              x1="208"
              y1={row.y}
              x2="256"
              y2={row.y}
              stroke="var(--line)"
              strokeWidth="1.2"
            />
          </g>
        ))}
      </svg>
      <span
        className="svg-hand-note"
        style={{
          position: "absolute",
          right: 16,
          top: 62,
          transform: "rotate(-4deg)",
        }}
        aria-hidden="true"
      >
        trap! &minus;1
      </span>
    </figure>
  );
}

export function ForecastChartHero({ className }: { className?: string }) {
  const heights = [32, 48, 38, 86, 54, 62, 46];
  const baseY = 128;

  return (
    <svg
      width={260}
      height={156}
      viewBox="0 0 260 156"
      fill="none"
      role="img"
      aria-label="Seven-day review forecast showing a red-hatched peak day and smooth load curve"
      className={className}
      style={{ display: "block", maxWidth: "100%", height: "auto" }}
    >
      <rect
        x="6"
        y="6"
        width="248"
        height="144"
        rx="8"
        fill="var(--surface)"
        stroke="var(--line-strong)"
        strokeWidth="1.5"
      />
      <line
        x1="22"
        y1="68"
        x2="238"
        y2="68"
        stroke="var(--ink-2)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />
      <line
        x1="22"
        y1={baseY}
        x2="238"
        y2={baseY}
        stroke="var(--line-strong)"
        strokeWidth="1.2"
      />
      {heights.map((h, i) => {
        const x = 30 + i * 30;
        const isPeak = i === 3;
        return (
          <rect
            key={i}
            x={x}
            y={baseY - h}
            width="18"
            height={h}
            rx="2"
            shapeRendering="crispEdges"
            fill={isPeak ? "var(--ink-blue)" : "var(--ink-blue-soft)"}
            stroke="var(--ink-blue)"
            strokeWidth="1.2"
          />
        );
      })}
      <path
        d="M 39 96 C 56 82, 82 90, 99 88 C 114 86, 122 44, 129 42 C 138 40, 148 74, 159 74 C 172 74, 182 64, 189 66 C 202 69, 212 80, 219 82"
        stroke="var(--ink-blue)"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function BlueprintEmptyPreview({ className }: { className?: string }) {
  const bars = [18, 30, 24, 42, 28, 34, 22];
  return (
    <svg
      width={320}
      height={132}
      viewBox="0 0 320 132"
      fill="none"
      role="img"
      aria-label="Preview of your seven-day forecast and subject register once you answer your first cards"
      className={className}
      style={{
        display: "block",
        maxWidth: "100%",
        height: "auto",
        opacity: 0.55,
      }}
    >
      <rect
        x="2"
        y="2"
        width="316"
        height="128"
        rx="8"
        stroke="var(--line-strong)"
        strokeWidth="1.4"
        strokeDasharray="4 4"
      />
      <line
        x1="18"
        y1="74"
        x2="150"
        y2="74"
        stroke="var(--line-strong)"
        strokeWidth="1"
      />
      {bars.map((h, i) => (
        <rect
          key={i}
          x={22 + i * 18}
          y={74 - h}
          width="11"
          height={h}
          rx="1.5"
          stroke="var(--ink-2)"
          strokeWidth="1.1"
          strokeDasharray="2 2"
        />
      ))}
      {[24, 44, 64, 84].map((y, row) => (
        <g key={row}>
          <line
            x1="176"
            y1={y + 4}
            x2="212"
            y2={y + 4}
            stroke="var(--ink-2)"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <rect
            x="222"
            y={y}
            width="78"
            height="8"
            rx="2"
            stroke="var(--line-strong)"
            strokeWidth="1.2"
            strokeDasharray="3 2"
          />
        </g>
      ))}
      <line
        x1="18"
        y1="104"
        x2="302"
        y2="104"
        stroke="var(--line)"
        strokeWidth="1"
      />
    </svg>
  );
}

export function EmptyArtwork({
  variant,
  className,
}: {
  variant: "cleared" | "blank-sheet" | "blank-omr";
  className?: string;
}) {
  return (
    <svg
      width={96}
      height={64}
      viewBox="0 0 96 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect
        x="10"
        y="5"
        width="76"
        height="54"
        rx="5"
        fill="var(--surface)"
        stroke="var(--line-strong)"
        strokeWidth="1.4"
      />
      {variant === "blank-omr" ? (
        [18, 30, 42].map((y) => (
          <g key={y}>
            <line
              x1="18"
              y1={y}
              x2="26"
              y2={y}
              stroke="var(--ink-2)"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
            {[36, 48, 60, 72].map((cx) => (
              <circle
                key={cx}
                cx={cx}
                cy={y}
                r="3.4"
                stroke="var(--line-strong)"
                strokeWidth="1.3"
              />
            ))}
          </g>
        ))
      ) : (
        <>
          <line
            x1="24"
            y1="5"
            x2="24"
            y2="59"
            stroke="var(--line-strong)"
            strokeWidth="1.1"
          />
          {[20, 32, 44].map((y) => (
            <line
              key={y}
              x1="30"
              y1={y}
              x2="76"
              y2={y}
              stroke="var(--line)"
              strokeWidth="1.2"
            />
          ))}
          {variant === "cleared" && (
            <>
              <path
                d="M56 22 L61 27 L71 16"
                stroke="var(--ok)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M64 23 L68 27 L78 16"
                stroke="var(--ok)"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}
        </>
      )}
    </svg>
  );
}

export function StepCircle({
  step,
  className,
}: {
  step: number;
  className?: string;
}) {
  return (
    <span
      className={className ? `step-circle ${className}` : "step-circle"}
      aria-hidden="true"
    >
      <svg
        width={28}
        height={28}
        viewBox="0 0 28 28"
        fill="none"
        style={{ position: "absolute", inset: 0 }}
      >
        <path
          d="M15 2.4 C21.8 2.1 26 7.4 25.6 14.3 C25.2 21.1 20 25.8 13.4 25.6 C6.5 25.4 2.1 20.1 2.4 13.5 C2.7 7.1 7.6 2.8 13.4 2.6"
          stroke="var(--ink-blue)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
      <span
        style={{
          position: "relative",
          fontFamily: "var(--font-serif)",
          fontWeight: 600,
          fontSize: "0.875rem",
          color: "var(--ink-blue)",
        }}
      >
        {step}
      </span>
    </span>
  );
}
