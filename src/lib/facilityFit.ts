import { Decimal } from 'decimal.js';
import { evaluateFacility, groupBalance, type FacilityPlan } from './facility.ts';
import { evaluateRow } from './rowCapacity.ts';
import { selectedCount } from './rowPlanning.ts';

const D = Decimal.clone({ precision: 7000 });
export const MAX_BRANCHES = 25_000;

type Choice = { row: number; rack: number; delta: Decimal; selected: boolean };
type Limit = { index: number; unit: Decimal };
export type FacilityFit =
  | { status: 'invalid' | 'blocked'; message: string }
  | {
      status: 'found';
      minimumPlan: FacilityPlan;
      steps: { row: number; rack: number }[];
      minimum: number;
      maximum: number;
      upperBound: number;
      examined: number;
    };

export function upgradeCount(plan: FacilityPlan) {
  return plan.rows.reduce((sum, r) => sum + selectedCount(r.plan), 0);
}

function order(a: Choice, b: Choice) {
  return a.delta.cmp(b.delta) || Number(b.selected) - Number(a.selected) || a.row - b.row || a.rack - b.rack;
}

// The first k positive increments in each row minimise row kW for that
// count. Every affected demand is a nondecreasing function of row kW.
function prepare(plan: FacilityPlan, keepSelected: boolean) {
  const current = evaluateFacility(plan);
  if (current.status === 'invalid') throw new Error(current.errors.join(' '));
  const options: Choice[][] = [];
  const rows = plan.rows.map((row, i) => {
    const other = evaluateRow({
      ...row.plan,
      racks: row.plan.racks.map((r) => ({ ...r, upgraded: !r.upgraded })),
    });
    if (other.status === 'invalid')
      throw new Error(`Check alternate loads in ${row.plan.name}. ${other.errors.join(' ')}`);
    const choices: Choice[] = [];
    const racks = row.plan.racks.map((r, j) => {
      const now = current.rows[i].racks[j].status === 'pass';
      const flipped = other.racks[j].status === 'pass';
      const baseOK = r.upgraded ? flipped : now;
      const upgradeOK = r.upgraded ? now : flipped;
      const fixed = keepSelected && r.upgraded;
      const delta = new D(r.upgradeKw).minus(r.baseKw);
      if (!fixed && baseOK && upgradeOK && delta.gt(0))
        choices.push({ row: i, rack: j, delta, selected: r.upgraded });
      return { ...r, upgraded: fixed || (upgradeOK && (!baseOK || delta.lte(0))) };
    });
    options.push(choices.sort(order));
    return { ...row, plan: { ...row.plan, racks } };
  });
  return { minimumPlan: { ...plan, rows }, options, current };
}

function applySteps(plan: FacilityPlan, steps: { row: number; rack: number }[]) {
  const selected = plan.rows.map(() => new Set<number>());
  for (const step of steps) selected[step.row].add(step.rack);
  return {
    ...plan,
    rows: plan.rows.map((row, i) => ({
      ...row,
      plan: {
        ...row.plan,
        racks: row.plan.racks.map((rack, j) => (selected[i].has(j) ? { ...rack, upgraded: true } : rack)),
      },
    })),
  };
}

export function phaseLayout(fit: Extract<FacilityFit, { status: 'found' }>, count: number) {
  if (!Number.isInteger(count) || count < fit.minimum || count > fit.maximum)
    throw new Error('Select a count within the upgrade range.');
  return applySteps(fit.minimumPlan, fit.steps.slice(0, count - fit.minimum));
}

