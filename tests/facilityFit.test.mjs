import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateFacility, exampleFacility } from '../src/lib/facility.ts';
import { optimiseFacility, phaseLayout, upgradeCount, MAX_BRANCHES } from '../src/lib/facilityFit.ts';

function crossing() {
  const plan = exampleFacility();
  plan.contingency = false;
  plan.power = { capacity: 37, units: 1 };
  plan.water = [
    { id: 'W1', units: 1, capacity: 12 },
    { id: 'W2', units: 1, capacity: 20 },
  ];
  plan.air = [
    { id: 'A1', units: 1, capacity: 12 },
    { id: 'A2', units: 1, capacity: 20 },
  ];
  plan.rows[1].airId = 'A2';
  plan.rows.forEach(({ plan: row }, i) => {
    row.minCapturePct = 50;
    row.maxCapturePct = 50;
    row.cpKjKgK = 1;
    row.riseK = 1;
    row.racks = [
      { id: 'R1', baseKw: 10, upgradeKw: i === 0 ? 12 : 13, airKw: 20, flowKgS: 20, upgraded: false },
    ];
  });
  return plan;
}

function exhaustive(plan, retain) {
  let best = -1;
  const racks = plan.rows.flatMap((r) => r.plan.racks);
  for (let bits = 0; bits < 1 << racks.length; bits++) {
    if (retain && racks.some((rack, i) => rack.upgraded && !(bits & (1 << i)))) continue;
    const p = structuredClone(plan);
    p.rows.flatMap((row) => row.plan.racks).forEach((rack, i) => (rack.upgraded = !!(bits & (1 << i))));
    if (upgradeCount(p) > best && evaluateFacility(p).status === 'pass') best = upgradeCount(p);
  }
  return best;
}

function checkPhases(plan, fit, retain) {
  assert.equal(fit.status, 'found');
  for (let count = fit.minimum; count <= fit.maximum; count++) {
    const p = phaseLayout(fit, count);
    assert.equal(upgradeCount(p), count);
    assert.equal(evaluateFacility(p).status, 'pass');
    if (retain)
      plan.rows.forEach((row, i) =>
        row.plan.racks.forEach((rack, j) => {
          if (rack.upgraded) assert.ok(p.rows[i].plan.racks[j].upgraded);
        }),
      );
  }
}

test('the example fits eight upgrades during an outage and nine under normal power', () => {
  const plan = exampleFacility();
  const copy = structuredClone(plan);
  const outage = optimiseFacility(plan);
  checkPhases(plan, outage, false);
  assert.equal(outage.maximum, 8);
  assert.equal(outage.upperBound, 8);
  assert.equal(evaluateFacility(phaseLayout(outage, 8)).shared[0].margin, 20);
  assert.equal(optimiseFacility(plan, true).status, 'blocked');
  assert.throws(() => phaseLayout(outage, 8.5));
  assert.throws(() => phaseLayout(outage, -1));
  assert.deepEqual(plan, copy);
  plan.contingency = false;
  const normal = optimiseFacility(plan, true);
  checkPhases(plan, normal, true);
  assert.deepEqual([normal.minimum, normal.maximum], [9, 9]);
  assert.deepEqual(plan, phaseLayout(normal, 9));
});

test('the least expensive rack can consume two intersecting cooling budgets', () => {
  const p = crossing();
  const early = optimiseFacility(p, false, 0);
  assert.equal(early.maximum, 1);
  assert.equal(early.upperBound, 2);
  checkPhases(p, early, false);
  const fit = optimiseFacility(p);
  assert.equal(fit.maximum, 2);
  assert.equal(fit.upperBound, 2);
  assert.ok(fit.examined > 0);
  assert.deepEqual(
    phaseLayout(fit, 2).rows.map((row) => row.plan.racks[0].upgraded),
    [false, true, true],
  );
  p.rows[0].plan.racks[0].upgraded = true;
  assert.equal(optimiseFacility(p, true).maximum, 1);
  assert.equal(optimiseFacility(p).maximum, 2);
  p.power.capacity = 36;
  assert.equal(optimiseFacility(p).maximum, 1, 'exact power capacity must not pass');
});

