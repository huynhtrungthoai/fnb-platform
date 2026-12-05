import { cn } from '../lib/cn';

import type { ReactNode } from 'react';

/** Color of a bar or a line: chart tokens in order (`chart-1` … `chart-3`), or muted. */
export type ChartTone = 'primary' | 'secondary' | 'tertiary' | 'muted';

/** One value of the chart. */
export interface ChartPoint {
  key: string;
  /** Under the bar, or before the bar of a horizontal chart. */
  label: string;
  value: number;
  /** Shown above the bar (`showValues`), in the hidden data table and on hover. */
  valueLabel: string;
  tone?: ChartTone;
}

export interface ChartProps {
  /** Accessible name of the chart; also the caption of its data table. */
  label: string;
  type?: 'bar' | 'line';
  /** `horizontal` lists the bars one per row (best sellers, payment methods). */
  orientation?: 'vertical' | 'horizontal';
  points: readonly ChartPoint[];
  /** Header of the label column of the data table read by screen readers. */
  labelHeader: string;
  /** Header of the value column of the data table read by screen readers. */
  valueHeader: string;
  /** Writes `valueLabel` above each bar of a vertical chart. */
  showValues?: boolean;
  size?: 'sm' | 'md';
  /** Shown instead of the chart when there is no point or every value is 0. */
  empty?: ReactNode;
  className?: string;
}

const FILL: Record<ChartTone, string> = {
  primary: 'fill-chart-1',
  secondary: 'fill-chart-2',
  tertiary: 'fill-chart-3',
  muted: 'fill-bg-muted',
};

const STROKE: Record<ChartTone, string> = {
  primary: 'stroke-chart-1',
  secondary: 'stroke-chart-2',
  tertiary: 'stroke-chart-3',
  muted: 'stroke-border-strong',
};

/** Share of the largest value, 0–100; negatives (a day of refunds) draw nothing. */
const shareOf = (value: number, max: number): number =>
  max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;

/**
 * Bar or line chart drawn as SVG with the chart tokens (03 section 2.4), no chart library
 * (D-71). Sizes come from the SVG geometry, so no inline style or arbitrary class is needed. A
 * visually hidden table carries the same figures for screen readers.
 */
export function Chart({
  label,
  type = 'bar',
  orientation = 'vertical',
  points,
  labelHeader,
  valueHeader,
  showValues = false,
  size = 'md',
  empty,
  className,
}: ChartProps) {
  const max = Math.max(0, ...points.map((point) => point.value));
  const table = (
    <table className="sr-only">
      <caption>{label}</caption>
      <thead>
        <tr>
          <th scope="col">{labelHeader}</th>
          <th scope="col">{valueHeader}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.key}>
            <th scope="row">{point.label}</th>
            <td>{point.valueLabel}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  if (points.length === 0 || max === 0) {
    return <div className={className}>{empty ?? table}</div>;
  }
  const height = size === 'sm' ? 'h-32' : 'h-48';

  if (orientation === 'horizontal') {
    return (
      <figure aria-label={label} className={cn('flex flex-col gap-3', className)}>
        <div aria-hidden="true" className="flex flex-col gap-3">
          {points.map((point) => (
            <div key={point.key} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-text truncate">{point.label}</span>
                <span className="text-text-muted shrink-0 tabular-nums">{point.valueLabel}</span>
              </div>
              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                className="bg-bg-muted h-2 w-full rounded-full"
              >
                <rect
                  width={shareOf(point.value, max)}
                  height={4}
                  rx={2}
                  className={FILL[point.tone ?? 'primary']}
                />
              </svg>
            </div>
          ))}
        </div>
        {table}
      </figure>
    );
  }

  if (type === 'line') {
    const step = points.length > 1 ? 100 / (points.length - 1) : 0;
    const coordinates = points
      .map((point, index) => `${String(index * step)},${String(100 - shareOf(point.value, max))}`)
      .join(' ');
    return (
      <figure aria-label={label} className={cn('flex flex-col gap-2', className)}>
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={cn('w-full overflow-visible', height)}
        >
          <polyline
            points={coordinates}
            vectorEffect="non-scaling-stroke"
            className={cn('fill-none stroke-2', STROKE[points[0]?.tone ?? 'primary'])}
          />
        </svg>
        <div aria-hidden="true" className="text-text-muted flex justify-between text-xs">
          <span>{points[0]?.label}</span>
          <span>{points[points.length - 1]?.label}</span>
        </div>
        {table}
      </figure>
    );
  }

  return (
    <figure aria-label={label} className={cn('flex flex-col gap-2', className)}>
      <div aria-hidden="true" className="flex items-end gap-1">
        {points.map((point) => (
          <div key={point.key} className="flex min-w-0 flex-1 flex-col items-center gap-1">
            {showValues ? (
              <span className="text-text-muted truncate text-xs tabular-nums">
                {point.valueLabel}
              </span>
            ) : null}
            <svg viewBox="0 0 10 100" preserveAspectRatio="none" className={cn('w-full', height)}>
              <title>{`${point.label}: ${point.valueLabel}`}</title>
              <rect
                x={1}
                y={100 - shareOf(point.value, max)}
                width={8}
                height={shareOf(point.value, max)}
                className={FILL[point.tone ?? 'primary']}
              />
            </svg>
            <span className="text-text-muted truncate text-xs">{point.label}</span>
          </div>
        ))}
      </div>
      {table}
    </figure>
  );
}
