"use client";

import Link from "next/link";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export type SegmentedTabsSize = "default" | "compact";

export type SegmentedTabButtonItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  count?: ReactNode;
  disabled?: boolean;
  /** Optional element id for the tab button (used with aria-labelledby on tabpanels). */
  tabId?: string;
  /** Optional tabpanel id controlled by this tab (rendered as aria-controls in tablist mode). */
  controls?: string;
};

export type SegmentedTabLinkItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  href: string;
  count?: ReactNode;
};

type BaseProps = {
  label?: string;
  "aria-labelledby"?: string;
  size?: SegmentedTabsSize;
  className?: string;
};

export type SegmentedTabsProps<T extends string = string> = BaseProps &
  (
    | {
        mode: "tablist" | "radiogroup";
        items: ReadonlyArray<SegmentedTabButtonItem<T>>;
        value: T;
        onChange: (value: T) => void;
      }
    | {
        mode: "nav";
        items: ReadonlyArray<SegmentedTabLinkItem<T>>;
        value: T;
      }
  );

export function SegmentedTabs<T extends string = string>(
  props: SegmentedTabsProps<T>,
) {
  const {
    label,
    "aria-labelledby": ariaLabelledBy,
    size = "default",
    className,
    value,
  } = props;
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const trackClass = cx(
    "ui-segmented",
    size === "compact" && "ui-segmented--compact",
    className,
  );

  if (props.mode === "nav") {
    return (
      <nav
        aria-label={label}
        aria-labelledby={ariaLabelledBy}
        className={trackClass}
      >
        {props.items.map((item) => {
          const active = item.id === value;
          return (
            <Link
              key={item.id}
              href={item.href}
              className="ui-segmented__item"
              data-active={active ? "true" : undefined}
              aria-current={active ? "page" : undefined}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="ui-segmented__count ui-num">{item.count}</span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    );
  }

  const isRadio = props.mode === "radiogroup";
  const enabledIndices = props.items
    .map((item, index) => (item.disabled ? -1 : index))
    .filter((index) => index >= 0);
  const activeIndex = props.items.findIndex(
    (item) => item.id === value && !item.disabled,
  );
  const rovingIndex = activeIndex >= 0 ? activeIndex : (enabledIndices[0] ?? 0);

  const handleKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(currentIndex);
    let targetIndex: number | null = null;

    if (event.key === "ArrowRight" || (isRadio && event.key === "ArrowDown")) {
      const nextPos =
        currentPos >= 0 ? (currentPos + 1) % enabledIndices.length : 0;
      targetIndex = enabledIndices[nextPos];
    } else if (
      event.key === "ArrowLeft" ||
      (isRadio && event.key === "ArrowUp")
    ) {
      const prevPos =
        currentPos >= 0
          ? (currentPos - 1 + enabledIndices.length) % enabledIndices.length
          : enabledIndices.length - 1;
      targetIndex = enabledIndices[prevPos];
    } else if (event.key === "Home") {
      targetIndex = enabledIndices[0];
    } else if (event.key === "End") {
      targetIndex = enabledIndices[enabledIndices.length - 1];
    } else {
      return;
    }

    event.preventDefault();
    const nextItem = props.items[targetIndex];
    if (!nextItem) return;
    props.onChange(nextItem.id);
    buttonRefs.current[targetIndex]?.focus();
  };

  return (
    <div
      role={props.mode}
      aria-label={label}
      aria-labelledby={ariaLabelledBy}
      className={trackClass}
    >
      {props.items.map((item, index) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            id={item.tabId}
            type="button"
            role={isRadio ? "radio" : "tab"}
            aria-checked={isRadio ? active : undefined}
            aria-selected={!isRadio ? active : undefined}
            aria-controls={!isRadio ? item.controls : undefined}
            tabIndex={index === rovingIndex ? 0 : -1}
            disabled={item.disabled}
            className="ui-segmented__item"
            data-active={active ? "true" : undefined}
            onClick={() => props.onChange(item.id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span className="ui-segmented__count ui-num">{item.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
