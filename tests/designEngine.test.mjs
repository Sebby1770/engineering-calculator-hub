import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  convertDesignValue, convertLinkedValue, createDesignEvaluator, defaultDesignInputs, designFields,
  designLinks, evaluateDesign,
} from '../src/lib/designEngine.ts';

const rack = (edits = {}) => evaluateDesign('rack', { ...defaultDesignInputs('rack'), ...edits });
const drive = (edits = {}) => evaluateDesign('drive', { ...defaultDesignInputs('drive'), ...edits });
const metric = (result, id) => result.metrics.find((item) => item.id === id).value;
const check = (result, id) => result.checks.find((item) => item.id === id);

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected)), `${actual} differs from ${expected}`);
}

test('rack reference cases distinguish nominal and whole-interval decisions', () => {
  const current = rack();
  assert.equal(current.status, 'pass');
  assert.equal(metric(current, 'waterHeat'), 48);
  assert.equal(metric(current, 'airHeat'), 12);
  close(metric(current, 'waterFlow'), 1.1483253588516746);
  close(metric(current, 'hardCeiling'), 86.88);
  close(metric(current, 'nominalCeiling'), 83.60);
  close(metric(current, 'rangeCeiling'), 78.68235294117646);

  const proposed = rack({ powerKw: 90 });
  close(metric(proposed, 'waterFlow'), 1.722488038277512);
  close(check(proposed, 'water').margin, -0.122488038277512);
  assert.equal(check(proposed, 'air').margin, 2);
  assert.equal(check(proposed, 'rangeWater').status, 'fail');
  assert.equal(check(proposed, 'rangeAir').status, 'fail');
  assert.ok(proposed.warnings.some((message) => message.includes('every heat split')));

  const constrained = rack({ powerKw: 78 });
  assert.equal(constrained.status, 'pass');
  close(metric(constrained, 'waterCapacity') - metric(constrained, 'peakWaterHeat'), 0.58);
  close(check(constrained, 'rangeAir').margin, 0.5);
  const deceptive = rack({ powerKw: 80 });
  assert.equal(deceptive.nominalStatus, 'pass');
  assert.equal(deceptive.rangeStatus, 'fail');
  assert.equal(check(deceptive, 'rangeAir').status, 'limit');
  close(check(deceptive, 'rangeWater').demand, 1.626794258373206);
});

test('upgrading flow alone fails on air, upgrading both fits', () => {
  const flowOnly = rack({ powerKw: 90, flowKgS: 1.9 });
  assert.equal(flowOnly.nominalStatus, 'pass');
  assert.equal(flowOnly.rangeStatus, 'fail');
  assert.equal(check(flowOnly, 'rangeAir').margin, -2.5);
  assert.equal(check(rack({ powerKw: 90, flowKgS: 1.9, capturePct: 75 }), 'air').margin, -2.5);
  const both = rack({ powerKw: 90, flowKgS: 1.9, airKw: 24 });
  assert.equal(both.status, 'pass');
  close(check(both, 'rangeWater').margin, 0.0698564593301435);
  assert.equal(check(both, 'rangeAir').margin, 1.5);
});

test('the unrounded threshold distinguishes sub-display changes and zero reserve', () => {
  for (const [powerKw, status] of [[83.599, 'pass'], [83.6, 'limit'], [83.60000000000001, 'fail'], [83.601, 'fail']]) {
    const result = rack({ powerKw, minCapturePct: 80, maxCapturePct: 80 });
    assert.equal(result.status, status);
    assert.equal(result.nominalStatus, status);
  }
  const atBound = rack({ powerKw: 76, maxCapturePct: 88 });
  assert.equal(atBound.rangeStatus, 'limit');
  const exactStress = metric(drive(), 'shearStress');
  assert.equal(drive({ stressLimitMpa: exactStress }).status, 'limit');
  assert.equal(drive({ stressLimitMpa: exactStress - 1e-10 }).status, 'fail');
});

