import assert from 'node:assert/strict';
import test from 'node:test';
import { Decimal } from 'decimal.js';
import { evaluateRow, exampleRow } from '../src/lib/rowCapacity.ts';
import { withCount } from '../src/lib/rowPlanning.ts';
import { sizeCooling } from '../src/lib/rowSizing.ts';

test('cooling sizing preserves the working selection and sizes both paths at their own peak', () => {
  const plan = withCount(exampleRow(), 5);
  const source = structuredClone(plan);
  const fit = sizeCooling(plan, 10);
  assert.equal(fit.status, 'ready');
  assert.equal(fit.water.minimum, 14.235);
  assert.equal(fit.air.minimum, 175);
  assert.equal(fit.air.increase, 25);
  assert.equal(fit.water.increase, 1.735);
  assert.deepEqual(fit.plan, { ...plan, waterKgS: 14.235, airKw: 175 });
  assert.deepEqual(plan, source);
  assert.equal(evaluateRow(fit.plan).status, 'pass');
  assert.deepEqual(sizeCooling(fit.plan, 10).plan, fit.plan);
});

test('positive reserve at a zero target advances exact boundaries by one step', () => {
  const p = withCount(exampleRow(), 4);
  const air = sizeCooling(p, 0);
  assert.equal(air.plan.airKw, 150.01);
  assert.equal(air.plan.waterKgS, 12.5);
  const water = sizeCooling({ ...p, maxCapturePct: 80, cpKjKgK: 4 }, 0);
  assert.equal(water.water.minimum, 12.001);
  assert.equal(water.plan.waterKgS, 12.5);
  const zeroWater = sizeCooling({ ...p, minCapturePct: 0, maxCapturePct: 0, waterKgS: 0 }, 10);
  assert.equal(zeroWater.water.minimum, 0.001);
  assert.equal(zeroWater.plan.waterKgS, 0.001);
});

test('existing precise and oversized budgets are retained even below a stepped rating', () => {
  const p = { ...exampleRow(), waterKgS: 12.8789, airKw: 180 };
  const fit = sizeCooling(p, 10);
  assert.ok(fit.water.minimum > p.waterKgS);
  assert.equal(fit.water.increase, 0);
  assert.equal(fit.air.increase, 0);
  assert.deepEqual(fit.plan, p);
});

test('sizing never conceals local faults or changes local limits', () => {
  const p = exampleRow();
  p.racks[1].airKw = 0;
  const fit = sizeCooling(p, 15);
  const result = evaluateRow(fit.plan);
  assert.deepEqual(fit.localIssues, ['R02']);
  assert.equal(result.status, 'fail');
  assert.equal(result.water.status, 'pass');
  assert.equal(result.air.status, 'pass');
  assert.equal(fit.plan.racks[1].airKw, 0);
});

test('stepped budgets satisfy the exact target and each smaller step would miss it', () => {
  for (const pct of [0, 1, 5.75, 10, 23, 75, 99.999])
    for (const n of [0, 2, 6, 8]) {
      const plan = { ...withCount(exampleRow(), n), waterKgS: 0, airKw: 0 };
      const fit = sizeCooling(plan, pct);
      assert.equal(fit.status, 'ready');
      const load = new Decimal(480 + 30 * n);
      for (const [budget, step, duty, perUnit] of [
        [fit.water, 0.001, load.mul(85), 41.8],
        [fit.air, 0.01, load.mul(25), 1],
      ]) {
        const available = new Decimal(100).minus(pct).mul(perUnit);
        const clears = (value) =>
          pct === 0 ? value.mul(available).gt(duty) : value.mul(available).gte(duty);
        assert.ok(clears(new Decimal(budget.proposed)));
        assert.ok(!clears(new Decimal(budget.proposed).minus(step)));
      }
    }
});

test('sizing rejects invalid plans and unusable reserve targets', () => {
  for (const target of [NaN, Infinity, -0.01, 100, 101])
    assert.equal(sizeCooling(exampleRow(), target).status, 'invalid');
  assert.equal(sizeCooling({ ...exampleRow(), riseK: 0 }, 5).status, 'invalid');
});
