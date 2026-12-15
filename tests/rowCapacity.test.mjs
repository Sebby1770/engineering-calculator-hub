import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeRow, encodeRow, evaluateRow, exampleRow, ROW_FILE_MAX_BYTES,
} from '../src/lib/rowCapacity.ts';

function scenario(upgrades) {
  const plan = exampleRow();
  plan.racks.forEach((rack, index) => { rack.upgraded = index < upgrades; });
  return plan;
}

test('all nine row scenarios match the independent shared cooling examples', () => {
  // Peak water flow simplifies to 17P/836 kg/s. Reference values computed
  // separately with integer fractions, including the signed reserve.
  const cases = [
    [480, 9.760765550239235, 2.7392344497607657, 120, 30, 'pass'],
    [510, 10.370813397129186, 2.1291866028708135, 127.5, 22.5, 'pass'],
    [540, 10.980861244019138, 1.5191387559808613, 135, 15, 'pass'],
    [570, 11.590909090909092, 0.9090909090909091, 142.5, 7.5, 'pass'],
    [600, 12.200956937799043, 0.29904306220095694, 150, 0, 'limit'],
    [630, 12.811004784688995, -0.31100478468899523, 157.5, -7.5, 'fail'],
    [660, 13.421052631578947, -0.9210526315789473, 165, -15, 'fail'],
    [690, 14.0311004784689, -1.5311004784688995, 172.5, -22.5, 'fail'],
    [720, 14.641148325358852, -2.1411483253588517, 180, -30, 'fail'],
  ];
  assert.deepEqual(exampleRow(), scenario(3));
  cases.forEach((expected, count) => {
    const { status, totalKw, water, air, racks, errors } = evaluateRow(scenario(count));
    assert.deepEqual(errors, []);
    assert.deepEqual([totalKw, water.demand, water.margin, air.demand, air.margin, status], expected);
    assert.equal(racks.length, 8);
    assert.ok(racks.every((rack) => rack.status === 'pass'));
  });
});

test('changing the shared allocation uncovers a second governing constraint', () => {
  const atLimit = evaluateRow(scenario(4));
  assert.equal(atLimit.water.status, 'pass');
  assert.equal(atLimit.air.status, 'limit');
  const raised = evaluateRow({ ...scenario(4), airKw: 155 });
  assert.equal(raised.status, 'pass');
  assert.equal(raised.air.margin, 5);
  const waterOnly = evaluateRow({ ...scenario(5), airKw: 160 });
  assert.equal(waterOnly.status, 'fail');
  assert.equal(waterOnly.water.status, 'fail');
  assert.equal(waterOnly.air.status, 'pass');
});

test('a single rack can exhaust its allocation even with spare shared capacity', () => {
  const plan = exampleRow();
  plan.racks[0].airKw = 22.5;
  assert.equal(evaluateRow(plan).status, 'limit');
  plan.racks[1].flowKgS = 1.8;
  const result = evaluateRow(plan);
  assert.equal(result.status, 'fail');
  assert.equal(result.water.status, 'pass');
  assert.equal(result.air.status, 'pass');
  assert.equal(result.racks[1].water.status, 'fail');
  assert.equal(result.racks[0].air.status, 'limit');
  assert.equal(result.racks[0].id, 'R01');
});

test('each endpoint governs only its own path and fixed capture uses the actual coolant properties', () => {
  const plan = { ...exampleRow(), riseK: 5, cpKjKgK: 4, minCapturePct: 60, maxCapturePct: 90 };
  const result = evaluateRow(plan);
  assert.equal(result.water.demand, 25.65);
  assert.equal(result.air.demand, 228);
  assert.equal(result.racks[0].air.demand, 36);
  assert.equal(result.racks[0].water.demand, 4.05);
  const fixed = evaluateRow({ ...plan, minCapturePct: 90 });
  assert.deepEqual(fixed.water, result.water);
  assert.equal(fixed.air.demand, 57);
  assert.deepEqual(evaluateRow({ ...plan, maxCapturePct: 60 }).air, result.air);
});

test('zero capacity is distinct from missing data on active and inactive paths', () => {
  for (const pct of [0, 100]) {
    const result = evaluateRow({
      ...exampleRow(), waterKgS: 0, airKw: 0, minCapturePct: pct, maxCapturePct: pct,
    });
    const [inactive, active] = pct ? [result.air, result.water] : [result.water, result.air];
    assert.equal(inactive.demand, 0);
    assert.equal(inactive.status, 'limit');
    assert.equal(active.status, 'fail');
    assert.equal(result.status, 'fail');
  }
});

test('aggregate margins retain precision across recurring and sub-display demands', () => {
  const plan = {
    ...exampleRow(), waterKgS: 1, minCapturePct: 100, maxCapturePct: 100, riseK: 1, cpKjKgK: 3,
    racks: exampleRow().racks.slice(0, 3).map((rack) => ({ ...rack, upgradeKw: 1 })),
  };
  // Three one-third kg/s values make exactly one kg/s.
  assert.equal(evaluateRow(plan).status, 'limit');
  plan.racks[0].upgradeKw = 1.0000000000000002;
  const over = evaluateRow(plan);
  assert.equal(over.water.demand, 1); // Display precision alone cannot decide this.
  assert.ok(over.water.margin < 0);
  assert.equal(over.status, 'fail');
  plan.racks[0].upgradeKw = 0.9999999999999999;
  assert.equal(evaluateRow(plan).status, 'pass');
  const airPlan = {
    ...exampleRow(), minCapturePct: 0, maxCapturePct: 0, airKw: 0.3,
    racks: plan.racks.slice(0, 2).map((rack, i) => ({ ...rack, upgradeKw: i ? 0.1 : 0.2 })),
  };
  assert.equal(evaluateRow(airPlan).status, 'limit');
  airPlan.racks.push({ ...airPlan.racks[0], id: 'R03', upgradeKw: 1e-100 });
  assert.equal(evaluateRow(airPlan).air.margin, -1e-100);
  airPlan.racks.reverse();
  assert.equal(evaluateRow(airPlan).air.status, 'fail');
});

