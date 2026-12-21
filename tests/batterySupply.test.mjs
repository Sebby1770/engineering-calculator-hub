import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  decodeMission,
  encodeMission,
  evaluateMission,
  missions,
  wireBudget,
} from '../src/lib/batteryMission.ts';

// Construct the reference from a known current. 4 A through a 0.5 Ω loop
// drops 2 V. 10 V × 4 A into an 80% converter delivers 32 W.
const testPath = { wireMohm: 250, contactMohm: 150, boardMohm: 100, minInputV: 9 };
const testMission = {
  name: 'Calibrated supply',
  supply: testPath,
  voltageV: 12,
  capacityAh: 10,
  usablePct: 100,
  efficiencyPct: 80,
  currentLimitA: 5,
  cycles: 1,
  stages: [
    { name: 'Drive', loadW: 32, minutes: 60 },
    { name: 'Idle', loadW: 0, minutes: 10 },
  ],
};
const run = (changes = {}, path = {}) =>
  evaluateMission({ ...testMission, ...changes, supply: { ...testPath, ...path } });

test('series resistance accounts for wire, contacts and board loss upstream of conversion', () => {
  const result = run();
  assert.equal(result.status, 'pass');
  assert.equal(result.supply.resistanceMohm, 500);
  assert.equal(result.peakA, 4);
  assert.equal(result.marginA, 1);
  assert.equal(result.supply.minInputV, 10);
  assert.equal(result.supply.marginV, 1);
  assert.equal(result.supply.lossWh, 8);
  assert.equal(result.supply.wireWh, 4);
  assert.equal(result.supply.contactWh, 2.4);
  assert.equal(result.supply.boardWh, 1.6);
  assert.equal(result.lossWh, 8);
  assert.equal(result.packWh, 48);
  assert.equal(result.loadWh, 32);
  assert.equal(result.minimumAh, 4);
  assert.equal(result.marginWh, 72);
  assert.equal(result.enduranceMinutes, 170);
  assert.equal(result.maxCycles, 2);
  assert.equal(result.marginAtMaxWh, 24);
  assert.equal(result.stages[1].amps, 0);
  assert.equal(result.supply.stages[1].inputV, 12);
  assert.equal(result.supply.stages[1].dropV, 0);
  const repeated = run({ cycles: 3 });
  assert.equal(repeated.status, 'fail');
  assert.equal(repeated.marginWh, -24);
  assert.equal(repeated.supply.lossWh, 24);
  assert.equal(repeated.lossWh, 24);
  assert.equal(repeated.peakA, 4);
});

test('the low-current root preserves exact voltage, current and energy thresholds', () => {
  assert.equal(run({ currentLimitA: 4 }).status, 'limit');
  assert.equal(run({ capacityAh: 4 }).status, 'limit');
  assert.equal(run({ capacityAh: 4 }).maxCycles, 0);
  assert.equal(run({ capacityAh: 8 }).maxCycles, 1);
  assert.equal(run({}, { minInputV: 10 }).status, 'limit');
  assert.equal(run({}, { minInputV: 10 }).maxCycles, 0);
  assert.equal(run({}, { minInputV: 9.999999999999998 }).status, 'pass');
  assert.equal(run({}, { minInputV: 10.000000000000002 }).status, 'fail');
  const low = run({}, { minInputV: 10.5 });
  assert.equal(low.marginWh, 72);
  assert.equal(low.maxCycles, 0);
  assert.equal(low.status, 'fail');
  assert.equal(low.supply.marginV, -0.5);
  assert.equal(run({ currentLimitA: 3.5 }, { minInputV: 10 }).status, 'fail');
  assert.equal(run({ currentLimitA: 3.5 }).stages[0].exceedsLimit, true);
});

test('the transfer ceiling is a limit, loads beyond it have no artificial operating point', () => {
  const request = (loadW) =>
    run({ stages: [{ name: 'Pulse', minutes: 1, loadW }], currentLimitA: 20 }, { minInputV: 0 });
  // 12² × 0.8 / (4 × 0.5) = 57.6 W at the load.
  const ceiling = request(57.6);
  assert.equal(ceiling.status, 'limit');
  assert.equal(ceiling.supply.atTransferLimit, true);
  assert.equal(ceiling.supply.minInputV, 6);
  assert.equal(ceiling.maxCycles, 0);
  assert.equal(request(57.599999999999994).status, 'pass');
  const unreachable = request(57.60000000000001);
  assert.equal(unreachable.status, 'invalid');
  assert.deepEqual(unreachable.unreachable, { stage: 0, ceilingW: 57.6 });
  assert.equal(unreachable.packWh, undefined);
  assert.match(unreachable.error, /Pulse/);
});