test('local faults, load-reducing upgrades, identical loads, invalid inputs and no-capacity cases', () => {
  const p = crossing();
  const [a, b, c] = p.rows.map((r) => r.plan.racks[0]);
  a.upgradeKw = 8;
  a.airKw = 5;
  b.upgradeKw = 10;
  c.flowKgS = 6;
  const fit = optimiseFacility(p);
  assert.equal(fit.minimum, 2);
  assert.equal(fit.maximum, 2);
  checkPhases(p, fit, false);
  p.rows[0].plan.waterKgS = 4;
  assert.equal(optimiseFacility(p).status, 'blocked');
  p.rows[0].plan.waterKgS = 5;
  b.airKw = 0;
  assert.match(optimiseFacility(p).message, /Row B · R1/);
  b.airKw = 20;
  p.contingency = true;
  assert.equal(optimiseFacility(p).status, 'blocked');
  p.reservePct = 100;
  assert.equal(optimiseFacility(p).status, 'invalid');
  assert.equal(optimiseFacility(p, false, MAX_BRANCHES + 1).status, 'invalid');
});

test('exact shared flow comparisons keep recurring fractions at limit', () => {
  const p = crossing();
  p.rows.length = 2;
  p.rows[0].plan.racks[0].upgradeKw = 12;
  p.rows[1].plan.racks[0].upgradeKw = 18;
  p.rows[0].plan.cpKjKgK = 9;
  p.rows[1].plan.cpKjKgK = 27;
  p.water[0].capacity = 1;
  assert.equal(optimiseFacility(p).maximum, 1); // 6/9 + 9/27 reaches the exact limit.
  p.water[0].capacity += Number.EPSILON;
  assert.equal(optimiseFacility(p).maximum, 2);
});

test('the solver and its bounds agree with exhaustive assignments across heterogeneous rows', () => {
  let state = 157;
  function next(max) {
    state = (state * 1664525 + 1013904223) >>> 0;
    return Math.floor((state * max) / 2 ** 32);
  }
  for (let n = 0; n < 22; n++) {
    const p = crossing();
    p.power.capacity = 56 + next(26);
    p.water[0].capacity = 12 + next(10);
    p.air[0].capacity = 19 + next(12);
    p.reservePct = next(12);
    for (const { plan: row } of p.rows) {
      row.minCapturePct = 35 + next(20);
      row.maxCapturePct = 55 + next(21);
      row.waterKgS = 9 + next(10);
      row.cpKjKgK = 1 + next(3) * 0.5;
      row.racks = Array.from({ length: 2 }, (_, k) => ({
        id: 'R' + k,
        baseKw: 7 + next(5),
        upgradeKw: 6 + next(13),
        flowKgS: 8 + next(10),
        airKw: 7 + next(9),
        upgraded: !!next(2),
      }));
    }
    for (const keep of [false, true]) {
      const optimum = exhaustive(p, keep);
      const fit = optimiseFacility(p, keep);
      if (optimum < 0) {
        assert.equal(fit.status, 'blocked');
        continue;
      }
      checkPhases(p, fit, keep);
      assert.equal(fit.maximum, optimum);
      assert.equal(fit.upperBound, optimum);
      const capped = optimiseFacility(p, keep, 1);
      assert.ok(capped.maximum <= optimum && capped.upperBound >= optimum);
    }
  }
});

test('256 racks fit without enumerating subsets and preserving a selected rack survives equal-cost ties', () => {
  const p = exampleFacility();
  p.rows = Array.from({ length: 8 }, (_, i) => {
    const r = structuredClone(p.rows[0]);
    r.plan.name = 'Row ' + i;
    r.plan.waterKgS = 100;
    r.plan.airKw = 1000;
    r.plan.racks = Array.from({ length: 32 }, (_, j) => ({
      ...r.plan.racks[0],
      id: 'R' + j,
      upgraded: i === 7 && j === 31,
    }));
    return r;
  });
  p.power.capacity = 9600;
  p.water[0].capacity = 1000;
  p.air[0].capacity = 10000;
  const fit = optimiseFacility(p);
  assert.equal(fit.maximum, 127);
  assert.equal(fit.upperBound, 127);
  assert.equal(fit.examined, 0);
  const candidate = phaseLayout(fit, fit.maximum);
  assert.equal(evaluateFacility(candidate).status, 'pass');
  assert.equal(candidate.rows[7].plan.racks[31].upgraded, true);
});
