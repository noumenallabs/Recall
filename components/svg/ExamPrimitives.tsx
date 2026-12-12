export function SvgDefs() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      style={{
        position: 'fixed',
        width: 0,
        height: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <pattern
          id="recall-hatch-pen"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--pen)" strokeWidth="1.25" />
        </pattern>
        <pattern
          id="recall-hatch-ink"
          width="6"
          height="6"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--ink-2)" strokeWidth="1.15" strokeOpacity="0.55" />
        </pattern>
        <pattern
          id="recall-hatch-buffer"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(-45)"
        >
          <line x1="0" y1="0" x2="0" y2="8" stroke="var(--ink-2)" strokeWidth="1" strokeOpacity="0.4" />
        </pattern>

        <symbol id="icon-repeat-loop" viewBox="0 0 14 14">
          <path
            d="M2.5 7A4.5 4.5 0 0 1 10.7 4.4M11.5 7A4.5 4.5 0 0 1 3.3 9.6"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M9.4 4.4h1.7V2.7M4.6 9.6H2.9v1.7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </symbol>

        <symbol id="omr-unvisited" viewBox="0 0 20 20">
          <rect
            x="2"
            y="2"
            width="16"
            height="16"
            rx="3"
            fill="var(--surface)"
            stroke="var(--line-strong)"
            strokeWidth="1.5"
          />
        </symbol>
        <symbol id="omr-answered" viewBox="0 0 20 20">
          <rect x="2" y="2" width="16" height="16" rx="3" fill="var(--ink-blue)" />
        </symbol>
        <symbol id="omr-marked" viewBox="0 0 20 20">
          <rect
            x="2"
            y="2"
            width="16"
            height="16"
            rx="3"
            fill="var(--surface)"
            stroke="var(--ink-2)"
            strokeWidth="1.5"
          />
          <path d="M12 2h5a1 1 0 0 1 1 1v5Z" fill="var(--ink)" />
        </symbol>
        <symbol id="omr-answered-marked" viewBox="0 0 20 20">
          <rect x="2" y="2" width="16" height="16" rx="3" fill="var(--ink-blue)" />
          <path d="M11.5 2h5.5a1 1 0 0 1 1 1v5.5Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="1" />
        </symbol>
        <symbol id="omr-current" viewBox="0 0 20 20">
          <rect
            x="1"
            y="1"
            width="18"
            height="18"
            rx="4"
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2"
          />
        </symbol>
      </defs>
    </svg>
  );
}

export function VerdictCheck({
  size = 18,
  animate = false,
  className,
}: {
  size?: number;
  animate?: boolean;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M3.2 9.6 L7.1 13.4 L14.8 4.8"
        stroke="var(--ok)"
        strokeWidth="var(--svg-stroke-bold, 2)"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className={animate ? 'recall-pen-draw' : undefined}
      />
    </svg>
  );
}

export function VerdictCross({
  size = 18,
  ringed = false,
  animate = false,
  className,
}: {
  size?: number;
  ringed?: boolean;
  animate?: boolean;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false" className={className}>
      {ringed && (
        <path
          d="M9.4 1.8 C13.9 1.6 16.5 5.1 16.3 9.2 C16.1 13.4 12.7 16.4 8.7 16.3 C4.4 16.2 1.6 12.9 1.8 8.7 C2 4.9 4.8 2.1 8.4 1.9"
          stroke="var(--pen)"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
      )}
      <path
        d="M5.2 5.2 L12.8 12.8"
        stroke="var(--pen)"
        strokeWidth="var(--svg-stroke-bold, 2)"
        strokeLinecap="round"
        pathLength={1}
        className={animate ? 'recall-pen-draw recall-pen-draw--s1' : undefined}
      />
      <path
        d="M12.8 5.2 L5.2 12.8"
        stroke="var(--pen)"
        strokeWidth="var(--svg-stroke-bold, 2)"
        strokeLinecap="round"
        pathLength={1}
        className={animate ? 'recall-pen-draw recall-pen-draw--s2' : undefined}
      />
    </svg>
  );
}