test('the whole-mΩ wire budget checks all limits and respects exact boundaries', () => {
  assert.equal(wireBudget({ ...testMission, supply: { ...testPath, minInputV: 10 } }), 249);
  assert.equal(wireBudget({ ...testMission, currentLimitA: 4 }), 249);
  assert.equal(wireBudget({ ...testMission, capacityAh: 4 }), 249);
  assert.equal(wireBudget({ ...testMission, currentLimitA: 3 }), null);
  assert.equal(wireBudget({ ...testMission, capacityAh: 3 }), null);
  assert.equal(
    wireBudget({ ...testMission, supply: { ...testPath, wireMohm: 100000, minInputV: 12 } }),
    null,
  );
  assert.equal(wireBudget(missions[0]), null);
  assert.equal(wireBudget(missions[3]), 106);
  // Verify against an exhaustive sweep that includes equalities and a zero-wire limit.
  for (const path of [
    testPath,
    { ...testPath, minInputV: 10 },
    { ...testPath, minInputV: 11 },
    { ...testPath, minInputV: 9.75 },
  ]) {
    const budget = wireBudget({ ...testMission, supply: path });
    let maximum = null;
    for (let wireMohm = 0; wireMohm <= 650; wireMohm++) {
      if (run({}, { ...path, wireMohm }).status === 'pass') maximum = wireMohm;
    }
    assert.equal(budget, maximum);
  }
});

test('zero series resistance preserves all legacy results, including a repeating current', () => {
  for (const plan of missions.slice(0, 3)) {
    const { supply: direct, ...ideal } = evaluateMission(plan);
    assert.equal(direct, null);
    const { supply, ...rest } = evaluateMission({
      ...plan,
      supply: { wireMohm: 0, contactMohm: 0, boardMohm: 0, minInputV: 0 },
    });
    assert.equal(supply.minInputV, plan.voltageV);
    assert.equal(supply.lossWh, 0);
    assert.deepEqual(rest, ideal);
  }
});

test('the voltage drop, current and energy traces agree at every stage', () => {
  for (const plan of [
    missions[3],
    { ...missions[1], supply: testPath },
    { ...missions[2], supply: testPath },
  ]) {
    const result = evaluateMission(plan);
    assert.notEqual(result.status, 'invalid');
    const close = (a, b) => assert.ok(Math.abs(a - b) <= 1e-12 * Math.max(1, Math.abs(b)));
    close(result.packWh, result.lossWh + result.supply.lossWh + result.loadWh);
    close(result.supply.lossWh, result.supply.wireWh + result.supply.contactWh + result.supply.boardWh);
    for (const [i, stage] of plan.stages.entries()) {
      const point = result.supply.stages[i];
      const current = result.stages[i].amps;
      close(point.dropV, (current * result.supply.resistanceMohm) / 1000);
      close(point.inputV, plan.voltageV - point.dropV);
      close(point.packW, stage.loadW + point.lossW + point.conversionLossW);
      close((point.inputV * current * plan.efficiencyPct) / 100, stage.loadW);
      close((point.packW * stage.minutes) / 60, result.stages[i].packWh);
    }
  }
});

test('supply files retain comparisons and reject invalid fields or legacy version smuggling', () => {
  const text = encodeMission(testMission, missions[0]);
  assert.equal(JSON.parse(text).version, '1.1.0');
  assert.deepEqual(decodeMission(text), { plan: testMission, comparison: missions[0] });
  assert.deepEqual(decodeMission(encodeMission(missions[0], testMission)), {
    plan: missions[0],
    comparison: testMission,
  });
  const sample = JSON.parse(
    readFileSync(new URL('../public/examples/compute-hall.json', import.meta.url), 'utf8'),
  );
  const legacy = sample.plans.find((p) => p.kind === 'battery').text;
  assert.equal(JSON.parse(legacy).version, '1.0.0');
  const { plan, comparison } = decodeMission(legacy);
  assert.deepEqual(decodeMission(encodeMission(plan, comparison)), { plan, comparison });
  assert.equal(evaluateMission(plan).status, 'pass');
  assert.throws(() => decodeMission(JSON.stringify({ ...JSON.parse(text), version: '1.0.0' })));
  for (const supply of [
    null,
    {},
    [],
    { ...testPath, wireMohm: -1 },
    { ...testPath, wireMohm: 0.0000009 },
    { ...testPath, minInputV: 1e9 },
    { ...testPath, contactMohm: '20' },
    { ...testPath, lossWh: 0 },
  ]) {
    const bad = { ...testMission, supply };
    const evaluation = evaluateMission(bad);
    assert.equal(evaluation.status, 'invalid');
    assert.equal(evaluation.unreachable, undefined);
    assert.throws(() => encodeMission(bad));
    assert.throws(() => decodeMission(JSON.stringify({ ...JSON.parse(text), comparison: bad })));
  }
});
