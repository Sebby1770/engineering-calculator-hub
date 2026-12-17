import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeMission,
  encodeMission,
  evaluateMission,
  missions,
  MAX_STAGES,
  MISSION_FILE_MAX_BYTES,
} from '../src/lib/batteryMission.ts';

const basic = {
  name: 'Remote terminal',
  voltageV: 12,
  capacityAh: 10,
  usablePct: 80,
  efficiencyPct: 80,
  currentLimitA: 4,
  cycles: 1,
  stages: [
    { name: 'Active', minutes: 60, loadW: 36 },
    { name: 'Listening', minutes: 60, loadW: 12 },
  ],
};
const evaluate = (changes = {}) => evaluateMission({ ...basic, ...changes });

test('battery applies usable fraction to nameplate and efficiency once to downstream demand', () => {
  const result = evaluate();
  assert.equal(result.status, 'pass');
  assert.equal(result.nominalWh, 120);
  assert.equal(result.usableWh, 96);
  assert.equal(result.loadWh, 48);
  assert.equal(result.lossWh, 12);
  assert.equal(result.packWh, 60);
  assert.equal(result.marginWh, 36);
  assert.equal(result.minimumAh, 6.25);
  assert.equal(result.peakA, 3.75);
  assert.equal(result.marginA, 0.25);
  assert.equal(result.totalMinutes, 120);
  assert.equal(result.enduranceMinutes, 168);
  assert.equal(result.depletedAt, 0);
  assert.deepEqual(result.stages, [
    { packWh: 45, amps: 3.75, exceedsLimit: false },
    { packWh: 15, amps: 1.25, exceedsLimit: false },
  ]);
  assert.equal(evaluate({ efficiencyPct: 100 }).lossWh, 0);
});

test('repeating stages scales energy and duration while preserving the peak and exact time to depletion', () => {
  const repeated = evaluate({ cycles: 2 });
  assert.equal(repeated.totalMinutes, 240);
  assert.equal(repeated.packWh, 120);
  assert.equal(repeated.marginWh, -24);
  assert.equal(repeated.status, 'fail');
  assert.equal(repeated.peakA, 3.75);
  assert.equal(repeated.enduranceMinutes, 168);
  const reversed = evaluate({ stages: basic.stages.toReversed() });
  assert.equal(reversed.packWh, repeated.packWh / 2);
  assert.equal(reversed.enduranceMinutes, 208);
  assert.equal(reversed.depletedAt, 1);
  assert.equal(reversed.peakAt, 1);
  const idle = { name: 'Idle', minutes: 10, loadW: 0 };
  const exact = evaluate({ stages: [idle, ...basic.stages, idle], capacityAh: 12.5, cycles: 2 });
  assert.equal(exact.enduranceMinutes, 270);
  assert.equal(exact.depletedAt, 2);
  assert.equal(exact.status, 'limit');
});

test('peak overload takes precedence over energy headroom and exact limits', () => {
  const surge = evaluate({ currentLimitA: 3 });
  assert.equal(surge.status, 'fail');
  assert.equal(surge.marginA, -0.75);
  assert.ok(surge.stages[0].exceedsLimit);
  assert.equal(evaluate({ currentLimitA: 3.75 }).status, 'limit');
  assert.equal(evaluate({ capacityAh: 6.25 }).status, 'limit');
  assert.equal(evaluate({ capacityAh: 6.25, currentLimitA: 3 }).status, 'fail');
  assert.equal(evaluate({ capacityAh: 6.24, currentLimitA: 3.75 }).status, 'fail');
});

test('battery compares decimal margins before dividing recurring quantities', () => {
  const plan = {
    voltageV: 0.1,
    capacityAh: 0.2,
    usablePct: 100,
    efficiencyPct: 30,
    currentLimitA: 0.3,
    stages: [{ name: 'Pulse', minutes: 40, loadW: 0.009 }],
  };
  const result = evaluate(plan);
  assert.equal(result.marginWh, 0);
  assert.equal(result.marginA, 0);
  assert.equal(result.status, 'limit');
  assert.equal(evaluate({ ...plan, capacityAh: 0.19999999999999998 }).status, 'fail');
  assert.equal(evaluate({ ...plan, currentLimitA: 0.29999999999999993 }).status, 'fail');
  assert.equal(
    evaluate({ ...plan, capacityAh: 0.20000000000000004, currentLimitA: 0.30000000000000004 }).status,
    'pass',
  );
});

