import { Decimal } from 'decimal.js';
import { DESIGN_ENGINE_VERSION } from './designEngine.ts';
import {
  evaluateRow,
  exampleRow,
  ROW_MODEL_VERSION,
  type CapacityCheck,
  type CapacityStatus,
  type RowCapacity,
  type RowPlan,
} from './rowCapacity.ts';

export const FACILITY_MODEL_VERSION = '1.0.0';
export const FACILITY_FILE_MAX_BYTES = 256_000;
export const MAX_ROWS = 8;
export const MAX_UNITS = 64;
export type Plant = { units: number; capacity: number };
export type Group = Plant & { id: string };
export type FacilityRow = { waterId: string; airId: string; plan: RowPlan };
export type FacilityPlan = {
  name: string;
  contingency: boolean;
  reservePct: number;
  power: Plant;
  water: Group[];
  air: Group[];
  rows: FacilityRow[];
};
export type FacilityDocument = { plan: FacilityPlan; comparisons: FacilityPlan[] };
export type Resource = 'power' | 'water' | 'air';
export type SharedCheck = CapacityCheck & {
  kind: Resource;
  id: string;
  rowIndices: number[];
  online: number;
  /** Minimum additional identical modules for a strictly positive margin. */
  add: number | null;
};
export type FacilityResult = {
  status: CapacityStatus;
  errors: string[];
  totalKw: number;
  rows: RowCapacity[];
  shared: SharedCheck[];
};

export function exampleFacility(): FacilityPlan {
  return {
    name: 'Compute hall 01',
    contingency: true,
    reservePct: 0,
    power: { units: 3, capacity: 850 },
    water: [
      { id: 'W1', units: 2, capacity: 24 },
      { id: 'W2', units: 2, capacity: 13 },
    ],
    air: [{ id: 'A1', units: 3, capacity: 230 }],
    rows: ['Row A', 'Row B', 'Row C'].map((name, i) => ({
      plan: { ...exampleRow(), name },
      waterId: i === 2 ? 'W2' : 'W1',
      airId: 'A1',
    })),
  };
}

function fields(value: unknown, names: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === names.length &&
    names.every((k) => Object.hasOwn(value, k))
  );
}

function validatePlant(plant: Plant, id: string) {
  if (!Number.isInteger(plant.units) || plant.units < 1 || plant.units > MAX_UNITS)
    throw new Error(`${id} needs 1 to ${MAX_UNITS} whole modules.`);
  if (!Number.isFinite(plant.capacity) || plant.capacity <= 0)
    throw new Error(`Enter a positive capacity per module for ${id}.`);
}

function validate(plan: FacilityPlan, evaluate: typeof evaluateRow) {
  if (
    !fields(plan, ['name', 'contingency', 'reservePct', 'power', 'water', 'air', 'rows']) ||
    typeof plan.contingency !== 'boolean' ||
    !fields(plan.power, ['units', 'capacity'])
  )
    throw new Error('Check facility settings for missing or unexpected fields.');
  if (
    typeof plan.name !== 'string' ||
    !plan.name.trim() ||
    plan.name.length > 80 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(plan.name)
  )
    throw new Error('Enter a facility name of 1 to 80 characters.');
  if (!Number.isFinite(plan.reservePct) || plan.reservePct < 0 || plan.reservePct >= 100)
    throw new Error('Reserve must be at least 0% and less than 100%.');
  validatePlant(plan.power, 'Power');
  for (const kind of ['water', 'air'] as const) {
    const groups = plan[kind];
    if (!Array.isArray(groups) || !groups.length || groups.length > MAX_ROWS)
      throw new Error(`Include 1 to ${MAX_ROWS} ${kind} groups.`);
    const ids = new Set<string>();
    for (const group of groups) {
      if (
        !fields(group, ['id', 'units', 'capacity']) ||
        typeof group.id !== 'string' ||
        !(kind === 'air' ? /^A[1-8]$/ : /^W[1-8]$/).test(group.id) ||
        ids.has(group.id)
      )
        throw new Error(`Check ${kind} group IDs and fields.`);
      validatePlant(group, group.id);
      ids.add(group.id);
    }
  }
  if (!Array.isArray(plan.rows) || !plan.rows.length || plan.rows.length > MAX_ROWS)
    throw new Error(`Include 1 to ${MAX_ROWS} rows.`);
  const names = new Set<string>();
  return plan.rows.map((row, i) => {
    if (
      !fields(row, ['waterId', 'airId', 'plan']) ||
      !plan.water.some((g) => g.id === row.waterId) ||
      !plan.air.some((g) => g.id === row.airId)
    )
      throw new Error(`Assign a water branch and air zone to row ${i + 1}.`);
    const result = evaluate(row.plan);
    if (result.status === 'invalid') throw new Error(`Row ${i + 1} — ${result.errors.join(' ')}`);
    const name = row.plan.name.trim();
    if (names.has(name)) throw new Error('Give each row a unique name.');
    names.add(name);
    return result;
  });
}

