import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { SubjectMark } from "./SubjectMark";
import { cx } from "./cx";

export type DetailShellWidth = "narrow" | "wide";

export type DetailShellProps = {
  backHref: string;
  backLabel: string;
  title: ReactNode;
  /** Optional subject name rendered with its SubjectMark above the title. */
  subject?: string | null;
  /** Optional metadata kicker line rendered above the title. */
  kicker?: ReactNode;
  /** Optional status tags or badges rendered beside the subject or kicker. */
  tags?: ReactNode;
  /** Optional secondary subtitle or summary sentence below the title. */
  subtitle?: ReactNode;
  /** Optional primary action aligned to the right of the header on desktop. */
  action?: ReactNode;
  /** Desktop container width: 'narrow' (--container-narrow, 760px) or 'wide' (--container-wide, 1040px). */
  width?: DetailShellWidth;
  /** Heading level for the title (defaults to 1; use 2 inside /kit specimens). */
  headingLevel?: 1 | 2;
  className?: string;
  children: ReactNode;
};

/**
 * Shared Round 2 layout shell for student drill-down detail routes
 * (/receipt/[gt], /traps/[concept], /contrast/[cardId]).
 */
export function DetailShell({
  backHref,
  backLabel,
  title,
  subject,
  kicker,
  tags,
  subtitle,
  action,
  width = "narrow",
  headingLevel = 1,
  className,
  children,
}: DetailShellProps) {
  const Heading = headingLevel === 2 ? "h2" : "h1";
  const hasMeta = Boolean(subject || tags || kicker);

  return (
    <div className={cx("detail-shell", `detail-shell--${width}`, className)}>
      <nav aria-label="Back navigation" className="detail-nav">
        <Link href={backHref} className="detail-back">
          <ChevronLeft
            size={18}
            strokeWidth={2}
            aria-hidden="true"
            focusable="false"
          />
          <span>{backLabel}</span>
        </Link>
      </nav>

      <header className="detail-header">
        <div className="detail-header__main">
          {hasMeta ? (
            <div className="detail-header__meta">
              {subject ? (
                <span className="detail-subject">
                  <SubjectMark subject={subject} size={24} />
                  <span className="detail-subject__name">{subject}</span>
                </span>
              ) : null}
              {kicker ? <p className="detail-kicker">{kicker}</p> : null}
              {tags ? <div className="detail-tags">{tags}</div> : null}
            </div>
          ) : null}
          <Heading className="detail-title">{title}</Heading>
          {subtitle ? <p className="detail-subtitle">{subtitle}</p> : null}
        </div>
        {action ? <div className="detail-header__action">{action}</div> : null}
      </header>

      <div className="detail-body">{children}</div>
    </div>
  );
}