test('a reordered row of mixed loads preserves verdicts and local identities without mutation', () => {
  const plan = exampleRow();
  plan.racks[2].upgradeKw = 101.75;
  plan.racks[4].baseKw = 19.65;
  const before = structuredClone(plan);
  const forward = evaluateRow(plan);
  const reverse = evaluateRow({ ...plan, racks: [...plan.racks].reverse() });
  assert.deepEqual(plan, before);
  assert.deepEqual(forward, { ...reverse, racks: reverse.racks.reverse() });
  forward.racks[0].water.demand = -1;
  assert.ok(evaluateRow(plan).racks[0].water.demand > 0);
});

test('invalid or incomplete inputs produce no partial results and cannot be exported', () => {
  const plan = exampleRow();
  const rack = plan.racks[0];
  const badRows = [
    null, undefined, [], { ...plan, extra: true },
    ...[
      { name: ' ' }, { name: 'a'.repeat(81) }, { airKw: NaN }, { waterKgS: null },
      { airKw: Infinity }, { waterKgS: -0.01 }, { minCapturePct: -1 }, { maxCapturePct: 101 },
      { minCapturePct: 86 }, { cpKjKgK: 0 }, { riseK: '10' }, { riseK: 0 }, { racks: null },
      { racks: [] }, { racks: Array(33).fill(rack) }, { racks: Array(1) }, { racks: [null] },
      { racks: [rack, { ...rack, id: ' R01 ' }] },
      { racks: plan.racks.map((item) => ({ ...item, baseKw: 1e308, upgraded: false })) },
    ].map((change) => ({ ...plan, ...change })),
    ...[
      { id: '' }, { id: 'A\nB' }, { id: 'x'.repeat(33) }, { airKw: -1 }, { flowKgS: undefined },
      { upgraded: 1 }, { baseKw: -1 }, { upgradeKw: null, upgraded: false }, { typo: 0 },
    ].map((change) => ({ ...plan, racks: [rack, { ...plan.racks[1], ...change }] })),
  ];
  for (const bad of badRows) {
    const result = evaluateRow(bad);
    assert.deepEqual([result.status, result.air.status, result.water.status], Array(3).fill('invalid'));
    assert.ok(result.errors[0]);
    assert.deepEqual(result.racks, []);
    assert.throws(() => encodeRow(bad, []));
  }
});

test('portable plans keep up to three scenarios and recalculate after input changes', () => {
  const plan = exampleRow();
  const comparisons = [scenario(0), scenario(4), scenario(8)];
  const text = encodeRow(plan, comparisons);
  assert.deepEqual(decodeRow(text), { plan, comparisons });
  const edited = JSON.parse(text);
  assert.equal(Object.hasOwn(edited.plan, 'status'), false);
  edited.plan.airKw = 100;
  assert.equal(evaluateRow(decodeRow(JSON.stringify(edited)).plan).status, 'fail');
  const full = { ...plan, racks: Array.from({ length: 32 }, (_, i) => ({ ...plan.racks[0], id: `R${i}` })) };
  assert.deepEqual(decodeRow(encodeRow(full, [full, full, full])).plan, full);
});

test('unknown versions, injected results, invalid comparisons and oversized files are rejected', () => {
  const plan = exampleRow();
  const data = JSON.parse(encodeRow(plan, []));
  for (const edit of [
    { schema: 2 }, { engine: 'old' }, { model: 'old' }, { plan: null }, { status: 'pass' },
    { plan: { ...plan, status: 'pass' } }, { comparisons: null }, { comparisons: Array(4).fill(plan) },
    { comparisons: [plan, { ...plan, waterKgS: '12.5' }] },
  ]) {
    assert.throws(() => decodeRow(JSON.stringify({ ...data, ...edit })));
  }
  assert.throws(() => encodeRow(plan, [plan, plan, plan, plan]), /three/);
  assert.throws(() => encodeRow(plan, [null]), /Comparison 1/);
  assert.throws(() => decodeRow('{'), /JSON/);
  assert.throws(() => decodeRow(' '.repeat(ROW_FILE_MAX_BYTES + 1)), /128 KB/);
  assert.throws(() => decodeRow('€'.repeat(ROW_FILE_MAX_BYTES / 2)), /128 KB/);
});

test('the downloadable example reproduces the four published decisions', async () => {
  const { readFile } = await import('node:fs/promises');
  const text = await readFile(new URL('../docs/demo/row-plan.json', import.meta.url), 'utf8');
  const { plan, comparisons } = decodeRow(text);
  const outcomes = [plan, ...comparisons].map((layout) => {
    const { status, totalKw, water, air } = evaluateRow(layout);
    return [status, totalKw, Number(water.margin.toFixed(3)), air.margin];
  });
  assert.deepEqual(outcomes, [
    ['fail', 630, -0.311, -7.5],
    ['pass', 570, 0.909, 7.5],
    ['limit', 600, 0.299, 0],
    ['pass', 600, 0.299, 5],
  ]);
});
