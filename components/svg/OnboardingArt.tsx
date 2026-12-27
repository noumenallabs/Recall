import { examMeta, REVIEW_INTERVALS, type ExamKey } from "../../lib/onboarding";
import {
  ClearedMark,
  ConfidenceStroke,
  OmrOptionRing,
  RateDeltaArrow,
  ReceiptPerforation,
  RepeatLoopIcon,
  VerdictCheck,
  VerdictCross,
} from "./ExamPrimitives";
import { ExamStructureDiagram } from "./Charts";

const FONT = "var(--font-ui)";

/**
 * Plate 1: Your paper — exam structure, marking scheme, and optional sitting runway.
 * Reads all section counts and marking numbers dynamically from MOCK_PROFILES.
 */
export function OnboardingPaperPlate({
  exam,
  targetSitting,
  decorative = false,
}: {
  exam: ExamKey;
  targetSitting: string | null;
  decorative?: boolean;
}) {
  const meta = examMeta(exam);
  let monthsAway: number | null = null;
  let sittingLabel: string | null = null;
  if (targetSitting && /^\d{4}-\d{2}-\d{2}$/.test(targetSitting)) {
    const target = new Date(`${targetSitting}T00:00:00Z`);
    const now = new Date();
    const diff =
      (target.getUTCFullYear() - now.getUTCFullYear()) * 12 +
      (target.getUTCMonth() - now.getUTCMonth());
    monthsAway = Math.max(0, diff);
    sittingLabel = target.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    });
  }

  const shortRunway = monthsAway !== null && monthsAway <= 4;

  return (
    <div
      className="onboard-plate-inner"
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : "img"}
      aria-label={
        decorative
          ? undefined
          : `${meta.label}: ${meta.sections} sections of ${meta.questionsPerSection} questions, ${meta.marksLine}`
      }
    >
      <div className="onboard-plate-head">
        <span className="onboard-plate-title">{meta.label}</span>
        <span className="onboard-plate-marks">{meta.marksLine}</span>
      </div>
      <div className="onboard-plate-diagram">
        <ExamStructureDiagram exam={meta.profileId} width={360} height={48} />
      </div>
      <svg
        viewBox="0 0 360 92"
        width="100%"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <text x="0" y="18" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
          {meta.sections} sections × {meta.questionsPerSection} Qs ·{" "}
          {meta.sectionDurationMinutes} min each
        </text>
        {sittingLabel ? (
          <>
            <text
              x="0"
              y="44"
              fill="var(--ink)"
              fontSize="14"
              fontWeight="600"
              fontFamily={FONT}
            >
              Example split · {sittingLabel}
            </text>
            <rect
              x="0"
              y="54"
              width="248"
              height="12"
              rx="3"
              fill="var(--ink-blue-soft)"
              stroke="var(--ink-blue)"
              strokeWidth="1"
            />
            <rect
              x="252"
              y="54"
              width="108"
              height="12"
              rx="3"
              fill="var(--surface-2)"
              stroke="var(--line-strong)"
              strokeWidth="1"
            />
            <text
              x="0"
              y="84"
              fill={shortRunway ? "var(--ink-blue)" : "var(--ink-2)"}
              fontSize="14"
              fontFamily={FONT}
            >
              {shortRunway
                ? "Short runway: focus on traps and due reviews."
                : "Daily sets + final review buffer"}
            </text>
          </>
        ) : (
          <>
            <line
              x1="0"
              y1="42"
              x2="360"
              y2="42"
              stroke="var(--rule)"
              strokeWidth="1"
            />
            <text
              x="0"
              y="66"
              fill="var(--ink-2)"
              fontSize="14"
              fontFamily={FONT}
            >
              Total {meta.totalQuestions} questions · time-locked sections
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

/**
 * Plate 2: Certainty & traps — OMR option, three confidence strokes, and sure-but-wrong mark.
 */
export function CertaintyPlate() {
  return (
    <svg
      viewBox="0 0 360 156"
      width="100%"
      fill="none"
      role="img"
      aria-label="Example answer with Sure, Unsure, and Guess certainty choices. Sure but wrong makes a trap."
    >
      <rect
        x="1"
        y="1"
        width="358"
        height="154"
        rx="10"
        fill="var(--surface)"
        stroke="var(--line)"
        strokeWidth="1"
      />
      <text x="16" y="26" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
        Example
      </text>

      {/* OMR option row */}
      <g transform="translate(16, 40)">
        <OmrOptionRing size={26} state="wrong" />
        <text
          x="36"
          y="18"
          fill="var(--ink)"
          fontSize="14"
          fontWeight="600"
          fontFamily={FONT}
        >
          Option B selected
        </text>
        <g transform="translate(296, 4)">
          <VerdictCross size={18} ringed />
        </g>
      </g>

      {/* Confidence strip */}
      <line
        x1="16"
        y1="78"
        x2="344"
        y2="78"
        stroke="var(--rule)"
        strokeWidth="1"
      />
      <g transform="translate(16, 90)">
        <rect
          x="0"
          y="0"
          width="98"
          height="32"
          rx="6"
          fill="var(--ink-blue-soft)"
          stroke="var(--ink-blue)"
          strokeWidth="1.5"
        />
        <text
          x="12"
          y="21"
          fill="var(--ink)"
          fontSize="14"
          fontWeight="600"
          fontFamily={FONT}
        >
          Sure
        </text>
        <g transform="translate(56, 11)">
          <ConfidenceStroke level="sure" />
        </g>

        <rect
          x="108"
          y="0"
          width="108"
          height="32"
          rx="6"
          fill="var(--surface)"
          stroke="var(--line)"
          strokeWidth="1"
        />
        <text
          x="118"
          y="21"
          fill="var(--ink-2)"
          fontSize="14"
          fontFamily={FONT}
        >
          Unsure
        </text>
        <g transform="translate(174, 11)">
          <ConfidenceStroke level="unsure" />
        </g>

        <rect
          x="224"
          y="0"
          width="104"
          height="32"
          rx="6"
          fill="var(--surface)"
          stroke="var(--line)"
          strokeWidth="1"
        />
        <text
          x="234"
          y="21"
          fill="var(--ink-2)"
          fontSize="14"
          fontFamily={FONT}
        >
          Guess
        </text>
        <g transform="translate(286, 11)">
          <ConfidenceStroke level="guess" />
        </g>
      </g>

      {/* Trap label */}
      <text
        x="16"
        y="144"
        fill="var(--pen)"
        fontSize="14"
        fontWeight="600"
        fontFamily={FONT}
      >
        Sure + wrong = trap
      </text>
    </svg>
  );
}

/**
 * Plate 3: Real traps.reschedule review intervals (wrong/guess 1d, unsure 2-3-5-8d, sure 3-8-20-50d).
 */
export function ReviewGapsPlate() {
  const wrongLabel = `${REVIEW_INTERVALS.wrongOrGuess[0]}d`;
  const unsureLabel = `${REVIEW_INTERVALS.unsure.join(" → ")}d`;
  const sureLabel = `${REVIEW_INTERVALS.sure.join(" → ")}d`;

  return (
    <svg
      viewBox="0 0 360 156"
      width="100%"
      fill="none"
      role="img"
      aria-label={`Review intervals: Wrong or guess returns in ${wrongLabel}; unsure returns at ${unsureLabel}; sure returns at ${sureLabel}.`}
    >
      <rect
        x="1"
        y="1"
        width="358"
        height="154"
        rx="10"
        fill="var(--surface)"
        stroke="var(--line)"
        strokeWidth="1"
      />

      {/* Row 1: Wrong / Guess */}
      <text x="16" y="34" fontSize="14" fontWeight="600" fontFamily={FONT}>
        <tspan fill="var(--pen)">Wrong</tspan>
        <tspan fill="var(--ink-2)"> / </tspan>
        <tspan fill="var(--ink-blue)">Guess</tspan>
      </text>
      <line
        x1="140"
        y1="29"
        x2="176"
        y2="29"
        stroke="var(--ink)"
        strokeWidth="2"
      />
      <circle cx="176" cy="29" r="5" fill="var(--ink)" />
      <text x="190" y="34" fill="var(--ink)" fontSize="14" fontFamily={FONT}>
        {wrongLabel}
      </text>

      <line
        x1="16"
        y1="56"
        x2="344"
        y2="56"
        stroke="var(--rule)"
        strokeWidth="1"
      />

      {/* Row 2: Unsure */}
      <text
        x="16"
        y="84"
        fill="var(--ink-blue)"
        fontSize="14"
        fontWeight="600"
        fontFamily={FONT}
      >
        Unsure
      </text>
      <line
        x1="140"
        y1="79"
        x2="246"
        y2="79"
        stroke="var(--ink-blue)"
        strokeWidth="2"
      />
      <circle
        cx="164"
        cy="79"
        r="4"
        fill="var(--ink-blue-soft)"
        stroke="var(--ink-blue)"
        strokeWidth="1.5"
      />
      <circle
        cx="188"
        cy="79"
        r="4"
        fill="var(--ink-blue-soft)"
        stroke="var(--ink-blue)"
        strokeWidth="1.5"
      />
      <circle
        cx="214"
        cy="79"
        r="4"
        fill="var(--ink-blue-soft)"
        stroke="var(--ink-blue)"
        strokeWidth="1.5"
      />
      <circle cx="246" cy="79" r="4.5" fill="var(--ink-blue)" />
      <text x="260" y="84" fill="var(--ink)" fontSize="14" fontFamily={FONT}>
        {unsureLabel}
      </text>

      <line
        x1="16"
        y1="106"
        x2="344"
        y2="106"
        stroke="var(--rule)"
        strokeWidth="1"
      />

      {/* Row 3: Sure */}
      <text
        x="16"
        y="134"
        fill="var(--ok)"
        fontSize="14"
        fontWeight="600"
        fontFamily={FONT}
      >
        Sure
      </text>
      <line
        x1="140"
        y1="129"
        x2="334"
        y2="129"
        stroke="var(--ok)"
        strokeWidth="2"
      />
      <circle
        cx="168"
        cy="129"
        r="4"
        fill="var(--ok-soft)"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />
      <circle
        cx="204"
        cy="129"
        r="4"
        fill="var(--ok-soft)"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />
      <circle
        cx="256"
        cy="129"
        r="4"
        fill="var(--ok-soft)"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />
      <circle cx="334" cy="129" r="5" fill="var(--ok)" />
      <text x="140" y="149" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
        {sureLabel}
      </text>
    </svg>
  );
}

/**
 * Plate 4: Trap lifecycle — Miss -> Sure hit 1 -> 7+ days -> Sure hit 2 (Cleared).
 * Relapse return arc is dashed var(--ink); only the miss itself uses var(--pen).
 */
export function TrapLifecyclePlate() {
  return (
    <svg
      viewBox="0 0 360 156"
      width="100%"
      fill="none"
      role="img"
      aria-label="Trap clearance rule: a question you were sure of and got wrong, or missed in a grand test, becomes a trap. It clears after two sure correct answers on different questions at least 7 days apart."
    >
      <rect
        x="1"
        y="1"
        width="358"
        height="154"
        rx="10"
        fill="var(--surface)"
        stroke="var(--line)"
        strokeWidth="1"
      />

      {/* Connecting path */}
      <line
        x1="56"
        y1="58"
        x2="132"
        y2="58"
        stroke="var(--line-strong)"
        strokeWidth="1.5"
      />
      <line
        x1="168"
        y1="58"
        x2="236"
        y2="58"
        stroke="var(--ink-blue)"
        strokeWidth="1.5"
        strokeDasharray="4 3"
      />
      <line
        x1="272"
        y1="58"
        x2="306"
        y2="58"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />

      {/* Stage 1: Miss */}
      <circle
        cx="38"
        cy="58"
        r="18"
        fill="var(--trap-soft)"
        stroke="var(--pen)"
        strokeWidth="1.5"
      />
      <g transform="translate(29, 49)">
        <VerdictCross size={18} />
      </g>
      <text
        x="38"
        y="96"
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="14"
        fontFamily={FONT}
      >
        Sure miss
      </text>

      {/* Stage 2: Sure hit 1 */}
      <circle
        cx="150"
        cy="58"
        r="18"
        fill="var(--ok-soft)"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />
      <g transform="translate(141, 49)">
        <VerdictCheck size={18} />
      </g>
      <text
        x="150"
        y="96"
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="14"
        fontFamily={FONT}
      >
        Sure 1
      </text>

      {/* Gap badge */}
      <rect
        x="174"
        y="20"
        width="60"
        height="24"
        rx="12"
        fill="var(--ink-blue-soft)"
        stroke="var(--ink-blue)"
        strokeWidth="1"
      />
      <text
        x="204"
        y="37"
        textAnchor="middle"
        fill="var(--ink-blue)"
        fontSize="14"
        fontWeight="600"
        fontFamily={FONT}
      >
        7+ d
      </text>

      {/* Stage 3: Sure hit 2 */}
      <circle
        cx="254"
        cy="58"
        r="18"
        fill="var(--ok-soft)"
        stroke="var(--ok)"
        strokeWidth="1.5"
      />
      <g transform="translate(245, 49)">
        <VerdictCheck size={18} />
      </g>
      <text
        x="254"
        y="96"
        textAnchor="middle"
        fill="var(--ink)"
        fontSize="14"
        fontFamily={FONT}
      >
        Sure 2
      </text>

      {/* Stage 4: Cleared */}
      <g transform="translate(310, 48)">
        <ClearedMark size={26} />
      </g>
      <text
        x="322"
        y="96"
        textAnchor="middle"
        fill="var(--ok)"
        fontSize="14"
        fontWeight="600"
        fontFamily={FONT}
      >
        Clear
      </text>

      {/* Relapse arc in dashed var(--ink), NOT red */}
      <path
        d="M 254 106 Q 146 140 38 106"
        stroke="var(--ink)"
        strokeWidth="1.25"
        strokeDasharray="4 4"
        fill="none"
      />
      <text
        x="180"
        y="144"
        textAnchor="middle"
        fill="var(--ink-2)"
        fontSize="14"
        fontFamily={FONT}
      >
        Miss again: restarts
      </text>
    </svg>
  );
}

/**
 * Plate 5: GT Receipt — miniature tear-off receipt labeled "Example" with repeat-trap callout.
 */
export function GtReceiptPlate() {
  return (
    <div
      className="onboard-receipt-plate"
      role="img"
      aria-label="Example grand test receipt showing trap rate change and repeat traps."
    >
      <div className="onboard-receipt-plate__head">
        <span>Example GT</span>
        <span className="onboard-receipt-plate__rate">
          <RateDeltaArrow direction="better" size={14} />
          <span>14% traps</span>
        </span>
      </div>
      <ReceiptPerforation />
      <div className="onboard-receipt-plate__body">
        <div className="onboard-receipt-plate__row">
          <span>Logged misses</span>
          <strong>3</strong>
        </div>
        <div className="onboard-receipt-plate__row">
          <span className="onboard-receipt-plate__repeat">
            <RepeatLoopIcon size={14} />
            <span>Repeat trap</span>
          </span>
          <strong>2×</strong>
        </div>
      </div>
    </div>
  );
}

/**
 * Reusable circular section timer ring.
 * Uses var(--ink) normally; under 10% remaining switches to var(--ink-blue) with bold text (never red).
 */
export function SectionTimerRing({
  remainingSeconds,
  totalSeconds,
  sectionLabel = "Sec 1",
  size = 64,
}: {
  remainingSeconds: number;
  totalSeconds: number;
  sectionLabel?: string;
  size?: number;
}) {
  const safeTotal = Math.max(1, totalSeconds);
  const clamped = Math.max(0, Math.min(safeTotal, remainingSeconds));
  const ratio = clamped / safeTotal;
  const lowTime = ratio <= 0.1;
  const r = 24;
  const circumference = 2 * Math.PI * r;
  const dashOffset = circumference * (1 - ratio);
  const mins = Math.floor(clamped / 60);
  const secs = String(clamped % 60).padStart(2, "0");

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={`${sectionLabel}: ${mins}:${secs} remaining`}
    >
      <circle cx="32" cy="32" r={r} stroke="var(--line)" strokeWidth="4" />
      <circle
        cx="32"
        cy="32"
        r={r}
        stroke={lowTime ? "var(--ink-blue)" : "var(--ink)"}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 32 32)"
      />
      <text
        x="32"
        y="37"
        textAnchor="middle"
        fill={lowTime ? "var(--ink-blue)" : "var(--ink)"}
        fontSize="14"
        fontWeight={lowTime ? "700" : "600"}
        fontFamily={FONT}
      >
        {mins}:{secs}
      </text>
    </svg>
  );
}

