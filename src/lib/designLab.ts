import { readPreferences, type Preferences } from './labTradeoffs.ts';
import { Decimal } from 'decimal.js';
import { escapeCsv } from './workspace.ts';
import { prepareModel, type Axis, type Range, type Model } from './labModels.ts';
import type { Scenario } from './planChecks.ts';

export type Point = Pick<Scenario, 'checks' | 'status' | 'error' | 'description'> & { x: number; y: number };
export type Metric = { label: string; unit: string };
export type Scan = {
  model: Model;
  horizontal: Range;
  vertical: Range;
  x: Axis;
  y: Axis;
  xs: number[];
  ys: number[];
};
export type Study = Scan & { points: Point[]; metrics: Metric[] };
export type Target = { metric: Metric; minimum: number };
export type MapPoint = Point & { verdict: Point['status']; margin?: number; index: number; buffer: number };
export const MAX_SIDE = 15;
export const FILE_LIMIT = 600_000;

function axisValues(axis: Axis, range: Range) {
  const { start, step, count } = range;
  if (!Number.isInteger(count) || count < 2 || count > MAX_SIDE)
    throw new Error('Use 2 to ' + MAX_SIDE + ' samples per axis.');
  if (!Number.isFinite(start) || !Number.isFinite(step) || step <= 0)
    throw new Error('Enter a starting value and a positive step for ' + axis.label + '.');
  if (axis.whole && (!Number.isInteger(start) || !Number.isInteger(step)))
    throw new Error('Use whole numbers for ' + axis.label + '.');
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const n = new Decimal(step).mul(i).plus(start).toNumber();
    if (!Number.isFinite(n) || n < axis.min || n > axis.max)
      throw new Error(
        axis.label + ' must stay between ' + axis.min + ' and ' + axis.max + ' ' + axis.unit + '.',
      );
    if (i && n <= result[i - 1]) throw new Error('Increase the step to give each sample a distinct value.');
    result.push(n);
  }
  return result;
}

export function prepareScan(
  model: Model,
  horizontal = model.axes[0].initial,
  vertical = model.axes[1].initial,
): Scan {
  const x = model.axes.find((a) => a.key === horizontal?.key);
  const y = model.axes.find((a) => a.key === vertical?.key);
  if (!x || !y || x === y) throw new Error('Choose two different inputs from this planner.');
  return { model, horizontal, vertical, x, y, xs: axisValues(x, horizontal), ys: axisValues(y, vertical) };
}

// Yield between groups of points so a large imported layout can be cancelled.
export async function sampleGrid(
  scan: Scan,
  signal?: AbortSignal,
  progress?: (done: number) => void,
): Promise<Study> {
  const { model, x, y, xs, ys } = scan;
  const points: Point[] = [];
  const known = new Map<string, Metric>();
  let last = performance.now();
  for (const b of ys)
    for (const a of xs) {
      signal?.throwIfAborted();
      const { description, checks, error, status } = model.run(x.key, a, y.key, b);
      points.push({ x: a, y: b, description, checks, error, status });
      for (const { label, unit } of checks) {
        if (label === 'Power transfer') continue; // reported only at equality
        if (!known.has(label)) known.set(label, { label, unit });
      }
      if (performance.now() - last > 14) {
        progress?.(points.length);
        await new Promise((resolve) => setTimeout(resolve, 0));
        last = performance.now();
      }
    }
  signal?.throwIfAborted();
  return { ...scan, points, metrics: [...known.values()] };
}

export function marginOf(point: Pick<Point, 'checks'>, metric: Metric) {
  return point.checks.find((c) => c.label === metric.label && c.unit === metric.unit)?.margin;
}
// Avoid accepting a positive reserve on the basis of last-bit rounding.
export function atReserve(margin: number, minimum: number) {
  return Math.abs(margin - minimum) <= 64 * Number.EPSILON * Math.max(Math.abs(margin), minimum);
}

export function mapGrid(study: Study, target: Target) {
  const { minimum, metric } = target;
  if (!(Number.isFinite(minimum) && minimum >= 0)) throw new Error('Use a nonnegative reserve.');
  const width = study.xs.length;
  const height = study.ys.length;
  const cells: MapPoint[] = study.points.map((point, index) => {
    const margin = marginOf(point, metric);
    let verdict = point.status;
    if (minimum > 0 && verdict !== 'invalid') {
      if (margin === undefined) verdict = 'invalid';
      else if (atReserve(margin, minimum)) {
        if (verdict === 'pass') verdict = 'limit';
      } else if (margin < minimum) verdict = 'fail';
    }
    return { ...point, verdict, margin, index, buffer: 0 };
  });
  // Maximum centred square of passing samples, including the centre.
  for (const cell of cells) {
    if (cell.verdict !== 'pass') continue;
    const i = cell.index % width,
      j = Math.floor(cell.index / width);
    const edge = Math.min(i, j, width - 1 - i, height - 1 - j);
    outer: for (let r = 1; r <= edge; r++) {
      for (let offset = -r; offset <= r; offset++) {
        for (const d of [offset - r * width, offset + r * width, offset * width - r, offset * width + r]) {
          if (cells[cell.index + d].verdict !== 'pass') break outer;
        }
      }
      cell.buffer = r;
    }
  }
  return cells;
}

