import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exampleFacility,
  evaluateFacility,
  encodeFacility,
  decodeFacility,
  expandPlant,
  findDeferral,
} from '../src/lib/facility.ts';

test('the hall fails on power only during a single outage while every rack and row passes', () => {
  const plan = exampleFacility();
  const normal = evaluateFacility({ ...plan, contingency: false });
  assert.equal(normal.status, 'pass');
  assert.equal(normal.totalKw, 1710);
  assert.equal(normal.shared[0].margin, 840);
  const outage = evaluateFacility(plan);
  assert.equal(outage.status, 'fail');
  assert.ok(outage.rows.every((r) => r.status === 'pass' && r.racks.every((rack) => rack.status === 'pass')));
  assert.deepEqual(
    outage.shared.map((c) => c.rowIndices),
    [[0, 1, 2], [0, 1], [2], [0, 1, 2]],
  );
  assert.deepEqual(
    outage.shared.map((c) => c.margin),
    [-10, 9 / 11, 31 / 22, 32.5],
  );
  const expanded = expandPlant(plan, outage);
  assert.equal(expanded.power.units, 4);
  assert.equal(plan.power.units, 3);
  assert.equal(evaluateFacility(expanded).status, 'pass');
  const deferred = findDeferral(plan, outage);
  assert.equal(deferred.margin, 20);
  assert.equal(deferred.rack, 'R01');
  assert.equal(evaluateFacility(deferred.plan).status, 'pass');
});

test('heterogeneous rows use their own peak capture endpoints and preserve recurring fractions at equality', () => {
  const p = exampleFacility();
  p.rows.length = 2;
  p.water[0].capacity = 1;
  for (const [i, { plan }] of p.rows.entries()) {
    plan.racks.length = 1;
    plan.racks[0].upgradeKw = i ? 8 : 2;
    plan.maxCapturePct = 50;
    plan.minCapturePct = i ? 25 : 0;
    plan.cpKjKgK = i ? 6 : 3;
    plan.riseK = 1;
  }
  const r = evaluateFacility(p);
  assert.equal(r.status, 'limit');
  // 1/3 + 4/6 = 1, although the two component flows are recurring.
  assert.equal(r.shared[1].margin, 0);
  assert.equal(r.shared[1].add, 1);
  assert.equal(r.shared[2].demand, 8);
  assert.equal(r.shared.length, 3);
  p.water[0].capacity = 1 - Number.EPSILON;
  assert.equal(evaluateFacility(p).status, 'fail');
  p.water[0].capacity = 1 + Number.EPSILON;
  assert.equal(evaluateFacility(p).status, 'pass');
});

test('reserve applies after outages, including one-module groups, and expansion is minimal', () => {
  const p = exampleFacility();
  p.power = { capacity: 950, units: 3 };
  p.reservePct = 10;
  p.air[0].units = 1;
  const r = evaluateFacility(p);
  assert.equal(r.shared[0].status, 'limit');
  assert.equal(r.shared.at(-1).capacity, 0);
  assert.equal(r.shared.at(-1).status, 'fail');
  const expanded = expandPlant(p, r);
  assert.equal(evaluateFacility(expanded).status, 'pass');
  for (const group of [expanded.power, ...expanded.water, ...expanded.air]) {
    group.units--;
    assert.notEqual(evaluateFacility(expanded).status, 'pass');
    group.units++;
  }
  p.power.capacity = 0.1;
  assert.equal(expandPlant(p, evaluateFacility(p)), null);
});

test('an isolated local failure persists after plant expansion and has to be repaired on its own row', () => {
  const p = exampleFacility();
  p.rows[1].plan.racks[1].airKw = 20;
  const result = evaluateFacility(p);
  const expanded = expandPlant(p, result);
  const replay = evaluateFacility(expanded);
  assert.ok(replay.shared.every((c) => c.status === 'pass'));
  assert.equal(replay.status, 'fail');
  assert.equal(replay.rows[1].racks[1].status, 'fail');
  const fix = findDeferral(p, result);
  assert.deepEqual([fix.row, fix.rack], [1, 'R02']);
  p.rows[0].plan.airKw = 0;
  assert.equal(findDeferral(p, evaluateFacility(p)), null);
});

