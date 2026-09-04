"use client";

import { useId, useMemo } from "react";

export interface PlotSeries {
  label: string;
  points: { x: number; y: number }[];
  /** Tailwind-independent stroke colour. Defaults to the brand accent. */
  color?: string;
  /** Draw as vertical stems (a spectrum) rather than a connected line. */
  stems?: boolean;
  dashed?: boolean;
}

export interface PlotMarker {
  x: number;
  label: string;
}

interface PlotChartProps {
  series: PlotSeries[];
  xLabel: string;
  yLabel: string;
  /** Log-spaced x axis, as a Bode plot uses. */
  logX?: boolean;
  height?: number;
  markers?: PlotMarker[];
  /** Force the y range instead of fitting it to the data. */
  yDomain?: [number, number];
  caption?: string;
}

const PALETTE = ["#1a6df5", "#e0742a", "#12a594", "#a855f7"];

const WIDTH = 720;
// Room for the axis labels and tick text outside the plotting area.
const PAD = { top: 14, right: 16, bottom: 34, left: 52 } as const;

function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const span = max - min;
  const rawStep = span / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = (normalized >= 5 ? 5 : normalized >= 2 ? 2 : 1) * magnitude;
  const first = Math.ceil(min / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= max + step * 1e-6; value += step) {
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
  }
  return ticks;
}

function decadeTicks(min: number, max: number): number[] {
  const ticks: number[] = [];
  const start = Math.floor(Math.log10(min));
  const stop = Math.ceil(Math.log10(max));
  for (let exponent = start; exponent <= stop; exponent += 1) {
    const value = 10 ** exponent;
    if (value >= min * 0.999 && value <= max * 1.001) ticks.push(value);
  }
  return ticks;
}

function formatTick(value: number): string {
  const abs = Math.abs(value);
  if (abs === 0) return "0";
  if (abs >= 1e9) return `${(value / 1e9).toPrecision(3)}G`;
  if (abs >= 1e6) return `${(value / 1e6).toPrecision(3)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toPrecision(3)}k`;
  if (abs < 0.01) return value.toExponential(1);
  return Number(value.toPrecision(3)).toString();
}

/**
 * A dependency-free, theme-aware SVG plot.
 *
 * Deliberately not a charting library: these plots need one line type, one
 * stem type, and log or linear axes, and a 60 kB dependency to draw them would
 * cost more than the whole page currently weighs.
 */