test('decimal limits reject the first representable overload without a display tolerance', () => {
  const allWater = { flowKgS: 1.9, capturePct: 100, minCapturePct: 100, maxCapturePct: 100 };
  for (const [powerKw, status] of [[79.41999999999999, 'pass'], [79.42, 'limit'], [79.42000000000002, 'fail']]) {
    const result = rack({ ...allWater, powerKw });
    assert.equal(result.status, status, String(powerKw));
    assert.equal(metric(result, 'nominalCeiling'), 79.42);
  }
  for (const [powerKw, status] of [[99.27499999999999, 'pass'], [99.275, 'limit'], [99.27500000000002, 'fail']]) {
    const result = rack({ flowKgS: 1.9, powerKw });
    assert.equal(check(result, 'water').status, status, String(powerKw));
  }
  // The nearest decimal inputs on either side of the recurring interval bound.
  assert.equal(rack({ powerKw: 78.68235294117646 }).rangeStatus, 'pass');
  assert.equal(rack({ powerKw: 78.68235294117648 }).rangeStatus, 'fail');
});

test('analytic extrema match a capture sweep and slopes match a one-point perturbation', () => {
  const settings = { powerKw: 90, minCapturePct: 62, maxCapturePct: 89 };
  const base = rack(settings);
  const sweep = Array.from({ length: 109 }, (_, index) => rack({ ...settings, capturePct: 62 + index / 4 }));
  close(Math.max(...sweep.map((item) => metric(item, 'waterFlow'))), metric(base, 'peakWaterFlow'));
  close(Math.max(...sweep.map((item) => metric(item, 'airHeat'))), metric(base, 'peakAirHeat'));
  const next = rack({ ...settings, capturePct: 81 });
  close(metric(next, 'waterFlow') - metric(base, 'waterFlow'), metric(base, 'flowSensitivity'));
  close(metric(next, 'airHeat') - metric(base, 'airHeat'), metric(base, 'airSensitivity'));
});

test('all-air and all-water cases retain zero demand and omit inactive path division', () => {
  for (const capturePct of [0, 100]) {
    const result = rack({ capturePct, minCapturePct: capturePct, maxCapturePct: capturePct });
    assert.equal(metric(result, capturePct ? 'airHeat' : 'waterFlow'), 0);
    close(metric(result, 'nominalCeiling'), capturePct ? 66.88 : 20);
    close(metric(result, 'rangeCeiling'), capturePct ? 66.88 : 20);
    assert.ok(result.metrics.every((item) => Number.isFinite(item.value)));
  }
});

test('missing limits and invalid domains produce explicit errors without a partial decision', () => {
  const missing = defaultDesignInputs('rack');
  delete missing.flowKgS;
  assert.match(evaluateDesign('rack', missing).errors.flowKgS, /unknown/);
  for (const invalid of [
    { powerKw: -1 }, { capturePct: -1 }, { minCapturePct: -1 }, { maxCapturePct: 101 },
    { capturePct: 103 }, { minCapturePct: 81 }, { minCapturePct: 90, maxCapturePct: 80 },
    { cpKjKgK: 0 }, { riseK: -1 }, { riseK: 0 }, { airKw: Infinity }, { airKw: null },
    { flowKgS: NaN }, { flowKgS: 1e308 }, { powerKw: 1e308, cpKjKgK: 0.01, riseK: 0.001 }, { typo: 1 },
  ]) {
    const result = rack(invalid);
    assert.deepEqual([result.status, result.checks.length, result.metrics.length], ['invalid', 0, 0]);
    assert.ok(result.reasons.length);
  }
  assert.equal(drive({ teeth2: 40.5 }).status, 'invalid');
  assert.equal(drive({ diameterMm: 0 }).status, 'invalid');
  assert.equal(drive({ efficiencyPercent: 110 }).status, 'invalid');
});

test('gear output drives shaft at full precision and survives independent edits', () => {
  const evaluate = createDesignEvaluator();
  const baseline = evaluate('drive', defaultDesignInputs('drive'));
  const candidate = evaluate('drive', { ...baseline.inputs, teeth2: 60 });
  assert.equal(baseline.status, 'pass');
  assert.equal(candidate.status, 'fail');
  assert.equal(metric(baseline, 'outputTorque'), 100);
  assert.equal(metric(candidate, 'outputTorque'), 150);
  close(metric(baseline, 'shearStress'), 18.86280807015056);
  close(metric(baseline, 'twistDeg'), 0.7205061947899577);
  for (const id of ['shearStress', 'twistDeg']) close(metric(candidate, id) / metric(baseline, id), 1.5);
  assert.ok(candidate.metrics.find((row) => row.id === 'shearStress').sourceIds.includes('outputTorque'));
  const original = structuredClone(candidate);
  candidate.metrics[0].value = -1;
  assert.deepEqual(evaluate('drive', { ...baseline.inputs, teeth2: 60 }), original);
  assert.equal(evaluate('drive', { ...baseline.inputs, teeth2: 0 }).status, 'invalid');
  assert.deepEqual(evaluate('drive', baseline.inputs), baseline);
  const fractional = drive({ teeth1: 37 });
  close(metric(fractional, 'shearStress'), 16 * (50 * 40 / 37) / (Math.PI * 0.03 ** 3) / 1e6);
});

