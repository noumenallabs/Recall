import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cx } from "./cx";

export type AppBarProps = {
  title: ReactNode;
  /** Renders the title as this element. Pages normally keep the default h1. */
  as?: "h1" | "h2" | "p";
  backHref?: string;
  backLabel?: string;
  right?: ReactNode;
  /** Rendered first inside the <header> landmark, before the bar itself (a skip link, say). */
  lead?: ReactNode;
  className?: string;
};

export function AppBar({
  title,
  as: Title = "h1",
  backHref,
  backLabel = "Back",
  right,
  lead,
  className,
}: AppBarProps) {
  return (
    <header className={cx("ui-appbar", className)}>
      {lead}
      <div className="ui-appbar__inner">
        {backHref ? (
          <Link href={backHref} className="ui-appbar__back">
            <ChevronLeft size={20} aria-hidden="true" focusable="false" />
            <span>{backLabel}</span>
          </Link>
        ) : null}
        <Title className="ui-appbar__title">{title}</Title>
        {right ? <div className="ui-appbar__right">{right}</div> : null}
      </div>
    </header>
  );
}
