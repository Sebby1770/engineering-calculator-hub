import { Decimal } from 'decimal.js';
import { evaluateRow, type RowPlan } from './rowCapacity.ts';

// Keep percentages and the temperature conversion on opposite sides of a
// product comparison until selecting an integral equipment rating step.
const D = Decimal.clone({ precision: 1600 });
export const WATER_STEP = '0.001';
export const AIR_STEP = '0.01';
export type BudgetSize = {
  current: number;
  demand: number;
  minimum: number;
  increase: number;
  proposed: number;
  headroom: number;
};
type Sizing =
  | { status: 'invalid'; message: string }
  | {
      status: 'ready';
      water: BudgetSize;
      air: BudgetSize;
      plan: RowPlan;
      localIssues: string[];
    };

function size(current: number, numerator: Decimal, denominator: Decimal, step: string, target: number) {
  // At zero required reserve, equality still fails the planner's strict
  // positive-margin rule. A path with zero demand still needs capacity.
  const strict = target === 0 || numerator.isZero();
  function meets(value: Decimal) {
    const budget = value.mul(denominator);
    return strict ? budget.gt(numerator) : budget.gte(numerator);
  }
  const unit = new D(step);
  const whole = numerator.divToInt(denominator.mul(unit)).mul(unit);
  const required = meets(whole) ? whole : whole.plus(unit);
  const minimum = required.toNumber();
  if (!Number.isFinite(minimum) || !required.eq(minimum))
    throw new Error('The required capacity exceeds the supported sizing precision.');
  // Existing capacity can be finer than the purchasing increment.
  const proposed = meets(new D(current)) ? current : minimum;
  return { current, minimum, proposed, increase: new D(proposed).minus(current).toNumber() };
}

export function sizeCooling(plan: RowPlan, targetPct: number): Sizing {
  if (!Number.isFinite(targetPct) || targetPct < 0 || targetPct >= 100) {
    return { status: 'invalid', message: 'Enter headroom from 0% up to, but below, 100%.' };
  }
  const result = evaluateRow(plan);
  if (result.status === 'invalid') return { status: 'invalid', message: result.errors.join(' ') };
  try {
    const total = result.racks.reduce((sum, r) => sum.plus(r.powerKw), new D(0));
    const usable = new D(100).minus(targetPct);
    const water = size(
      plan.waterKgS,
      total.mul(plan.maxCapturePct),
      usable.mul(plan.cpKjKgK).mul(plan.riseK),
      WATER_STEP,
      targetPct,
    );
    const air = size(
      plan.airKw,
      total.mul(new D(100).minus(plan.minCapturePct)),
      usable,
      AIR_STEP,
      targetPct,
    );
    const next = { ...plan, waterKgS: water.proposed, airKw: air.proposed };
    const replay = evaluateRow(next);
    if (replay.water.status !== 'pass' || replay.air.status !== 'pass')
      throw new Error(
        'Shared cooling could not be verified at these ratings. Check load and capacity ranges.',
      );
    return {
      status: 'ready',
      plan: next,
      water: { ...water, demand: replay.water.demand, headroom: replay.water.margin },
      air: { ...air, demand: replay.air.demand, headroom: replay.air.margin },
      localIssues: replay.racks.filter((r) => r.status !== 'pass').map((r) => r.id),
    };
  } catch (error) {
    return {
      status: 'invalid',
      message: error instanceof Error ? error.message : 'Check load and capacity ranges.',
    };
  }
}