// Keep each water demand as heat / (cp × ΔT). Cross-multiplying before
// subtraction makes equality exact even when different rows have recurring
// flow rates. At most eight pairs of finite JS numbers enter a denominator.
const D = Decimal.clone({ precision: 7000 });
function numeric(value: Decimal) {
  const n = value.toNumber();
  if (!Number.isFinite(n) || (!n && !value.isZero()))
    throw new Error('The facility result is outside the supported numerical range.');
  return n;
}
// The optimiser uses the same exact balances and denominator for every
// allocation. Keep this independent of rounded display values.
export function groupBalance(plan: FacilityPlan, loads: Decimal[], kind: Resource, group: Group) {
  let numerator = new D(0),
    denominator = new D(1);
  const rowIndices: number[] = [];
  plan.rows.forEach((row, i) => {
    if ((kind === 'water' && row.waterId !== group.id) || (kind === 'air' && row.airId !== group.id)) return;
    rowIndices.push(i);
    const { cpKjKgK, riseK, minCapturePct, maxCapturePct } = row.plan;
    if (kind === 'water') {
      const divisor = new D(cpKjKgK).mul(riseK);
      const heat = loads[i].mul(maxCapturePct).mul('0.01');
      numerator = numerator.mul(divisor).plus(heat.mul(denominator));
      denominator = denominator.mul(divisor);
    } else {
      numerator = numerator.plus(
        kind === 'air' ? loads[i].mul(new D(100).minus(minCapturePct)).mul('0.01') : loads[i],
      );
    }
  });
  const online = group.units - Number(plan.contingency);
  const unit = new D(group.capacity).mul(new D(100).minus(plan.reservePct)).mul('0.01');
  const available = unit.mul(online);
  const balance = available.mul(denominator).minus(numerator);
  return { balance, available, numerator, denominator, rowIndices, online, unit };
}

function check(plan: FacilityPlan, loads: Decimal[], kind: Resource, group: Group): SharedCheck {
  const { balance, available, numerator, denominator, rowIndices, online, unit } = groupBalance(
    plan,
    loads,
    kind,
    group,
  );
  let add = 0;
  while (group.units + add <= MAX_UNITS && balance.plus(unit.mul(add).mul(denominator)).lte(0)) add++;
  return {
    kind,
    id: group.id,
    rowIndices,
    online,
    demand: numeric(numerator.div(denominator)),
    capacity: numeric(available),
    margin: numeric(balance.div(denominator)),
    status: balance.isZero() ? 'limit' : balance.isNegative() ? 'fail' : 'pass',
    add: group.units + add > MAX_UNITS ? null : add,
  };
}

function rackLoads(rows: RowCapacity[]) {
  return rows.map((row) => row.racks.reduce((sum, r) => sum.plus(r.powerKw), new D(0)));
}

export function evaluateFacility(plan: FacilityPlan): FacilityResult {
  return assessFacility(plan, evaluateRow);
}

// A parameter study changes the plant, never its racks. Hold a private
// snapshot and reuse only the independent row evaluations. Recheck every
// plant assignment, demand, reserve and module limit for each sample.
export function fixedRackStudy(rows: FacilityRow[]) {
  const fixed = structuredClone(rows);
  const results = new Map(fixed.map(({ plan }) => [plan, evaluateRow(plan)]));
  return (plant: Omit<FacilityPlan, 'rows'>) =>
    assessFacility({ ...plant, rows: fixed }, (plan) => structuredClone(results.get(plan)!));
}

function assessFacility(plan: FacilityPlan, evaluate: typeof evaluateRow): FacilityResult {
  try {
    const rows = validate(plan, evaluate);
    const loads = rackLoads(rows);
    const shared = [
      check(plan, loads, 'power', { id: 'Power', ...plan.power }),
      ...plan.water.map((group) => check(plan, loads, 'water', group)),
      ...plan.air.map((group) => check(plan, loads, 'air', group)),
    ].filter((c) => c.rowIndices.length);
    const states = [...rows, ...shared].map((c) => c.status);
    return {
      status: states.includes('fail') ? 'fail' : states.includes('limit') ? 'limit' : 'pass',
      totalKw: shared[0].demand,
      errors: [],
      shared,
      rows,
    };
  } catch (error) {
    return {
      status: 'invalid',
      totalKw: 0,
      rows: [],
      shared: [],
      errors: [error instanceof Error ? error.message : 'Check facility inputs.'],
    };
  }
}

