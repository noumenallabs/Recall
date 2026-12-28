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
      style={{width, height}}
    >
      <span className="sr-only">Score {score} out of {total}</span>
      <svg
        width={width}
        height={height}
        viewBox="0 0 84 72"
        fill="none"
        aria-hidden="true"
        focusable="false"
        className="examiner-score-mark__ring"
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
        className="examiner-score-mark__value"
      >
        {score}/{total}
      </span>
    </span>
  );
}