function solve(plan: FacilityPlan, keepSelected: boolean, branchLimit: number): FacilityFit {
  const { minimumPlan, options, current } = prepare(plan, keepSelected);
  const floor = evaluateFacility(minimumPlan);
  if (floor.status === 'invalid') throw new Error(floor.errors.join(' '));
  if (floor.status !== 'pass') {
    const failures = floor.shared.filter((c) => c.status !== 'pass').map((c) => c.id);
    floor.rows.forEach((r, i) => {
      if (r.status === 'pass') return;
      const rack = r.racks.find((item) => item.status !== 'pass');
      failures.push(plan.rows[i].plan.name + (rack ? ' · ' + rack.id : ''));
    });
    return {
      status: 'blocked',
      message: `Even the lowest eligible load reaches or exceeds limits at ${failures.join(', ')}. ${keepSelected ? 'Allow existing upgrades to move or increase capacity.' : 'Check local allocations, reserve and module ratings.'}`,
    };
  }
  const loads = floor.rows.map((r) => r.racks.reduce((sum, rack) => sum.plus(rack.powerKw), new D(0)));
  const limits: Limit[][] = options.map(() => []);
  const budgets = floor.shared.map((c, index) => {
    const group = c.kind === 'power' ? { ...plan.power, id: c.id } : plan[c.kind].find((g) => g.id === c.id)!;
    // The coefficient is the exact numerator at one kW in this row and zero
    // elsewhere. The shared denominator is constant for all candidate loads.
    for (const i of c.rowIndices) {
      const basis = loads.map((_, j) => new D(i === j ? 1 : 0));
      const { numerator } = groupBalance(plan, basis, c.kind, group);
      limits[i].push({ index, unit: numerator });
    }
    return groupBalance(plan, loads, c.kind, group).balance;
  });
  const selected = options
    .flat()
    .filter((c) => c.selected)
    .sort(order);
  const prefix = options.map((choices, i) => {
    const row = plan.rows[i].plan;
    const costs = [limits[i].map(() => new D(0))];
    let extra = new D(0);
    for (const choice of choices) {
      extra = extra.plus(choice.delta);
      const load = loads[i].plus(extra);
      // Compare kW before dividing, including at exact limits.
      if (
        load.mul(row.maxCapturePct).gte(new D(row.waterKgS).mul(row.cpKjKgK).mul(row.riseK).mul(100)) ||
        load.mul(new D(100).minus(row.minCapturePct)).gte(new D(row.airKw).mul(100))
      )
        break;
      costs.push(limits[i].map((l) => extra.mul(l.unit)));
    }
    choices.length = costs.length - 1;
    return costs;
  });

  // Relax two resource families at a time. Solving each remaining group
  // independently gives three valid ceilings on the total upgrade count.
  const capacity = { power: 0, water: 0, air: 0 };
  floor.shared.forEach((c, index) => {
    const costs = c.rowIndices
      .flatMap((i) => {
        const limit = limits[i].find((l) => l.index === index)!;
        return options[i].map((option) => limit.unit.mul(option.delta));
      })
      .sort((a, b) => a.cmp(b));
    let remaining = budgets[index];
    for (const cost of costs) {
      if (cost.gte(remaining)) break;
      remaining = remaining.minus(cost);
      capacity[c.kind]++;
    }
  });
  const ceiling = Math.min(capacity.power, capacity.water, capacity.air);
  const all = options.flat().sort(order);
  const available = [...budgets];
  let best: Choice[] = [];
  for (const item of all) {
    const affected = limits[item.row];
    const costs = affected.map((l) => l.unit.mul(item.delta));
    if (affected.some((l, j) => costs[j].gte(available[l.index]))) continue;
    affected.forEach((l, j) => {
      available[l.index] = available[l.index].minus(costs[j]);
    });
    best.push(item);
  }
  // A passing working design is itself a feasible lower bound. Preserve it
  // on ties to avoid an unnecessary swap when it is already optimal.
  if (current.status === 'pass' && selected.length >= best.length) best = selected;

  const suffix = options.map((_, i) => options.slice(i).reduce((sum, list) => sum + list.length, 0));
  suffix.push(0);
  const chosen: number[] = [];
  let examined = 0;
  let complete = true;
  function visit(row: number, count: number, remaining: Decimal[]) {
    if (count + suffix[row] <= best.length || best.length === ceiling || !complete) return;
    if (row === options.length) {
      best = options.flatMap((items, i) => items.slice(0, chosen[i])).sort(order);
      return;
    }
    const affected = limits[row];
    for (let take = options[row].length; take >= 0; take--) {
      if (count + take + suffix[row + 1] <= best.length || best.length === ceiling || !complete) return;
      if (examined >= branchLimit) {
        complete = false;
        return;
      }
      examined++;
      const costs = prefix[row][take];
      if (affected.some((l, j) => costs[j].gte(remaining[l.index]))) continue;
      const next = [...remaining];
      affected.forEach((l, j) => {
        next[l.index] = remaining[l.index].minus(costs[j]);
      });
      chosen[row] = take;
      visit(row + 1, count + take, next);
    }
  }
  visit(0, 0, budgets);
  const minimum = upgradeCount(minimumPlan);
  const maximum = minimum + best.length;
  const steps = best.map(({ row, rack }) => ({ row, rack }));
  const replay = evaluateFacility(applySteps(minimumPlan, steps));
  if (replay.status !== 'pass')
    throw new Error('The proposed layout could not be verified. Check load and capacity ranges.');
  return {
    status: 'found',
    minimumPlan,
    steps,
    minimum,
    maximum,
    upperBound: complete ? maximum : minimum + ceiling,
    examined,
  };
}

export function optimiseFacility(
  plan: FacilityPlan,
  keepSelected = false,
  branchLimit = MAX_BRANCHES,
): FacilityFit {
  try {
    if (!Number.isSafeInteger(branchLimit) || branchLimit < 0 || branchLimit > MAX_BRANCHES)
      throw new Error('Invalid search limit.');
    return solve(plan, keepSelected, branchLimit);
  } catch (error) {
    return { status: 'invalid', message: error instanceof Error ? error.message : 'Check facility inputs.' };
  }
}
