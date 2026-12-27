import { chainAxes, chainStudy, chainTargets } from '../src/lib/chainStudy.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAIN_LIMIT,
  CHAIN_BYTES,
  chainConvert,
  chainExamples,
  chainHref,
  chainSources,
  chainStep,
  chainTools,
  decodeChain,
  encodeChain,
  removeChainStep,
  runChain,
} from '../src/lib/chain.ts';
import { calculateFormulaRun } from '../src/lib/formulaRuns.ts';
import { formulaQueryValues } from '../src/lib/formulaInputs.ts';

const sample = (id = 'pump') => structuredClone(chainExamples.find((item) => item.id === id).steps);
const result = (run, id) => run.result.outputs.find((output) => output.id === id).numericValue;

test('every registered calculator can run alone, reopen populated and round-trip without outputs', () => {
  assert.equal(chainTools.length, 36);
  for (const tool of chainTools) {
    const step = chainStep(tool.slug);
    const [run] = runChain([step]);
    assert.ok(run.result, tool.slug + ' ' + run.error);
    const file = encodeChain([step]);
    assert.deepEqual(decodeChain(file), [step]);
    assert.doesNotMatch(file, /outputs|summary|warning|numericValue/);
    const url = new URL(chainHref(step, run), 'https://example.org');
    assert.equal(url.pathname, '/' + tool.slug);
    const replay = calculateFormulaRun(tool, formulaQueryValues(tool.fields, url.searchParams));
    assert.equal(replay.summary, run.result.summary, tool.slug);
    assert.deepEqual(
      replay.outputs.map((o) => o.numericValue),
      run.result.outputs.map((o) => o.numericValue),
    );
  }
});

test('the three examples replay at full precision, including scale conversions and fan-out', () => {
  const steps = sample();
  const [first, second, third] = runChain(steps);
  assert.equal(second.values.flowM3s, result(first, 'peakDischarge'));
  assert.equal(third.values.loadWatts, 122.583125);
  assert.ok(Math.abs(result(third, 'runtime') - 691.2 / 122.583125) < 1e-12);
  assert.equal(
    new URL(chainHref(steps[2], third), 'https://example.org').searchParams.get('loadWatts'),
    '122.583125',
  );
  steps[0].inputs.intensityMmPerHour = '100';
  assert.equal(result(runChain(steps)[2], 'runtime'), result(third, 'runtime') / 2);
  const gear = runChain(sample('drive'));
  assert.equal(gear[1].values.rpmIn, 500);
  assert.equal(gear[2].values.torqueNm, 279.36);
  const signal = runChain(sample('signal'));
  assert.equal(signal[1].values.resistanceKohm, result(signal[0], 'outputResistance'));
  assert.equal(signal[2].values.inputVoltage, result(signal[0], 'loadedVoltage'));
  for (const { steps } of chainExamples) assert.deepEqual(decodeChain(encodeChain(steps)), steps);
});

test('links require compatible explicit units, numeric outputs and the same quantity kind', () => {
  const convert = (quantityKind, from, to, numericValue, other = quantityKind) =>
    chainConvert({ quantityKind, unit: from, numericValue }, { quantityKind: other, unit: to });
  assert.equal(convert('temperature', 'K', '°C', 300), 26.85);
  assert.equal(convert('temperatureDifference', 'K', '°C', 300), 300);
  assert.equal(convert('current', 'mA', 'A', 23), 0.023);
  assert.equal(convert('length', 'm', 'µm', 0.01), 10000);
  assert.equal(convert('area', 'ha', 'm²', 0.2), 2000);
  assert.equal(convert('stress', 'MPa', 'Pa', 2), 2000000);
  assert.equal(convert('torque', 'N·m', 'N·m', 4, 'bendingMoment'), undefined);
  assert.equal(convert('temperature', 'K', 'K', 300, 'temperatureDifference'), undefined);
  assert.equal(convert('ratio', undefined, undefined, 1), undefined);
  assert.equal(convert('pressure', 'Pa', 'Pa', undefined), undefined);
  assert.equal(convert('power', 'kW', 'W', 1e308), undefined);
  assert.equal(convert('power', 'W', 'kW', 5e-324), undefined);
  const [one, two, three] = runChain(sample());
  const field = three.fields.find((f) => f.id === 'loadWatts');
  assert.deepEqual(
    chainSources([one, two], field).map((s) => s.link.output),
    ['hydraulicPower', 'shaftPower'],
  );
});

test('errors propagate, independent steps still work and stale outputs never survive changes', () => {
  const steps = [...sample(), chainStep('gear-train-calculator')];
  for (const value of ['', '  ', 'NaN', '0x10', 'Infinity', '1e-900', '1e900', '-1', '2']) {
    steps[0].inputs.runoffCoefficient = value;
    const runs = runChain(steps);
    assert.ok(runs[0].issues.runoffCoefficient);
    assert.ok(runs[1].blocked && runs[2].blocked);
    assert.ok(runs[3].result);
    assert.throws(() => chainHref(steps[2], runs[2]));
    assert.throws(() => encodeChain(steps), /Step 1/);
  }
  steps[0].inputs.runoffCoefficient = '0.5';
  assert.ok(runChain(steps).every((run) => run.result));
  const ohms = chainStep('ohms-law-calculator');
  const power = chainStep('power-calculator', { voltage: { step: 1, output: 'voltage' } });
  assert.equal(runChain([ohms, power])[1].values.voltage, 12);
  const switched = chainStep(ohms.slug, { ...ohms.inputs, solveFor: '1' });
  assert.ok(runChain([switched, power])[1].blocked);
  const torque = chainStep(power.slug, { ...power.inputs, mode: '3' });
  assert.deepEqual(Object.keys(torque.inputs), ['mode', 'torque', 'omega']);
  assert.deepEqual(decodeChain(encodeChain([switched, torque])), [switched, torque]);
});