export default function PlotChart({
  series,
  xLabel,
  yLabel,
  logX = false,
  height = 240,
  markers = [],
  yDomain,
  caption,
}: PlotChartProps) {
  const id = useId();

  const model = useMemo(() => {
    const all = series.flatMap((entry) => entry.points).filter((point) => Number.isFinite(point.y));
    if (all.length === 0) return null;

    const xsRaw = all.map((point) => point.x);
    let xMin = Math.min(...xsRaw);
    let xMax = Math.max(...xsRaw);
    if (logX) {
      xMin = Math.max(xMin, 1e-12);
      xMax = Math.max(xMax, xMin * 10);
    }
    if (xMin === xMax) xMax = xMin + 1;

    const ys = all.map((point) => point.y);
    let yMin = yDomain ? yDomain[0] : Math.min(...ys);
    let yMax = yDomain ? yDomain[1] : Math.max(...ys);
    if (!yDomain) {
      const span = yMax - yMin || Math.abs(yMax) || 1;
      yMin -= span * 0.08;
      yMax += span * 0.08;
    }

    const plotW = WIDTH - PAD.left - PAD.right;
    const plotH = height - PAD.top - PAD.bottom;
    const xScale = (value: number) => {
      const t = logX
        ? (Math.log10(Math.max(value, xMin)) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin))
        : (value - xMin) / (xMax - xMin);
      return PAD.left + t * plotW;
    };
    const yScale = (value: number) => PAD.top + (1 - (value - yMin) / (yMax - yMin)) * plotH;

    return {
      xMin,
      xMax,
      yMin,
      yMax,
      plotW,
      plotH,
      xScale,
      yScale,
      xTicks: logX ? decadeTicks(xMin, xMax) : niceTicks(xMin, xMax, 6),
      yTicks: niceTicks(yMin, yMax, 5),
    };
  }, [series, logX, height, yDomain]);

  if (!model) {
    return (
      <div className="rounded-lg border border-dashed border-surface-300 dark:border-surface-700 p-6 text-center text-sm text-surface-500">
        Nothing to plot yet.
      </div>
    );
  }

  const { xScale, yScale, xTicks, yTicks, yMin } = model;
  const baselineY = yScale(Math.max(yMin, 0));

  return (
    <figure className="mt-4">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        className="w-full h-auto rounded-lg border border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-900"
        role="img"
        aria-labelledby={`${id}-title`}
      >
        <title id={`${id}-title`}>
          {yLabel} against {xLabel}
        </title>

        {yTicks.map((tick) => (
          <g key={`y-${tick}`}>
            <line
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={yScale(tick)}
              y2={yScale(tick)}
              stroke="currentColor"
              className="text-surface-200 dark:text-surface-700"
              strokeWidth={1}
            />
            <text
              x={PAD.left - 8}
              y={yScale(tick) + 4}
              textAnchor="end"
              className="fill-surface-500 dark:fill-surface-400"
              fontSize={11}
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}

        {xTicks.map((tick) => (
          <g key={`x-${tick}`}>
            <line
              x1={xScale(tick)}
              x2={xScale(tick)}
              y1={PAD.top}
              y2={height - PAD.bottom}
              stroke="currentColor"
              className="text-surface-100 dark:text-surface-800"
              strokeWidth={1}
            />
            <text
              x={xScale(tick)}
              y={height - PAD.bottom + 16}
              textAnchor="middle"
              className="fill-surface-500 dark:fill-surface-400"
              fontSize={11}
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}

        {markers.map((marker) => (
          <g key={`m-${marker.x}-${marker.label}`}>
            <line
              x1={xScale(marker.x)}
              x2={xScale(marker.x)}
              y1={PAD.top}
              y2={height - PAD.bottom}
              stroke="#e0742a"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            <text
              x={xScale(marker.x) + 4}
              y={PAD.top + 11}
              className="fill-surface-500 dark:fill-surface-400"
              fontSize={10}
            >
              {marker.label}
            </text>
          </g>
        ))}

        {series.map((entry, index) => {
          const color = entry.color ?? PALETTE[index % PALETTE.length];
          if (entry.stems) {
            return (
              <g key={entry.label}>
                {entry.points.map((point) => (
                  <line
                    key={`${entry.label}-${point.x}`}
                    x1={xScale(point.x)}
                    x2={xScale(point.x)}
                    y1={baselineY}
                    y2={yScale(point.y)}
                    stroke={color}
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                ))}
              </g>
            );
          }
          const path = entry.points
            .filter((point) => Number.isFinite(point.y))
            .map((point, pointIndex) => `${pointIndex === 0 ? "M" : "L"}${xScale(point.x).toFixed(2)},${yScale(point.y).toFixed(2)}`)
            .join(" ");
          return (
            <path
              key={entry.label}
              d={path}
              fill="none"
              stroke={color}
              strokeWidth={2}
              strokeDasharray={entry.dashed ? "5 4" : undefined}
              strokeLinejoin="round"
            />
          );
        })}

        <line
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={height - PAD.bottom}
          y2={height - PAD.bottom}
          stroke="currentColor"
          className="text-surface-300 dark:text-surface-600"
        />
        <line
          x1={PAD.left}
          x2={PAD.left}
          y1={PAD.top}
          y2={height - PAD.bottom}
          stroke="currentColor"
          className="text-surface-300 dark:text-surface-600"
        />
        <text
          x={WIDTH / 2}
          y={height - 4}
          textAnchor="middle"
          className="fill-surface-500 dark:fill-surface-400"
          fontSize={11}
        >
          {xLabel}
        </text>
        <text
          x={14}
          y={height / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${height / 2})`}
          className="fill-surface-500 dark:fill-surface-400"
          fontSize={11}
        >
          {yLabel}
        </text>
      </svg>

      {series.length > 1 && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-surface-600 dark:text-surface-400">
          {series.map((entry, index) => (
            <span key={entry.label} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-4 rounded-sm"
                style={{ background: entry.color ?? PALETTE[index % PALETTE.length] }}
              />
              {entry.label}
            </span>
          ))}
        </div>
      )}

      {caption && (
        <figcaption className="mt-2 text-sm text-surface-500 dark:text-surface-400">{caption}</figcaption>
      )}
    </figure>
  );
}