test('smallest passing deferral agrees with exhaustive single-rack enumeration', () => {
  const p = exampleFacility();
  for (const [i, row] of p.rows.entries()) {
    for (const [j, rack] of row.plan.racks.entries()) {
      rack.upgradeKw = 65 + i * 8 + j * 3;
    }
  }
  const total = evaluateFacility(p).totalKw;
  for (const deficit of [-1, 0, 4, 5, 7, 10, 13, 14, 20, 26, 27, 28, 100]) {
    p.power.capacity = (total - deficit) / 2;
    const expected = [];
    if (deficit >= 0)
      for (const row of p.rows)
        for (const rack of row.plan.racks) {
          if (!rack.upgraded) continue;
          rack.upgraded = false;
          if (evaluateFacility(p).status === 'pass') expected.push(rack.upgradeKw - rack.baseKw);
          rack.upgraded = true;
        }
    const actual = findDeferral(p, evaluateFacility(p));
    assert.equal(actual?.reduction.toNumber(), expected.length ? Math.min(...expected) : undefined);
  }
});

test('switching a branch changes only the corresponding water assignment', () => {
  const p = exampleFacility();
  p.contingency = false;
  const before = evaluateFacility(p);
  p.rows[2].waterId = 'W1';
  const after = evaluateFacility(p);
  assert.equal(after.shared.length, 3);
  assert.deepEqual(after.shared[1].rowIndices, [0, 1, 2]);
  assert.deepEqual(after.shared[2], before.shared[3]);
  assert.deepEqual(after.shared[0], before.shared[0]);
});

test('the facility file round-trips 256 racks and a baseline with no stored results', () => {
  const p = exampleFacility();
  p.rows = Array.from({ length: 8 }, (_, i) => {
    const row = structuredClone(p.rows[0]);
    row.plan.name = 'Row ' + i;
    row.plan.racks = Array.from({ length: 32 }, (_, j) => ({ ...row.plan.racks[0], id: 'Rack ' + j }));
    return row;
  });
  const serialized = encodeFacility(p, [p]);
  assert.deepEqual(decodeFacility(serialized), { plan: p, comparisons: [p] });
  assert.equal(serialized.includes('status'), false);
  assert.equal(evaluateFacility(p).totalKw, 23040);
});

test('strict file boundary rejects corrupted, unsupported, stale and oversized inputs', () => {
  const p = exampleFacility();
  const text = encodeFacility(p, []);
  for (const edit of [
    (f) => (f.engine = 'old'),
    (f) => (f.schema = 2),
    (f) => (f.row = 'future'),
    (f) => (f.facility = 'future'),
    (f) => (f.plan.power.units = 0),
    (f) => (f.plan.air[0].capacity = 0),
    (f) => (f.plan.reservePct = 100),
    (f) => (f.plan.power.units = 1.5),
    (f) => (f.plan.power.units = 65),
    (f) => (f.plan.rows[0].airId = 'A2'),
    (f) => (f.plan.water[1].id = 'W1'),
    (f) => (f.plan.rows[0].plan.name = 'Row B'),
    (f) => (f.plan.rows[0].plan.racks[1].id = 'R01'),
    (f) => (f.plan.name = '\u202eExample'),
    (f) => (f.plan.status = 'pass'),
    (f) => (f.plan.rows = []),
    (f) => (f.plan.contingency = 1),
    (f) => (f.comparisons = [null]),
    (f) => (f.comparisons = [p, p]),
  ]) {
    const file = JSON.parse(text);
    edit(file);
    assert.throws(() => decodeFacility(JSON.stringify(file)), String(edit));
  }
  assert.throws(() => decodeFacility('«'.repeat(129000)), /256 KB/);
  assert.throws(() => decodeFacility('{'), /valid facility/);
  p.power.capacity = Infinity;
  assert.equal(evaluateFacility(p).status, 'invalid');
  assert.throws(() => encodeFacility(p, []));
});

test('an invalid base load cannot hide a smaller valid deferral', () => {
  const p = exampleFacility();
  p.rows.length = 1;
  p.power.capacity = 115;
  const row = p.rows[0].plan;
  row.racks = [
    [70, 90],
    [5e-324, 60],
    [10, 90],
  ].map(([baseKw, upgradeKw], i) => ({ ...row.racks[i], baseKw, upgradeKw }));
  const solution = findDeferral(p, evaluateFacility(p));
  assert.equal(solution.rack, 'R01');
  assert.equal(solution.reduction.toNumber(), 20);
  row.racks[0].upgraded = false;
  p.power.capacity = 95;
  assert.equal(findDeferral(p, evaluateFacility(p)).rack, 'R03');
});
