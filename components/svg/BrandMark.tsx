export function BrandMark({
  size = 24,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <rect
        x="1.5"
        y="1.5"
        width="29"
        height="29"
        rx="6"
        fill="var(--surface)"
        stroke="var(--line-strong)"
        strokeWidth="1.5"
      />
      <circle
        cx="10.5"
        cy="10.5"
        r="3.8"
        stroke="var(--ink)"
        strokeWidth="1.6"
      />
      <circle cx="21.5" cy="10.5" r="4.1" fill="var(--ink-blue)" />
      <circle
        cx="10.5"
        cy="21.5"
        r="3.8"
        stroke="var(--ink)"
        strokeWidth="1.6"
      />
      <path
        d="M17.6 21.6 L20.3 24.2 L25.4 18.5"
        stroke="var(--ink)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ClearedStamp({
  size = 96,
  className,
  label = "All traps cleared",
}: {
  size?: number;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      role="img"
      aria-label={label}
      className={className}
    >
      <g transform="rotate(-6 48 48)">
        <circle cx="48" cy="48" r="43" stroke="var(--ok)" strokeWidth="2.25" />
        <circle
          cx="48"
          cy="48"
          r="36"
          stroke="var(--ok)"
          strokeWidth="1.25"
          strokeDasharray="3.5 3"
        />
        <path
          d="M31 49.5 L42.5 60.5 L66 36"
          stroke="var(--ok)"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          className="recall-pen-draw"
        />
        <path
          d="M38 68.5 H58"
          stroke="var(--ok)"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeOpacity="0.7"
        />
      </g>
    </svg>
  );
}
