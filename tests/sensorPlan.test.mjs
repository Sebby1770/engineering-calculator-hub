import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeSensor,
  encodeSensor,
  exampleSensor,
  evaluateSensor,
  sensorExamples,
  suggestSensor,
} from '../src/lib/sensorPlan.ts';

const close = (actual, expected) =>
  assert.ok(
    Math.abs(actual - expected) <= 1e-11 * Math.max(1, Math.abs(expected)),
    `${actual} vs ${expected}`,
  );
const halfGain = {
  ...exampleSensor(),
  sourceKohm: 1,
  topKohm: 1,
  bottomKohm: 4,
  loadKohm: 4,
  capNf: 1,
  resistorPct: 0,
  capacitorPct: 0,
  referenceV: 2,
  bits: 3,
  minV: 0.5,
  maxV: 1.5,
  acquisitionUs: 2,
  bandwidthHz: 100000,
};

test('a loaded half-gain circuit reproduces its divider ratio, RC response and ideal codes', () => {
  const r = evaluateSensor(halfGain);
  assert.equal(r.status, 'pass');
  // Series 1+1 and parallel 4||4 are both 2 kΩ. Rth = 1 kΩ.
  assert.equal(r.gain, 0.5);
  assert.equal(r.rthKohm, 1);
  assert.equal(r.tauUs, 1);
  close(r.cutoffHz, 159154.94309189534);
  assert.deepEqual([r.lowV, r.highV, r.lowCode, r.highCode], [0.25, 0.75, 1, 3]);
  assert.equal(r.inputStepMv, 500);
  assert.equal(r.minSpanLsb, 2);
  assert.equal(r.utilisationPct, 25);
  close(r.settleUs, Math.log(4));
  close(r.settlingMarginUs, 2 - Math.log(4));
});

test('exact rail, span, cutoff and acquisition boundaries report no positive reserve', () => {
  const r = evaluateSensor(halfGain);
  for (const patch of [
    { maxV: 4, acquisitionUs: 8 },
    { minV: 0 },
    { maxV: 1 },
    { bandwidthHz: r.cutoffHz },
    { acquisitionUs: r.settleUs },
  ]) {
    assert.equal(evaluateSensor({ ...halfGain, ...patch }).status, 'limit', JSON.stringify(patch));
  }
  assert.equal(evaluateSensor({ ...halfGain, maxV: 4.000000000000001, acquisitionUs: 8 }).status, 'fail');
  assert.equal(evaluateSensor({ ...halfGain, maxV: 3.999999999999999, acquisitionUs: 8 }).status, 'pass');
  const tiny = evaluateSensor({ ...halfGain, maxV: 0.6 });
  assert.equal(tiny.settleUs, 0);
  assert.deepEqual(tiny.issues, ['Resolution']);
});

test('finite ADC loading and widening independent tolerances alter the limiting path', () => {
  const r = evaluateSensor({ ...halfGain, loadKohm: 1 });
  close(r.gain, 2 / 7);
  close(r.rthKohm, 4 / 7);
  const nominal = { ...halfGain, maxV: 3.9, acquisitionUs: 8 };
  assert.equal(evaluateSensor(nominal).status, 'pass');
  const corners = evaluateSensor({ ...nominal, resistorPct: 10, capacitorPct: 20 });
  assert.ok(corners.railMarginV < 0);
  assert.deepEqual(corners.issues, ['Upper rail']);
  const negative = evaluateSensor({ ...nominal, minV: -1, resistorPct: 10 });
  close(negative.worstLowV, -(4.4 * 4) / (1.9 * (4.4 + 4) + 4.4 * 4));
  assert.deepEqual([negative.lowCode, negative.highCode], [0, 7]);
  assert.ok(negative.issues.includes('Lower rail'));
});

