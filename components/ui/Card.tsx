import type { HTMLAttributes, ReactNode } from "react";
import { cx } from "./cx";

export type CardProps = HTMLAttributes<HTMLElement> & {
  as?: "section" | "article" | "div";
  padding?: "none" | "sm" | "md" | "lg";
  children?: ReactNode;
};

export function Card({
  as: Tag = "div",
  padding = "md",
  className,
  children,
  ...rest
}: CardProps) {
  return (
    <Tag
      className={cx(
        "ui-card",
        padding !== "md" && `ui-card--pad-${padding}`,
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}