export function TrapUnderline({
  width = 48,
  className,
}: {
  width?: number;
  className?: string;
}) {
  return (
    <svg width={width} height="6" viewBox="0 0 48 6" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path
        d="M1.5 4.2 C14 1.9 33 1.7 46.5 3.6"
        stroke="var(--pen)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function OmrOptionRing({
  size = 28,
  state = 'idle',
  animate = false,
  className,
}: {
  size?: number;
  state?: 'idle' | 'selected' | 'correct' | 'wrong';
  animate?: boolean;
  className?: string;
}) {
  const stroke =
    state === 'correct'
      ? 'var(--ok)'
      : state === 'wrong'
        ? 'var(--pen)'
        : state === 'selected'
          ? 'var(--ink-blue)'
          : 'var(--line-strong)';
  const active = state !== 'idle';
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false" className={className}>
      {active ? (
        <path
          d="M14.8 2.4 C21.8 2.1 26 7.4 25.6 14.3 C25.2 21.1 20 25.8 13.4 25.6 C6.5 25.4 2.1 20.1 2.4 13.5 C2.7 7.1 7.6 2.8 13.4 2.6"
          stroke={stroke}
          strokeWidth="var(--svg-stroke-bold, 2)"
          strokeLinecap="round"
          pathLength={1}
          className={animate ? 'recall-pen-draw' : undefined}
        />
      ) : (
        <circle cx="14" cy="14" r="11.2" stroke={stroke} strokeWidth="1.4" />
      )}
    </svg>
  );
}

export type SessionMode = 'daily' | 'diagnostic' | 'recheck' | 'blind' | 'bank' | 'study' | 'hunt' | 'mock';