export function expandPlant(plan: FacilityPlan, result: FacilityResult): FacilityPlan | null {
  if (result.shared.some((c) => c.add === null) || !result.shared.some((c) => c.add)) return null;
  const added = (id: string) => result.shared.find((c) => c.id === id)?.add ?? 0;
  const expand = (g: Group) => ({ ...g, units: g.units + added(g.id) });
  return {
    ...plan,
    power: { ...plan.power, units: plan.power.units + added('Power') },
    water: plan.water.map(expand),
    air: plan.air.map(expand),
  };
}

function validateDocument(plan: FacilityPlan, comparisons: FacilityPlan[]) {
  if (!Array.isArray(comparisons) || comparisons.length > 1)
    throw new Error('Include at most one pinned facility.');
  for (const item of [plan, ...comparisons]) {
    const result = evaluateFacility(item);
    if (result.status === 'invalid') throw new Error(result.errors.join(' '));
  }
  return { plan, comparisons };
}
function checkSize(text: string) {
  if (
    typeof text !== 'string' ||
    text.length > FACILITY_FILE_MAX_BYTES ||
    new TextEncoder().encode(text).length > FACILITY_FILE_MAX_BYTES
  )
    throw new Error('Use a facility file up to 256 KB.');
}
const versions = {
  schema: 1,
  facility: FACILITY_MODEL_VERSION,
  row: ROW_MODEL_VERSION,
  engine: DESIGN_ENGINE_VERSION,
};
export function encodeFacility(plan: FacilityPlan, comparisons: FacilityPlan[]): string {
  const text = JSON.stringify({ ...versions, ...validateDocument(plan, comparisons) });
  checkSize(text);
  return text;
}
export function decodeFacility(text: string): FacilityDocument {
  checkSize(text);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid facility JSON file.');
  }
  if (
    !fields(data, [...Object.keys(versions), 'plan', 'comparisons']) ||
    Object.entries(versions).some(([k, v]) => (data as Record<string, unknown>)[k] !== v)
  )
    throw new Error('Unsupported facility file or model version.');
  return validateDocument(data.plan as FacilityPlan, data.comparisons as FacilityPlan[]);
}

// Search globally by smallest reduction, breaking ties in schedule order.
// Reject changes that cannot clear a shared constraint using its exact
// balance. Only replay the full design for surviving candidates, skipping
// invalid base loads without discarding other, smaller feasible changes.
export function findDeferral(plan: FacilityPlan, result: FacilityResult) {
  if (result.status === 'invalid' || result.status === 'pass') return null;
  const loads = rackLoads(result.rows);
  const constraints = result.shared
    .filter((c) => c.status !== 'pass')
    .map((c) => ({
      ...c,
      group: c.kind === 'power' ? { id: c.id, ...plan.power } : plan[c.kind].find((g) => g.id === c.id)!,
    }));
  const candidates = plan.rows
    .flatMap((row, i) => {
      if (
        result.rows.some((r, j) => i !== j && r.status !== 'pass') ||
        constraints.some((c) => !c.rowIndices.includes(i))
      )
        return [];
      const faults = result.rows[i].racks.filter((r) => r.status !== 'pass');
      if (faults.length > 1) return [];
      return row.plan.racks
        .filter((r) => r.upgraded && r.upgradeKw > r.baseKw && (!faults.length || faults[0].id === r.id))
        .map((r) => ({ row: i, rack: r.id, reduction: new D(r.upgradeKw).minus(r.baseKw) }));
    })
    .sort((a, b) => a.reduction.cmp(b.reduction));
  for (const candidate of candidates) {
    const { row, rack, reduction } = candidate;
    const changed = loads.slice();
    changed[row] = loads[row].minus(reduction);
    if (constraints.some((c) => groupBalance(plan, changed, c.kind, c.group).balance.lte(0))) continue;
    const item = plan.rows[row].plan;
    const racks = item.racks.map((r) => (r.id === rack ? { ...r, upgraded: false } : r));
    if (result.rows[row].status !== 'pass' && evaluateRow({ ...item, racks }).status !== 'pass') continue;
    const next = {
      ...plan,
      rows: plan.rows.map((r, i) => (i === row ? { ...r, plan: { ...item, racks } } : r)),
    };
    const replay = evaluateFacility(next);
    if (replay.status === 'pass') return { ...candidate, plan: next, margin: replay.shared[0].margin };
  }
  return null;
}
