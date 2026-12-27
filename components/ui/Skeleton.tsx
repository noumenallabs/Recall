import type { CSSProperties, ReactNode } from "react";
import { cx } from "./cx";

export type SkeletonRadius = "sm" | "md" | "pill" | "circle";

export type SkeletonProps = {
  width?: number | string;
  height?: number | string;
  radius?: SkeletonRadius;
  className?: string;
  style?: CSSProperties;
};

/**
 * Shared loading placeholder block. Always marked aria-hidden so assistive tech
 * reads only the enclosing SkeletonContainer status announcement.
 */
export function Skeleton({
  width,
  height,
  radius = "sm",
  className,
  style,
}: SkeletonProps) {
  const inlineStyle: CSSProperties | undefined =
    width !== undefined || height !== undefined || style
      ? {
          ...(width !== undefined ? { width } : null),
          ...(height !== undefined ? { height } : null),
          ...style,
        }
      : undefined;
  return (
    <span
      aria-hidden="true"
      className={cx(
        "ui-skeleton",
        radius === "md" && "ui-skeleton--md",
        radius === "pill" && "ui-skeleton--pill",
        radius === "circle" && "ui-skeleton--circle",
        className,
      )}
      style={inlineStyle}
    />
  );
}

export type SkeletonContainerProps = {
  label: string;
  className?: string;
  children: ReactNode;
};

/**
 * Accessible loading container announcing route transitions cleanly via role="status".
 */
export function SkeletonContainer({
  label,
  className,
  children,
}: SkeletonContainerProps) {
  return (
    <div
      role="status"
      aria-label={label}
      aria-live="polite"
      className={className}
    >
      <h1 className="sr-only">{label}</h1>
      {children}
    </div>
  );
}
