import type { MapPoint, Study, Target } from './designLab.ts';
import { escapeCsv } from './workspace.ts';

export const MAX_PINS = 4;
export type Goal = 'min' | 'max' | 'hold';
export type Preferences = { x: Goal; y: Goal; view: 'map' | 'trade'; pins: number[] };

export function initialPreferences({ x, y, model }: Pick<Study, 'x' | 'y' | 'model'>): Preferences {
  // These are editable directions for the demo, never engineering constraints.
  const preferHigh: Record<string, string[]> = {
    beam: ['span'],
    battery: ['wire', 'load2'],
    facility: ['reserve'],
    capacity: ['count'],
    sensor: ['topKohm'],
  };
  const high = preferHigh[model.source.kind];
  const direction = (key: string) =>
    high.includes(key) || (model.source.kind === 'beam' && /^(point|udl)/.test(key)) ? 'max' : 'min';
  return { x: direction(x.key), y: direction(y.key), view: 'map', pins: [] };
}

export function readPreferences(raw: unknown, size: number): Preferences {
  const p = raw as Preferences;
  const allowed = (v: Goal) => v === 'min' || v === 'max' || v === 'hold';
  if (
    !p ||
    typeof p !== 'object' ||
    Array.isArray(p) ||
    Object.keys(p).length !== 4 ||
    !allowed(p.x) ||
    !allowed(p.y) ||
    (p.x === 'hold' && p.y === 'hold') ||
    (p.view !== 'map' && p.view !== 'trade') ||
    !Array.isArray(p.pins) ||
    p.pins.length > MAX_PINS ||
    new Set(p.pins).size !== p.pins.length ||
    p.pins.some((i) => !Number.isInteger(i) || i < 0 || i >= size)
  )
    throw new Error('Invalid trade-off settings or shortlist.');
  return p;
}

export function dominates(a: MapPoint, b: MapPoint, goals: Preferences) {
  const noWorse = (v: number, w: number, goal: Goal) =>
    goal === 'hold' ? v === w : goal === 'max' ? v >= w : v <= w;
  return (a.x !== b.x || a.y !== b.y) && noWorse(a.x, b.x, goals.x) && noWorse(a.y, b.y, goals.y);
}

// The grid has at most 225 samples. Direct comparison avoids weighted scores,
// normalisation and rounding. Holding an input never snaps to a nearby value.
export function tradeoffs(study: Study, cells: MapPoint[], goals: Preferences) {
  const locked = goals.x === 'hold' ? 'x' : goals.y === 'hold' ? 'y' : null;
  const eligible = (c: MapPoint) => !locked || c[locked] === study[locked].value;
  const missing = !!locked && !cells.some(eligible);
  const fits = cells.filter((c) => c.verdict === 'pass' && eligible(c));
  const frontier = fits.filter((c) => !fits.some((p) => dominates(p, c, goals))).sort((a, b) => a.x - b.x);
  return { eligible, missing, fits, frontier };
}

export function shortlistCsv(study: Study, target: Target, cells: MapPoint[], goals: Preferences) {
  const { frontier, eligible } = tradeoffs(study, cells, goals);
  const { x, y, model } = study;
  const header = [
    'Design',
    'Planner',
    'Option',
    x.label + ' (' + (x.unit || 'count') + ')',
    'Horizontal goal',
    y.label + ' (' + (y.unit || 'count') + ')',
    'Vertical goal',
    'Eligible inputs',
    'On frontier',
    'Model verdict',
    'Study verdict',
    'Reserve check',
    'Reserve unit',
    'Required margin',
    'Passing radius (steps)',
    'Check',
    'Unit',
    'Margin',
    'Check verdict',
    'Issue',
  ];
  const rows = goals.pins.flatMap((index, i) => {
    const c = cells[index];
    return (c.checks.length ? c.checks : [null]).map((check) => [
      model.name,
      model.source.kind,
      'ABCD'[i],
      c.x,
      goals.x,
      c.y,
      goals.y,
      eligible(c) ? 'yes' : 'no',
      frontier.includes(c) ? 'yes' : 'no',
      c.status,
      c.verdict,
      target.metric.label,
      target.metric.unit,
      target.minimum,
      c.verdict === 'pass' ? c.buffer : '',
      check?.label ?? '',
      check?.unit ?? '',
      check?.margin ?? '',
      check?.status ?? '',
      c.error ?? '',
    ]);
  });
  return (
    [header, ...rows]
      .map((row) => row.map((v) => (typeof v === 'number' ? String(v) : escapeCsv(v))).join(','))
      .join('\r\n') + '\r\n'
  );
}