/**
 * Plate 6: Mock section lock & OMR sprite palette + low-time blue timer ring.
 */
export function MockPalettePlate() {
  return (
    <div
      className="onboard-mock-plate"
      role="img"
      aria-label="Example mock palette showing answered, marked, current, and unvisited question tiles alongside a section timer."
    >
      <svg
        viewBox="0 0 248 112"
        width="100%"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <text x="0" y="18" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
          Example · Section 1
        </text>
        <g transform="translate(0, 28)">
          <use href="#omr-answered" x="0" y="0" width="36" height="36" />
          <use href="#omr-marked" x="44" y="0" width="36" height="36" />
          <use href="#omr-current" x="88" y="0" width="36" height="36" />
          <use href="#omr-unvisited" x="132" y="0" width="36" height="36" />
        </g>
        <text x="0" y="92" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
          Dark corner: marked
        </text>
      </svg>
      <div className="onboard-mock-plate__timer">
        <SectionTimerRing
          remainingSeconds={210}
          totalSeconds={2520}
          sectionLabel="Section 1"
          size={72}
        />
      </div>
    </div>
  );
}

/**
 * Plate 7: Concept matrix — single SVG showing 4 example subjects sorted weakest first.
 */
export function ConceptMatrixPlate() {
  const rows: readonly {
    label: string;
    states: readonly ("weak" | "progress" | "done" | "unseen")[];
  }[] = [
    {
      label: "Pharmacology",
      states: ["weak", "weak", "weak", "progress", "unseen"],
    },
    {
      label: "Anatomy",
      states: ["weak", "progress", "progress", "done", "unseen"],
    },
    {
      label: "Pathology",
      states: ["progress", "done", "done", "unseen", "unseen"],
    },
    {
      label: "Medicine",
      states: ["done", "done", "done", "progress", "unseen"],
    },
  ];

  return (
    <svg
      viewBox="0 0 360 156"
      width="100%"
      fill="none"
      role="img"
      aria-label="Example subject concept matrix sorted weakest first"
    >
      <rect
        x="1"
        y="1"
        width="358"
        height="154"
        rx="10"
        fill="var(--surface)"
        stroke="var(--line)"
        strokeWidth="1"
      />
      <text x="16" y="26" fill="var(--ink-2)" fontSize="14" fontFamily={FONT}>
        Example · weakest first
      </text>
      {rows.map((row, rIdx) => {
        const y = 48 + rIdx * 26;
        return (
          <g key={row.label}>
            <text
              x="16"
              y={y + 12}
              fill="var(--ink)"
              fontSize="14"
              fontFamily={FONT}
            >
              {row.label}
            </text>
            {row.states.map((state, cIdx) => {
              const x = 152 + cIdx * 34;
              if (state === "done") {
                return (
                  <rect
                    key={cIdx}
                    x={x}
                    y={y}
                    width="22"
                    height="14"
                    rx="3"
                    fill="var(--ok)"
                  />
                );
              }
              if (state === "progress") {
                return (
                  <rect
                    key={cIdx}
                    x={x}
                    y={y}
                    width="22"
                    height="14"
                    rx="3"
                    fill="var(--ink-blue-soft)"
                    stroke="var(--ink-blue)"
                    strokeWidth="1"
                  />
                );
              }
              if (state === "weak") {
                return (
                  <rect
                    key={cIdx}
                    x={x}
                    y={y}
                    width="22"
                    height="14"
                    rx="3"
                    fill="var(--trap-soft)"
                    stroke="var(--pen)"
                    strokeWidth="1.5"
                  />
                );
              }
              return (
                <rect
                  key={cIdx}
                  x={x}
                  y={y}
                  width="22"
                  height="14"
                  rx="3"
                  fill="var(--surface)"
                  stroke="var(--line-strong)"
                  strokeWidth="1.25"
                />
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}