test('a broken, cyclic, dimensionally invalid or duplicated link blocks downstream results', () => {
  const [link] = designLinks.drive;
  for (const links of [[], [link, link], [{ ...link, outputId: 'outputSpeed' }], [{ ...link, outputId: 'missing' }],
    [{ ...link, fromNode: 'shaft' }], [link, { ...link, fromNode: 'shaft', toNode: 'gear' }]]) {
    const run = evaluateDesign('drive', defaultDesignInputs('drive'), {}, links);
    assert.equal(run.status, 'invalid');
    assert.equal(run.metrics.length, 0);
    assert.match(run.errors.model, /cycle|upstream/);
  }
  assert.throws(() => convertLinkedValue({ value: 1, quantityKind: 'energy', unit: 'J' },
    { quantityKind: 'torque', unit: 'N·m' }), /quantity kinds/);
  assert.throws(() => convertLinkedValue({ value: 300, quantityKind: 'temperature', unit: 'K' },
    { quantityKind: 'temperatureDifference', unit: 'K' }), /quantity kinds/);
  assert.equal(convertLinkedValue({ value: 100000, quantityKind: 'torque', unit: 'N·mm' },
    { quantityKind: 'torque', unit: 'N·m' }), 100);
});

test('declared unit choices round-trip and engineering factors are applied exactly once', () => {
  for (const fields of Object.values(designFields)) for (const item of fields) {
    for (const unit of item.units) {
      const converted = convertDesignValue(item.defaultValue, item.quantityKind, item.unit, unit);
      close(convertDesignValue(converted, item.quantityKind, unit, item.unit), item.defaultValue);
    }
  }
  const converted = evaluateDesign('rack', { ...defaultDesignInputs('rack'), powerKw: 60000, capturePct: 0.8,
    cpKjKgK: 4180, riseK: 18, flowKgS: 96 }, {
    powerKw: 'W', capturePct: '1', cpKjKgK: 'J/(kg·K)', riseK: 'Δ°F', flowKgS: 'kg/min',
  });
  assert.deepEqual(converted, rack());
  assert.equal(convertDesignValue(32, 'temperature', '°F', '°C'), 0);
  assert.equal(convertDesignValue(1, 'shearModulus', 'GPa', 'MPa'), 1000);
  assert.equal(evaluateDesign('rack', defaultDesignInputs('rack'), { riseK: '°C' }).status, 'invalid');
});

test('every linked output and threshold agrees with the independent decimal answer key', () => {
  const key = JSON.parse(readFileSync(new URL('./fixtures/design-reference.json', import.meta.url), 'utf8'));
  function compare(actual, decimal, context) {
    const expected = Number(decimal);
    assert.ok(Math.abs(actual - expected) <= key.tolerance * Math.max(1, Math.abs(expected)),
      `${context} returned ${actual}, expected ${decimal}`);
  }
  assert.equal(key.cases.length, 12);
  for (const example of key.cases) {
    const result = evaluateDesign(example.template, example.inputs);
    assert.equal(result.version, key.engineVersion);
    assert.equal(result.metrics.length, Object.keys(example.metrics).length);
    assert.equal(result.checks.length, Object.keys(example.checks).length);
    for (const [id, decimal] of Object.entries(example.metrics)) {
      compare(metric(result, id), decimal, `${example.id} / ${id}`);
    }
    for (const [id, expected] of Object.entries(example.checks)) {
      const actual = check(result, id);
      compare(actual.margin, expected.margin, `${example.id} / ${id}`);
      assert.equal(actual.status, expected.status, `${example.id} / ${id}`);
    }
  }
});