// Distance is in grid steps, with x and y weighted equally. Prefer changing
// only the horizontal input if two options are equally close.
export function nearest(
  scan: Scan,
  cells: MapPoint[],
  anchor = { x: scan.x.value, y: scan.y.value },
  widest = false,
) {
  // Compare squared distances after multiplying by both step sizes.
  // Decimal subtraction preserves ties such as (0.4 − 0.3) / 0.1 = 1.
  const ranked = cells.map((cell) => {
    const dx = new Decimal(cell.x).minus(anchor.x).mul(scan.vertical.step);
    const dy = new Decimal(cell.y).minus(anchor.y).mul(scan.horizontal.step);
    return { cell, distance: dx.mul(dx).plus(dy.mul(dy)), vertical: dy.abs() };
  });
  return ranked.sort(
    (a, b) =>
      (widest ? b.cell.buffer - a.cell.buffer : 0) ||
      a.distance.cmp(b.distance) ||
      a.vertical.cmp(b.vertical) ||
      a.cell.index - b.cell.index,
  )[0]?.cell;
}

export function studyCsv(study: Study, target: Target, cells: MapPoint[]) {
  const { model, x, y } = study;
  const { metric, minimum } = target;
  const header = [
    'Design',
    'Planner',
    x.label + ' (' + (x.unit || 'count') + ')',
    y.label + ' (' + (y.unit || 'count') + ')',
    'Model verdict',
    'Study verdict',
    'Selected check',
    'Unit',
    'Required margin',
    'Actual margin',
    'Passing radius (steps)',
    'Non-passing model checks',
    'Issue',
  ];
  const rows = cells.map((p) => [
    model.name,
    model.source.kind,
    p.x,
    p.y,
    p.status,
    p.verdict,
    metric.label,
    metric.unit,
    minimum,
    p.margin ?? '',
    p.verdict === 'pass' ? p.buffer : '',
    p.checks
      .filter((c) => c.status !== 'pass')
      .map((c) => c.label + ' ' + c.margin + ' ' + c.unit)
      .join(' | '),
    p.error ?? '',
  ]);
  return (
    [header, ...rows]
      .map((r) => r.map((v) => (typeof v === 'number' ? String(v) : escapeCsv(v))).join(','))
      .join('\r\n') + '\r\n'
  );
}

export type Request = { scan: Scan; selected?: number; target?: Target; preferences?: Preferences };
export function encodeStudy(study: Study, target: Target, selected: number, preferences?: Preferences) {
  const text = JSON.stringify(
    {
      schema: 'design-lab',
      version: preferences ? 2 : 1,
      ...(preferences && { preferences: readPreferences(preferences, study.points.length) }),
      source: study.model.source,
      horizontal: study.horizontal,
      vertical: study.vertical,
      target,
      selected,
    },
    null,
    2,
  );
  if (new TextEncoder().encode(text).length > FILE_LIMIT)
    throw new Error('This study exceeds the file limit.');
  return text;
}
function exact(obj: unknown, fields: string[]) {
  return (
    !!obj &&
    typeof obj === 'object' &&
    !Array.isArray(obj) &&
    Object.keys(obj).length === fields.length &&
    fields.every((k) => Object.hasOwn(obj, k))
  );
}
export function decodeStudy(text: string): Request {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > FILE_LIMIT)
    throw new Error('Choose a file up to 600 KB.');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a planner or Design Lab JSON file.');
  }
  if (!data || typeof data !== 'object') throw new Error('Choose a planner or Design Lab JSON file.');
  if (data.schema !== 'design-lab') {
    const kind =
      data.schema === 'beam-plan'
        ? 'beam'
        : data.schema === 'sensor-chain'
          ? 'sensor'
          : data.schema === 'battery-mission'
            ? 'battery'
            : data.facility
              ? 'facility'
              : 'capacity';
    return { scan: prepareScan(prepareModel({ kind, text, caseIndex: 0 })) };
  }
  const { source, horizontal, vertical, target, selected } = data;
  const rangeKeys = ['key', 'start', 'step', 'count'];
  if (
    !exact(data, [
      'schema',
      'version',
      'source',
      'horizontal',
      'vertical',
      'target',
      'selected',
      ...(data.version === 2 ? ['preferences'] : []),
    ]) ||
    (data.version !== 1 && data.version !== 2) ||
    !exact(source, ['kind', 'text', 'caseIndex']) ||
    typeof source.text !== 'string' ||
    !exact(horizontal, rangeKeys) ||
    !exact(vertical, rangeKeys) ||
    !exact(target, ['metric', 'minimum']) ||
    !exact(target.metric, ['label', 'unit']) ||
    typeof target.metric.label !== 'string' ||
    typeof target.metric.unit !== 'string' ||
    !Number.isFinite(target.minimum) ||
    target.minimum < 0
  )
    throw new Error('Unsupported or incomplete study file. Keep your original file.');
  const scan = prepareScan(prepareModel(source), horizontal, vertical);
  if (!Number.isInteger(selected) || selected < 0 || selected >= scan.xs.length * scan.ys.length)
    throw new Error('Selected sample is outside the map.');
  if (data.version === 2)
    return {
      scan,
      target,
      selected,
      preferences: readPreferences(data.preferences, scan.xs.length * scan.ys.length),
    };
  return { scan, target, selected };
}

export function selectTarget(study: Study, requested?: Target): Target {
  const empty = { label: 'No valid checks', unit: '' };
  const choices = study.metrics.length ? study.metrics : [empty];
  if (requested) {
    const match = choices.find((m) => m.label === requested.metric.label && m.unit === requested.metric.unit);
    if (!match || (!study.metrics.length && requested.minimum > 0))
      throw new Error('This margin is unavailable in the new range. Choose a different check.');
    return { metric: match, minimum: requested.minimum };
  }
  return { metric: choices.find((m) => m.label === study.model.focus) ?? choices[0], minimum: 0 };
}