test('the settling search captures a peak between resistor corners', () => {
  const p = {
    ...halfGain,
    sourceKohm: 0,
    topKohm: 2,
    bottomKohm: 2,
    loadKohm: 1.5,
    resistorPct: 50,
    bits: 4,
  };
  const r = evaluateSensor(p);
  // At max Rbottom, Y = 3 || 1.5 = 1 kΩ. The endpoint estimate misses the interior peak.
  const seconds = (x) => (x / (x + 1)) * Math.log(16 / (x + 1));
  const endpoints = Math.max(seconds(1), seconds(3));
  assert.ok(r.settleUs > endpoints);
  let peak = 0;
  for (let i = 0; i <= 10000; i++) peak = Math.max(peak, seconds(1 + i / 5000));
  assert.ok(Math.abs(peak - r.settleUs) < 1e-8);
  const delayed = evaluateSensor({ ...p, acquisitionUs: (peak + endpoints) / 2 });
  assert.ok(delayed.settlingMarginUs < 0);
});

test('every sampled component combination stays inside the derived bounds', () => {
  const p = { ...exampleSensor(), resistorPct: 35, capacitorPct: 25 };
  const r = evaluateSensor(p);
  for (const a of [0.65, 0.9, 1, 1.1, 1.35])
    for (const b of [0.65, 0.9, 1, 1.1, 1.35])
      for (const c of [0.75, 1, 1.25]) {
        const x = p.sourceKohm + a * p.topKohm;
        const y = 1 / (1 / (b * p.bottomKohm) + 1 / p.loadKohm);
        const tau = (c * p.capNf) / (1 / x + 1 / y);
        const gain = y / (x + y);
        assert.ok(p.minV * gain >= r.worstLowV - 1e-12);
        assert.ok(p.maxV * gain <= r.worstHighV + 1e-12);
        assert.ok(1e6 / (2 * Math.PI * tau) >= r.minCutoffHz - 1e-8);
        const settle = tau * Math.log((2 * gain * (p.maxV - p.minV) * 2 ** p.bits) / p.referenceV);
        assert.ok(settle <= r.settleUs + 1e-10);
      }
});

test('suggestions replay as passing designs while retaining user constraints', () => {
  assert.equal(suggestSensor(exampleSensor()), null);
  for (const [i, p] of sensorExamples.slice(1).entries()) {
    assert.equal(evaluateSensor(p).status, 'fail');
    const fixed = suggestSensor(p);
    assert.deepEqual(fixed, { ...p, topKohm: i ? 10 : 18, capNf: i ? 1 : 0.82 });
    assert.equal(evaluateSensor(fixed).status, 'pass');
  }
  assert.equal(suggestSensor({ ...exampleSensor(), minV: -0.5 }), null);
  assert.equal(suggestSensor({ ...exampleSensor(), sourceKohm: 1e6, bits: 2 }), null);
});

test('input validation rejects unsupported ranges, malformed controls and invalid files', () => {
  for (const patch of [
    { sourceKohm: -1 },
    { topKohm: 0 },
    { bottomKohm: Infinity },
    { maxV: 0.5 },
    { minV: NaN },
    { capNf: 0 },
    { resistorPct: 51 },
    { capacitorPct: -4 },
    { loadKohm: 0 },
    { referenceV: 0 },
    { bits: 10.5 },
    { bits: 25 },
    { acquisitionUs: 0 },
    { bandwidthHz: -1 },
    { name: '\u202eX' },
    { status: 'pass' },
  ]) {
    const p = { ...halfGain, ...patch };
    assert.equal(evaluateSensor(p).status, 'invalid');
    assert.throws(() => encodeSensor(halfGain, p));
  }
  const original = encodeSensor(exampleSensor(), halfGain);
  const decoded = decodeSensor(original);
  assert.deepEqual(decoded, { plan: exampleSensor(), comparison: halfGain });
  assert.equal(original.includes('status'), false);
  const json = JSON.parse(original);
  for (const patch of [
    { schema: 'unknown' },
    { version: 'old' },
    { plan: null },
    { comparison: {} },
    { status: 'pass' },
  ])
    assert.throws(() => decodeSensor(JSON.stringify({ ...json, ...patch })));
  assert.throws(() => decodeSensor('x'), /valid sensor/);
  assert.throws(() => decodeSensor('é'.repeat(17_000)), /32 KB/);
});