test('removal protects references and renumbers later links', () => {
  const steps = sample();
  assert.throws(() => removeChainStep(steps, 0), /Disconnect/);
  const shifted = removeChainStep(
    [
      steps[0],
      chainStep('adc-resolution-calculator'),
      steps[1],
      chainStep(steps[2].slug, { ...steps[2].inputs, loadWatts: { step: 3, output: 'shaftPower' } }),
    ],
    1,
  );
  assert.deepEqual(shifted, steps);
  assert.throws(() => removeChainStep([steps[0]], 0));
});

test('strict inputs-only files reject unsupported versions, unknown data, cycles, bad types and invalid outputs', () => {
  const valid = encodeChain(sample());
  for (const mutate of [
    (c) => c.version++,
    (c) => (c.format = 'other'),
    (c) => (c.steps = []),
    (c) => (c.steps = Array(CHAIN_LIMIT + 1).fill(c.steps[0])),
    (c) => (c.steps[0].slug = 'toString'),
    (c) => (c.steps[0].equationVersion = 'future'),
    (c) => (c.steps[1].ruleVersion = 'future'),
    (c) => (c.steps[1].outputs = []),
    (c) => (c.steps[0].inputs.hidden = '0'),
    (c) => delete c.steps[1].inputs.headM,
    (c) => (c.steps[1].inputs.flowM3s.step = 2),
    (c) => (c.steps[1].inputs.flowM3s.step = 3),
    (c) => (c.steps[1].inputs.flowM3s.step = 0.5),
    (c) => (c.steps[1].inputs.flowM3s.step = '1'),
    (c) => (c.steps[1].inputs.flowM3s.value = 2),
    (c) => (c.steps[1].inputs.flowM3s.output = 'catchmentArea'),
    (c) => (c.steps[1].inputs.flowM3s.output = 'missing'),
    (c) => (c.steps[0].inputs.areaHectares = null),
    (c) => (c.steps[0].inputs.areaHectares = '2+3'),
    (c) => (c.steps[0].inputs.areaHectares = '0'),
  ]) {
    const data = JSON.parse(valid);
    mutate(data);
    assert.throws(() => decodeChain(JSON.stringify(data)), String(mutate));
  }
  assert.throws(() => decodeChain(valid.replace('"inputs":{', '"inputs":{"__proto__":{},')));
  assert.throws(() => decodeChain('{'));
  assert.throws(() => decodeChain('é'.repeat(CHAIN_BYTES / 2 + 1)), /32 KB/);
  const data = JSON.parse(encodeChain([chainStep('power-calculator')]));
  data.steps[0].inputs.mode = '00';
  assert.throws(() => decodeChain(JSON.stringify(data)));
});

test('sensitivity propagates changes only along connected paths and preserves the original chain', () => {
  const steps = [...sample(), chainStep('gear-train-calculator')];
  const runs = runChain(steps);
  const axes = chainAxes(steps, runs);
  assert.ok(!axes.some((axis) => ['teeth1', 'flowM3s', 'loadWatts'].includes(axis.id)));
  const rain = axes.find((axis) => axis.id === 'intensityMmPerHour');
  const targets = chainTargets(steps, runs, rain);
  assert.ok(!targets.some((axis) => axis.index === 3));
  const study = chainStudy(
    steps,
    rain,
    targets.find((o) => o.id === 'runtime'),
  );
  assert.equal(study.length, 21);
  assert.equal(study[10].y, result(runs[2], 'runtime'));
  assert.ok(Math.abs(study[20].y * 1.2 - study[10].y) < 1e-12);
  assert.equal(study[20].steps[0].inputs.intensityMmPerHour, '60');
  assert.deepEqual(steps[0], sample()[0]);
  const efficiency = axes.find((axis) => axis.id === 'efficiencyPercent' && axis.index === 2);
  const invalid = chainStudy(steps, efficiency, targets[0])[20];
  assert.equal(invalid.y, undefined);
  assert.match(invalid.error, /Step 3/);
});

test('solved fields and hidden mode-specific inputs cannot create links or leak into files', () => {
  for (const [slug, hidden] of [
    ['ideal-gas-calculator', 'pressurePa'],
    ['solution-dilution-calculator', 'volume2'],
    ['regulator-thermal-designer', 'buckEfficiencyPercent'],
    ['parallel-resistor-calculator', 'r3'],
    ['power-calculator', 'torque'],
  ]) {
    const step = chainStep(slug, { [hidden]: '400' });
    assert.ok(!Object.hasOwn(step.inputs, hidden));
    const file = JSON.parse(encodeChain([step]));
    file.steps[0].inputs[hidden] = '500';
    assert.throws(() => decodeChain(JSON.stringify(file)));
  }
});
