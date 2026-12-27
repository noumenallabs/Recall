"use client";

import {
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "./cx";

export type TabItem<T extends string = string> = {
  id: T;
  label: ReactNode;
  content: ReactNode;
  count?: ReactNode;
  disabled?: boolean;
};

export type TabsProps<T extends string = string> = {
  items: ReadonlyArray<TabItem<T>>;
  label: string;
  value?: T;
  defaultValue?: T;
  onValueChange?: (id: T) => void;
  size?: "default" | "compact";
  className?: string;
  listClassName?: string;
  tabClassName?: string;
  panelClassName?: string;
  keepMounted?: boolean;
};

export function Tabs<T extends string = string>({
  items,
  label,
  value,
  defaultValue,
  onValueChange,
  size = "default",
  className,
  listClassName,
  tabClassName,
  panelClassName,
  keepMounted = false,
}: TabsProps<T>) {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const firstEnabledId =
    items.find((item) => !item.disabled)?.id ?? items[0]?.id;
  const [internalValue, setInternalValue] = useState<T | undefined>(
    defaultValue ?? firstEnabledId,
  );

  if (items.length === 0) return null;

  const isControlled = value !== undefined;
  const activeId = isControlled ? value : (internalValue ?? firstEnabledId);

  const selectTab = (nextId: T) => {
    if (!isControlled) setInternalValue(nextId);
    onValueChange?.(nextId);
  };

  const handleKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    currentIndex: number,
  ) => {
    const enabledIndices = items
      .map((item, index) => (item.disabled ? -1 : index))
      .filter((index) => index >= 0);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(currentIndex);
    let targetIndex: number | null = null;

    if (e.key === "ArrowRight") {
      const nextPos =
        currentPos >= 0 ? (currentPos + 1) % enabledIndices.length : 0;
      targetIndex = enabledIndices[nextPos];
    } else if (e.key === "ArrowLeft") {
      const prevPos =
        currentPos >= 0
          ? (currentPos - 1 + enabledIndices.length) % enabledIndices.length
          : enabledIndices.length - 1;
      targetIndex = enabledIndices[prevPos];
    } else if (e.key === "Home") {
      targetIndex = enabledIndices[0];
    } else if (e.key === "End") {
      targetIndex = enabledIndices[enabledIndices.length - 1];
    } else {
      return;
    }

    e.preventDefault();
    const nextItem = items[targetIndex];
    if (!nextItem) return;
    selectTab(nextItem.id);
    tabRefs.current[targetIndex]?.focus();
  };

  return (
    <div className={className}>
      <div
        className={cx(
          "ui-segmented",
          size === "compact" && "ui-segmented--compact",
          listClassName,
        )}
        role="tablist"
        aria-label={label}
      >
        {items.map((item, index) => {
          const isSelected = item.id === activeId;
          const tabId = `${baseId}-tab-${item.id}`;
          const panelId = `${baseId}-panel-${item.id}`;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              type="button"
              role="tab"
              id={tabId}
              aria-selected={isSelected}
              aria-controls={panelId}
              tabIndex={isSelected ? 0 : -1}
              disabled={item.disabled}
              data-active={isSelected ? "true" : undefined}
              className={cx("ui-segmented__item", tabClassName)}
              onClick={() => selectTab(item.id)}
              onKeyDown={(e) => handleKeyDown(e, index)}
            >
              <span>{item.label}</span>
              {item.count !== undefined ? (
                <span className="ui-segmented__count ui-num">{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {items.map((item) => {
        const isSelected = item.id === activeId;
        const tabId = `${baseId}-tab-${item.id}`;
        const panelId = `${baseId}-panel-${item.id}`;
        return (
          <div
            key={item.id}
            role="tabpanel"
            id={panelId}
            aria-labelledby={tabId}
            tabIndex={0}
            hidden={!isSelected}
            className={panelClassName}
          >
            {isSelected || keepMounted ? item.content : null}
          </div>
        );
      })}
    </div>
  );
}