test('large cycle counts and extreme valid scales return bounded, finite results', () => {
  const result = evaluate({
    cycles: 1e6,
    voltageV: 1e6,
    capacityAh: 1e6,
    stages: [{ name: 'Idle', minutes: 1e-6, loadW: 1e-6 }],
  });
  assert.equal(result.status, 'pass');
  assert.equal(result.totalMinutes, 1);
  assert.equal(result.enduranceMinutes, 3.84e19);
  assert.equal(result.maxCycles, 1e6);
  assert.ok(
    Object.values(result)
      .filter((v) => typeof v === 'number')
      .every(Number.isFinite),
  );
});

test('cycle capacity requires both strict margins and excludes an exact final cycle', () => {
  assert.equal(evaluate().maxCycles, 1);
  assert.equal(evaluate().marginAtMaxWh, 36);
  assert.equal(evaluate({ currentLimitA: 3.75 }).maxCycles, 0);
  assert.equal(evaluate({ currentLimitA: 2 }).maxCycles, 0);
  assert.equal(evaluate({ capacityAh: 6.25 }).maxCycles, 0);
  assert.equal(evaluate({ capacityAh: 12.5 }).maxCycles, 1);
  assert.equal(evaluate({ capacityAh: 12.500000000000002 }).maxCycles, 2);
  for (const plan of missions) {
    const result = evaluateMission(plan);
    const cycles = result.maxCycles;
    if (cycles > 0) {
      const atMax = evaluateMission({ ...plan, cycles });
      assert.equal(atMax.status, 'pass');
      assert.equal(atMax.marginWh, result.marginAtMaxWh);
    }
    assert.notEqual(evaluateMission({ ...plan, cycles: cycles + 1 }).status, 'pass');
  }
});

test('invalid battery inputs suppress output and cannot be encoded or imported', () => {
  const problemStages = [
    [],
    Array(MAX_STAGES + 1).fill(basic.stages[0]),
    [null],
    [{ ...basic.stages[0], minutes: 0 }],
    [{ ...basic.stages[0], loadW: -1 }],
    [{ ...basic.stages[0], loadW: 0 }],
    [{ ...basic.stages[0], name: ' ' }],
    [{ ...basic.stages[0], name: 'A\u202eB' }],
    [{ ...basic.stages[0], watts: 1 }],
  ];
  for (const changes of [
    { voltageV: 0 },
    { efficiencyPct: 101 },
    { efficiencyPct: 0 },
    { capacityAh: NaN },
    { currentLimitA: Infinity },
    { capacityAh: 1e-9 },
    { usablePct: 0 },
    { usablePct: 100.1 },
    { cycles: 0 },
    { cycles: 1.1 },
    { cycles: 1e7 },
    { name: '\n' },
    { name: 'X'.repeat(65) },
    { cycles: '1' },
    { marginWh: 999 },
    ...problemStages.map((stages) => ({ stages })),
  ]) {
    const result = evaluate(changes);
    assert.equal(result.status, 'invalid');
    assert.ok(result.error.length);
    assert.equal(result.marginWh, undefined);
    const broken = { ...basic, ...changes };
    assert.throws(() => encodeMission(broken));
    assert.throws(() =>
      decodeMission(JSON.stringify({ ...JSON.parse(encodeMission(basic)), comparison: broken })),
    );
  }
});

test('versioned mission files preserve only inputs, validate both plans and reject malformed payloads', () => {
  for (const plan of missions) {
    assert.notEqual(evaluateMission(plan).status, 'invalid');
    assert.deepEqual(decodeMission(encodeMission(plan, basic)), { plan, comparison: basic });
  }
  assert.deepEqual(decodeMission(encodeMission(basic)), { plan: basic, comparison: null });
  const doc = JSON.parse(encodeMission(basic));
  for (const malformed of [
    null,
    [],
    {},
    { ...doc, version: '2.0.0' },
    { ...doc, status: 'pass' },
    { ...doc, plan: null },
    { ...doc, schema: 'rack' },
  ])
    assert.throws(() => decodeMission(JSON.stringify(malformed)));
  assert.throws(() => decodeMission('invalid'), /JSON/);
  assert.throws(() => decodeMission('é'.repeat(MISSION_FILE_MAX_BYTES / 2 + 1)), /64 kB/);
});