export function ModeEmblem({
  mode,
  size = 18,
  className,
}: {
  mode: SessionMode;
  size?: number;
  className?: string;
}) {
  const sw = 'var(--svg-stroke, 1.5)';
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true" focusable="false" className={className}>
      {mode === 'daily' && (
        <>
          <rect x="2.5" y="2.5" width="13" height="13" rx="2.5" stroke="var(--ink-blue)" strokeWidth={sw} />
          <path d="M5.5 6.5h7M5.5 9.5h4.5M5.5 12.5h6" stroke="var(--ink-2)" strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {mode === 'diagnostic' && (
        <path
          d="M2 10h3l2-5 3 8 2.2-5 1.3 2H16"
          stroke="var(--ink-blue)"
          strokeWidth={sw}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {mode === 'recheck' && (
        <>
          <path d="M14.5 9a5.5 5.5 0 1 1-1.5-3.8" stroke="var(--ok)" strokeWidth={sw} strokeLinecap="round" />
          <path d="M13 2.8v2.7h-2.7" stroke="var(--ok)" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {(mode === 'blind' || mode === 'hunt') && (
        <>
          <circle cx="9" cy="9" r="5.5" stroke="var(--ink-blue)" strokeWidth={sw} />
          <path d="M9 1.5v3M9 13.5v3M1.5 9h3M13.5 9h3" stroke="var(--ink-blue)" strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {mode === 'bank' && (
        <>
          <rect x="2.5" y="5" width="11" height="10" rx="2" stroke="var(--ink-blue)" strokeWidth={sw} />
          <path d="M5.5 3h9a1.5 1.5 0 0 1 1.5 1.5v7.5" stroke="var(--ink-2)" strokeWidth={sw} strokeLinecap="round" />
        </>
      )}
      {mode === 'study' && (
        <path
          d="M4.5 2.5h9v13L9 12.2l-4.5 3.3v-13Z"
          stroke="var(--ink-blue)"
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {mode === 'mock' && (
        <>
          <circle cx="9" cy="10" r="5.5" stroke="var(--ink)" strokeWidth={sw} />
          <path d="M9 7.2V10l2 1.2M7 2.2h4" stroke="var(--ink)" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function ExitMarginArrow({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M2.5 3v10" stroke="var(--line-strong)" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M13.5 8H5.5M8.5 5L5.5 8l3 3" stroke="currentColor" strokeWidth="var(--svg-stroke, 1.5)" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ActiveNibCaret({ size = 8, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={Math.round(size * 0.75)} viewBox="0 0 8 6" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M1 1h6L4 5.2 1 1Z" fill="var(--ink-blue)" />
    </svg>
  );
}

export function MarginCaret({
  size = 14,
  open = false,
  className,
}: {
  size?: number;
  open?: boolean;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 14 14"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{
        transform: open ? 'rotate(90deg)' : undefined,
        transition: 'transform 140ms ease',
      }}
    >
      <path d="M5 3.2 L9.5 7 L5 10.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ConfidenceStroke({
  level,
  className,
}: {
  level: 'sure' | 'unsure' | 'guess';
  className?: string;
}) {
  return (
    <svg width={32} height={10} viewBox="0 0 32 10" fill="none" aria-hidden="true" focusable="false" className={className}>
      {level === 'sure' && (
        <path d="M2 5.4 C11 4.6 21 4.5 30 5.1" stroke="var(--ink-blue)" strokeWidth="2.4" strokeLinecap="round" />
      )}
      {level === 'unsure' && (
        <path d="M2 5.5 Q6 2.2 10 5.5 T18 5.5 T26 5.5 T30 5" stroke="var(--ink-2)" strokeWidth="1.5" strokeLinecap="round" />
      )}
      {level === 'guess' && (
        <line x1="2" y1="5" x2="30" y2="5" stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="3.2 3.2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export function MissReasonGlyph({
  reason,
  size = 20,
  className,
}: {
  reason: string;
  size?: number;
  className?: string;
}) {
  const sw = 'var(--svg-stroke, 1.5)';
  const normalized = reason.toLowerCase();
  const isTrap = normalized.includes('trap');
  const isMixed = normalized.includes('mix');
  const isMisread = normalized.includes('misread') || normalized.includes('read');
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false" className={className}>
      {isTrap ? (
        <>
          <path d="M10 3.2v7.6" stroke="var(--pen)" strokeWidth="2.1" strokeLinecap="round" />
          <circle cx="10" cy="14.6" r="1.25" fill="var(--pen)" />
          <path d="M5.5 4.8 L3.2 3.5 M14.5 4.8 L16.8 3.5" stroke="var(--pen)" strokeWidth="1.3" strokeLinecap="round" />
        </>
      ) : isMixed ? (
        <>
          <path d="M4 7.2h11.5M12.5 4.5l3 2.7-3 2.7" stroke="var(--ink-blue)" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
          <path d="M16 12.8H4.5M7.5 10.1l-3 2.7 3 2.7" stroke="var(--ink-blue)" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : isMisread ? (
        <>
          <path d="M3 11.5 Q6.5 9 10 11.5 T17 11.5" stroke="var(--ink-2)" strokeWidth={sw} strokeLinecap="round" />
          <path d="M7.5 15.8 L10 12.8 L12.5 15.8" stroke="var(--ink-blue)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d="M7.8 6.4a2.4 2.4 0 1 1 3.7 2c-.9.6-1.5 1.1-1.5 2.1" stroke="var(--ink-2)" strokeWidth={sw} strokeLinecap="round" />
          <circle cx="10" cy="13.1" r="0.9" fill="var(--ink-2)" />
          <line x1="4.5" y1="16.2" x2="15.5" y2="16.2" stroke="var(--line-strong)" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function TrapMarginHook({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M3.5 2.5 C2.5 5 2.5 11 3.5 13.5 M3.5 8 H12.5 M9.8 5.5 L12.5 8 L9.8 10.5" stroke="var(--pen)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClearedMark({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={Math.round(size * 0.85)} viewBox="0 0 24 20" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M2.5 10.5 L6.5 14.5 L14.5 5.5" stroke="var(--ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="recall-pen-draw" />
      <path d="M9.5 11.2 L12.8 14.5 L21.2 5.2" stroke="var(--ok)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="recall-pen-draw recall-pen-draw--s2" />
    </svg>
  );
}

export function HuntReticleMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" fill="none" aria-hidden="true" focusable="false" className={className}>
      <circle cx="14" cy="14" r="8.5" stroke="var(--ink-blue)" strokeWidth="1.6" />
      <circle cx="14" cy="14" r="2.2" fill="var(--ink-blue)" />
      <path d="M14 2.5v4.5M14 21v4.5M2.5 14h4.5M21 14h4.5" stroke="var(--ink-blue)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function TrapTransitionGlyph({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={14} viewBox="0 0 24 14" fill="none" aria-hidden="true" focusable="false" className={className}>
      <path d="M3.5 4.2v5.6M0.7 7h5.6" stroke="var(--pen)" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M9 7h4.2M11.6 5.2 L13.4 7 L11.6 8.8" stroke="var(--ink-2)" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 7.3 L18.2 9.6 L22.5 4.4" stroke="var(--ok)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LogStepper({ step, className }: { step: 1 | 2; className?: string }) {
  return (
    <svg
      width={180}
      height={24}
      viewBox="0 0 180 24"
      fill="none"
      role="img"
      aria-label={`Step ${step} of 2`}
      className={className}
    >
      <line x1="24" y1="12" x2="156" y2="12" stroke="var(--line-strong)" strokeWidth="1.5" />
      {step === 2 && <line x1="24" y1="12" x2="156" y2="12" stroke="var(--ink-blue)" strokeWidth="2" />}
      {step === 1 ? (
        <circle cx="16" cy="12" r="7" fill="var(--ink-blue)" />
      ) : (
        <>
          <circle cx="16" cy="12" r="7" fill="var(--ok)" />
          <path d="M12.8 12.2 L15 14.4 L19.4 9.6" stroke="var(--bg)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      <circle
        cx="164"
        cy="12"
        r="7"
        fill={step === 2 ? 'var(--ink-blue)' : 'var(--surface)'}
        stroke={step === 2 ? 'var(--ink-blue)' : 'var(--line-strong)'}
        strokeWidth="1.6"
      />
    </svg>
  );
}

export function TrapTallyBadge({ count, className }: { count: number; className?: string }) {
  const capped = Math.min(Math.max(count, 0), 15);
  const groups = Math.ceil(capped / 5);
  if (groups === 0) return null;
  const width = groups * 24;
  return (
    <svg
      width={width}
      height={16}
      viewBox={`0 0 ${width} 16`}
      fill="none"
      role="img"
      aria-label={`${count} traps tallied`}
      className={className}
    >
      {Array.from({ length: groups }).map((_, g) => {
        const rem = Math.min(5, capped - g * 5);
        const ox = g * 24 + 2;
        return (
          <g key={g}>
            {Array.from({ length: Math.min(4, rem) }).map((__, i) => (
              <line
                key={i}
                x1={ox + i * 4.2}
                y1="2.5"
                x2={ox + i * 4.2}
                y2="13.5"
                stroke="var(--ink-2)"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            ))}
            {rem === 5 && (
              <line
                x1={ox - 1.5}
                y1="12.5"
                x2={ox + 14.5}
                y2="3.5"
                stroke="var(--pen)"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

export function EntryStatusGlyph({
  status,
  size = 16,
  className,
}: {
  status: 'saving' | 'saved' | 'failed' | 'keyDisputed';
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" className={className}>
      {status === 'saving' && (
        <circle cx="8" cy="8" r="5" stroke="var(--ink-blue)" strokeWidth="1.6" strokeDasharray="16 10" strokeLinecap="round" />
      )}
      {status === 'saved' && (
        <path d="M3 8.5 L6.4 11.8 L13 4.5" stroke="var(--ok)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {status === 'failed' && (
        <>
          <circle cx="8" cy="8" r="6" stroke="var(--pen)" strokeWidth="1.5" />
          <path d="M8 4.8v3.8" stroke="var(--pen)" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.9" fill="var(--pen)" />
        </>
      )}
      {status === 'keyDisputed' && (
        <path d="M4 2.5v11M4 3h8l-1.8 2.8L12 8.5H4" stroke="var(--ink-blue)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function ReceiptPerforation({ className }: { className?: string }) {
  return (
    <div className={className ? `receipt-perforation ${className}` : 'receipt-perforation'} aria-hidden="true">
      <svg width="12" height="16" viewBox="0 0 12 16" fill="none" style={{ flexShrink: 0 }}>
        <path d="M0 1 A7 7 0 0 1 0 15" fill="var(--bg)" stroke="var(--line-strong)" strokeWidth="1.2" />
      </svg>
      <svg width="100%" height="16" viewBox="0 0 100 16" preserveAspectRatio="none" fill="none" style={{ flex: 1 }}>
        <line x1="0" y1="8" x2="100" y2="8" stroke="var(--line-strong)" strokeWidth="1.2" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
      </svg>
      <svg width="12" height="16" viewBox="0 0 12 16" fill="none" style={{ flexShrink: 0 }}>
        <path d="M12 1 A7 7 0 0 0 12 15" fill="var(--bg)" stroke="var(--line-strong)" strokeWidth="1.2" />
      </svg>
    </div>
  );
}

export function RateDeltaArrow({
  direction,
  size = 14,
  className,
}: {
  direction: 'better' | 'worse' | 'flat';
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" fill="none" aria-hidden="true" focusable="false" className={className}>
      {direction === 'better' && (
        <path d="M3 3.5 L10.5 10.5 M6 10.5 H10.5 V6" stroke="var(--ink-blue)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {direction === 'worse' && (
        <path d="M3 10.5 L10.5 3.5 M6 3.5 H10.5 V8" stroke="var(--pen)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      )}
      {direction === 'flat' && (
        <path d="M2.5 7 H11.5 M8.8 4.5 L11.5 7 L8.8 9.5" stroke="var(--ink-2)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

export function RepeatLoopIcon({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden="true" focusable="false" className={className}>
      <use href="#icon-repeat-loop" />
    </svg>
  );
}

export function OfflineSyncGlyph({
  mode,
  size = 16,
  className,
}: {
  mode: 'offline' | 'syncing';
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" className={className}>
      {mode === 'offline' ? (
        <>
          <path d="M4.5 12h7a2.5 2.5 0 0 0 .4-4.96A3.8 3.8 0 0 0 5.1 5.6" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinecap="round" />
          <path d="M2.2 2.2 L13.8 13.8" stroke="var(--ink-2)" strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : (
        <use href="#icon-repeat-loop" x="1" y="1" width="14" height="14" />
      )}
    </svg>
  );
}

export function UtilityGlyph({
  kind,
  size = 16,
  className,
}: {
  kind: 'export' | 'danger' | 'filter-all' | 'filter-unseen' | 'filter-weak' | 'filter-mastered';
  size?: number;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false" className={className}>
      {kind === 'export' && (
        <>
          <path d="M8 2.5v7.5M5.2 5.2L8 2.5l2.8 2.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M3 10.5v2.2a.8.8 0 0 0 .8.8h8.4a.8.8 0 0 0 .8-.8v-2.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {kind === 'danger' && (
        <>
          <path d="M8 2.4 L14 13 H2 Z" stroke="var(--pen)" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M8 6.4v3.1" stroke="var(--pen)" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.75" fill="var(--pen)" />
        </>
      )}
      {kind === 'filter-all' && (
        <>
          <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.3" />
          <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" fill="var(--ink-blue)" />
          <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" fill="var(--ok)" />
          <rect x="9" y="9" width="4.5" height="4.5" rx="1" fill="var(--pen)" />
        </>
      )}
      {kind === 'filter-unseen' && (
        <rect x="3" y="3" width="10" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.5 2" />
      )}
      {kind === 'filter-weak' && (
        <>
          <circle cx="8" cy="8" r="5.2" stroke="var(--pen)" strokeWidth="1.4" />
          <path d="M8 5.2v3.2" stroke="var(--pen)" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="10.6" r="0.75" fill="var(--pen)" />
        </>
      )}
      {kind === 'filter-mastered' && (
        <path d="M3.2 8.4 L6.4 11.6 L13 4.8" stroke="var(--ok)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}
