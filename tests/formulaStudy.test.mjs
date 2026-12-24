import assert from 'node:assert/strict';
import test from 'node:test';
import { engineeringToolDefinitions } from '../src/data/professionalCalculators.ts';
import { disciplineEngineeringTools } from '../src/data/disciplineCalculators.ts';
import { calculateFormulaRun, runValues } from '../src/lib/formulaRuns.ts';
import { studySetup, studyEvaluator, studyResults, studyGrid, studyCsv } from '../src/lib/formulaStudy.ts';

const definitions = [...engineeringToolDefinitions, ...disciplineEngineeringTools];
function scenario(slug, override = {}) {
  const tool = definitions.find((t) => t.slug === slug);
  const values = Object.fromEntries(tool.fields.map((f) => [f.id, String(f.defaultValue)]));
  const run = calculateFormulaRun(tool, { ...values, ...override });
  return { tool, run, ...studySetup(tool, run) };
}
test('all shared tools offer a responsive axis pair and sampled outputs agree with a fresh calculator run', () => {
  assert.equal(definitions.length, 36);
  for (const tool of definitions) {
    const { run, input, output, inputs, outputs } = scenario(tool.slug);
    const original = structuredClone(run);
    assert.ok(inputs.length && outputs.length, tool.slug);
    const samples = studyGrid(input.start, input.end, 11, input.integer).map(
      studyEvaluator(tool, run, input),
    );
    const { min, max, points } = studyResults(samples, output);
    assert.notEqual(min, max, tool.slug);
    for (const i of [0, 3, 5, 10]) {
      const p = points[i];
      const recalculate = () => calculateFormulaRun(tool, { ...runValues(run), [input.id]: String(p.x) });
      if (p.error) {
        assert.throws(recalculate, { message: p.error });
        continue;
      }
      const current = recalculate();
      assert.equal(p.y, current.outputs.find((o) => o.id === output.id).numericValue, tool.slug);
      assert.equal(p.warning, current.warning);
    }
    assert.deepEqual(run, original);
  }
});
test('excluded inputs stay out of the sampling menu and textual outputs stay off the numeric axis', () => {
  for (const [slug, override, excluded] of [
    [
      'voltage-divider-calculator',
      { mode: '1', loadEnabled: '0' },
      ['targetVoltage', 'mode', 'loadKohm', 'loadEnabled'],
    ],
    ['ohms-law-calculator', { solveFor: '2' }, ['solveFor', 'resistance']],
    ['power-calculator', { mode: '3' }, ['resistance', 'voltage', 'current']],
    ['ideal-gas-calculator', { solveCode: '2' }, ['amountMol', 'solveCode']],
    ['solution-dilution-calculator', { solveCode: '1' }, ['volume1', 'solveCode']],
    ['parallel-resistor-calculator', {}, ['count', 'r3']],
    ['regulator-thermal-designer', {}, ['buckEfficiencyPercent', 'topologyCode']],
  ]) {
    const { inputs } = scenario(slug, override);
    assert.ok(inputs.length && !inputs.some((i) => excluded.includes(i.id)), slug);
  }
  const adc = scenario('adc-resolution-calculator');
  assert.deepEqual(
    adc.outputs.map((o) => o.id),
    ['lsbSize', 'quantizationError'],
  );
  assert.ok(adc.input.integer);
  assert.equal(
    scenario('helical-spring-calculator').inputs.find((i) => i.id === 'activeCoils').integer,
    false,
  );
});
test('the grid preserves endpoints, does not repeat discrete values, and rejects ambiguous ranges', () => {
  assert.deepEqual(studyGrid(-0.1, 0.1, 5, false), [-0.1, -0.05, 0, 0.05, 0.1]);
  assert.deepEqual(studyGrid(7, 10, 81, true), [7, 8, 9, 10]);
  assert.deepEqual(studyGrid(1, 8, 3, true), [1, 5, 8]);
  assert.deepEqual(studyGrid(-Number.MAX_VALUE, Number.MAX_VALUE, 3, false), [
    -Number.MAX_VALUE,
    0,
    Number.MAX_VALUE,
  ]);
  for (const args of [
    [2, 2, 11, false],
    [10, 1, 11, false],
    [NaN, 2, 11, false],
    [1, Infinity, 11, false],
    [1.5, 3, 11, true],
    [1, 5, 1000000, true],
    [1, 1 + Number.EPSILON, 11, false],
  ])
    assert.throws(() => studyGrid(...args));
});
test('a zero divisor is a gap, never a zero result or a valid goal match', () => {
  const { tool, run, inputs, output } = scenario('power-calculator', { mode: '2' });
  const samples = studyGrid(-2, 2, 5, false).map(
    studyEvaluator(
      tool,
      run,
      inputs.find((i) => i.id === 'resistance'),
    ),
  );
  const result = studyResults(samples, output, { mode: 'floor', value: 72 });
  assert.deepEqual(
    result.points.map((p) => p.y),
    [-72, -144, undefined, 144, 72],
  );
  assert.match(result.points[2].error, /nonzero/);
  assert.equal(result.points[2].meets, undefined);
  assert.deepEqual([result.valid, result.matching, result.min, result.max, result.closest], [4, 2, 1, 3, 4]);
  const mismatch = studyResults(samples, { ...output, unit: 'kW' });
  assert.deepEqual([mismatch.valid, mismatch.min, mismatch.max, mismatch.closest], [0, -1, -1, -1]);
});
test('goals compare original numeric data and surface the closest qualifying sample without interpolation', () => {
  const { tool, run, input, output } = scenario('battery-runtime-calculator');
  const samples = studyGrid(50, 150, 21, false).map(studyEvaluator(tool, run, input));
  const result = studyResults(samples, output, { mode: 'floor', value: 8 });
  assert.equal(result.matching, 14);
  assert.equal(result.points[result.closest].x, 115);
  assert.ok(Math.abs(result.points[result.closest].y - 921.6 / 115) < 1e-12);
  const ceiling = studyResults(samples, output, { mode: 'ceiling', value: 8 });
  assert.equal(ceiling.points[ceiling.closest].x, 120);
  assert.equal(studyResults(samples, output, { mode: 'ceiling', value: 0 }).closest, -1);
  const exact = studyResults(samples, output, { mode: 'ceiling', value: result.points[7].y });
  assert.equal(exact.closest, 7);
  const justUnder = studyResults(samples, output, { mode: 'ceiling', value: result.points[7].y - 1e-12 });
  assert.equal(justUnder.closest, 8);
});
test('CSV carries versions, units, fixed modes, full precision, spreadsheet protection, warnings and failures', () => {
  const { run, input, output } = scenario('power-calculator', { mode: '3' });
  const csv = studyCsv(
    run,
    input,
    output,
    [
      { x: -2, y: -200.125, meets: true, warning: '=formula("test")' },
      { x: 0, error: 'No value' },
    ],
    { mode: 'ceiling', value: -100 },
  );
  assert.match(csv, /Torque \(N·m\)/);
  assert.match(csv, /Power \(W\)/);
  assert.ok(csv.includes('"-') === false);
  assert.ok(csv.includes(',-2,-200.125,"ceiling",-100,"meets"'));
  assert.match(csv, /'=formula\(""test""\)/);
  assert.match(csv, /"invalid","No value"/);
  assert.match(csv, /"P = τ × ω"/);
  assert.equal(csv.trim().split('\r\n').length, 3);
});
