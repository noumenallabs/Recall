'use client';

import {useId, type ReactNode, type SVGProps} from 'react';
import {cx} from '../../ui/cx';

export type TrendChartFrameProps = {
  heading: string;
  headerAction?: ReactNode;
  summary?: ReactNode;
  emptyState?: ReactNode;
  viewBox: string;
  svgAriaLabel: string;
  svgClassName?: string;
  svgProps?: Omit<
    SVGProps<SVGSVGElement>,
    'viewBox' | 'role' | 'aria-label' | 'aria-describedby' | 'className' | 'children'
  >;
  controls?: ReactNode;
  tableSummaryLabel?: string;
  table?: ReactNode;
  className?: string;
  children?: ReactNode;
};

/**
 * Shared frame for longitudinal trend charts.
 * Keeps the SVG purely decorative (role="img" linked via aria-describedby to the
 * collapsible data table) while hosting native HTML controls outside the SVG.
 */
export function TrendChartFrame({
  heading,
  headerAction,
  summary,
  emptyState,
  viewBox,
  svgAriaLabel,
  svgClassName,
  svgProps,
  controls,
  tableSummaryLabel = 'Show as table',
  table,
  className,
  children,
}: TrendChartFrameProps) {
  const uid = useId().replace(/:/g, '');
  const headingId = `trend-h-${uid}`;
  const tableSummaryId = `trend-table-${uid}`;

  return (
    <section className={cx('ms2-trend', className)} aria-labelledby={headingId}>
      <div className="ms2-trend__head">
        <h2 id={headingId} className="ms2-h2">
          {heading}
        </h2>
        {headerAction}
      </div>

      {summary}

      {emptyState ? (
        <div className="ms2-trend__empty">{emptyState}</div>
      ) : (
        <>
          <div className="ms2-trend__chart">
            <svg
              viewBox={viewBox}
              role="img"
              aria-label={svgAriaLabel}
              aria-describedby={table ? tableSummaryId : undefined}
              className={cx('ms2-trend__svg', svgClassName)}
              {...svgProps}
            >
              {children}
            </svg>
          </div>

          {controls ? <div className="ms2-trend__controls-stack">{controls}</div> : null}

          {table ? (
            <details className="chart-table ms2-trend__table">
              <summary id={tableSummaryId}>{tableSummaryLabel}</summary>
              <div
                className="msheet-table-wrap"
                role="group"
                tabIndex={0}
                aria-label={`${heading} data table, scrollable`}
              >
                {table}
              </div>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
