import type { ButtonHTMLAttributes, MouseEvent, ReactNode, Ref } from "react";
import { Check, X } from "lucide-react";
import { cx } from "./cx";

export type OptionState =
  | "idle"
  | "selected"
  | "eliminated"
  | "correct"
  | "wrong"
  | "dimmed";

export type OptionButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "type"
> & {
  ref?: Ref<HTMLButtonElement>;
  letter: string;
  state?: OptionState;
  eliminated?: boolean;
  onToggleEliminate?: () => void;
  ringedWrong?: boolean;
  compact?: boolean;
  children: ReactNode;
};

const STATE_LABEL: Partial<Record<OptionState, string>> = {
  correct: "Correct answer",
  wrong: "Your answer, incorrect",
  eliminated: "Crossed out",
};

export function OptionButton({
  ref,
  letter,
  state = "idle",
  eliminated = false,
  onToggleEliminate,
  ringedWrong = false,
  compact = false,
  children,
  className,
  role,
  disabled,
  onContextMenu,
  ...rest
}: OptionButtonProps) {
  const isGraded =
    state === "correct" || state === "wrong" || state === "dimmed";
  const effectiveState: OptionState = isGraded
    ? state
    : state === "selected"
      ? "selected"
      : state === "eliminated" || eliminated
        ? "eliminated"
        : "idle";
  const isEliminated = effectiveState === "eliminated";
  const canEliminate = Boolean(onToggleEliminate) && !disabled && !isGraded;
  const isCheckableRole = role === "radio" || role === "checkbox";
  const pressed = isCheckableRole
    ? undefined
    : effectiveState === "idle" || effectiveState === "eliminated"
      ? false
      : effectiveState === "selected"
        ? true
        : undefined;
  const hidden = STATE_LABEL[effectiveState];

  function handleContextMenu(event: MouseEvent<HTMLButtonElement>) {
    onContextMenu?.(event);
    if (event.defaultPrevented || !canEliminate || !onToggleEliminate) return;
    event.preventDefault();
    onToggleEliminate();
  }

  const button = (
    <button
      ref={ref}
      type="button"
      role={role}
      disabled={disabled}
      className={cx(
        "ui-option q2-option",
        compact && "q2-option--compact",
        canEliminate && "ui-option--eliminable",
        className,
      )}
      data-state={effectiveState}
      data-ringed-wrong={ringedWrong && state === "wrong" ? "true" : undefined}
      aria-pressed={pressed}
      onContextMenu={handleContextMenu}
      {...rest}
    >
      <span className="ui-option__letter q2-option__letter" aria-hidden="true">
        {letter}
      </span>
      <span className="ui-option__text q2-option__text">
        {children}
        {isEliminated ? <span className="sr-only"> ({hidden})</span> : null}
      </span>
      {effectiveState === "correct" ? (
        <span className="ui-option__mark">
          <Check size={18} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
      {effectiveState === "wrong" ? (
        <span className="ui-option__mark">
          <X size={16} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{hidden}</span>
        </span>
      ) : null}
    </button>
  );

  if (!canEliminate || !onToggleEliminate) {
    return button;
  }

  const strikeLabel = isEliminated
    ? `Restore option ${letter}`
    : `Cross out option ${letter}`;

  return (
    <div className="ui-option-row" data-state={effectiveState}>
      {button}
      <button
        type="button"
        className="ui-option__strike"
        aria-pressed={isEliminated}
        aria-label={strikeLabel}
        title={strikeLabel}
        onClick={onToggleEliminate}
        onContextMenu={(event) => {
          event.preventDefault();
          onToggleEliminate();
        }}
      >
        <span className="ui-option__strike-icon" aria-hidden="true">
          <X size={15} strokeWidth={1.9} />
        </span>
      </button>
    </div>
  );
}
