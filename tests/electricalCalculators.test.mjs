import assert from 'node:assert/strict';
import test from 'node:test';
import { ohmsLawWithSteps } from '../src/lib/ohmsLaw.ts';
import { electricalTools } from '../src/data/electricalCalculators.ts';
import { electricalFixtures } from '../src/data/electricalFixtures.ts';
import { verifyFormula } from '../src/data/formulaVerification.ts';
import { calculateFormulaRun, captureRun, replayEvidence } from '../src/lib/formulaRuns.ts';
import { formulaQueryValues } from '../src/lib/formulaInputs.ts';
import { addCalculation, createReopenUrl, createWorkspaceDocument, parseWorkspaceBackup } from '../src/lib/workspace.ts';
import { compareOutputs, outputChange } from '../src/lib/scenarioComparison.ts';

const byName = (name) => electricalTools.find((tool) => tool.slug === name + '-calculator');
const query = (tool, data) => formulaQueryValues(tool.fields, new URLSearchParams(data));

function roundTrip(tool, candidate, baseline = null) {
  const capture = captureRun(candidate, baseline);
  if (capture.comparison) capture.comparison.rationale = 'Test another operating mode.';
  const saved = addCalculation(createWorkspaceDocument(), {
    ...capture, calculatorSlug: tool.slug, calculatorTitle: tool.slug, formula: 'f(x)', result: capture.summary,
  });
  const restored = parseWorkspaceBackup(JSON.parse(JSON.stringify(saved)));
  const entry = restored.projects[0].entries[0];
  assert.equal(createReopenUrl(entry), '/' + tool.slug + '?evidence=' + entry.id);
  // A single run is the saved entry. Comparisons keep both original run IDs.
  const expected = baseline ? candidate : { ...candidate, id: entry.id, createdAt: entry.createdAt };
  assert.deepEqual(replayEvidence(tool, entry), { baseline, candidate: expected });
  return entry;
}

for (const tool of electricalTools) {
  test(tool.slug + ' replays every reference run and transitions between operating points', () => {
    const fixture = electricalFixtures.find((item) => item.slug === tool.slug);
    const runs = fixture.cases.map(({ inputs }) => {
      const run = calculateFormulaRun(tool, query(tool, inputs));
      assert.deepEqual(Object.fromEntries(run.inputs.map((input) => [input.id, input.numericValue])), inputs);
      assert.ok(run.outputs.every((field) => field.quantityKind && field.unit && Number.isFinite(field.numericValue)));
      roundTrip(tool, run);
      return run;
    });
    for (let i = 1; i < runs.length; i++) roundTrip(tool, runs[i], runs[i - 1]);
  });
}

test('legacy divider records preserve both string mode names and optional load settings', () => {
  const divider = byName('voltage-divider');
  for (const [mode, loadEnabled, expected] of [['analyse', 'no', 4], ['design', 'yes', 5]]) {
    const url = createReopenUrl({
      calculatorSlug: divider.slug, calculatorVersion: '2026-07-28', mode,
      inputs: Object.entries({ inputVoltage: mode === 'analyse' ? '12' : '15', r1Kohm: '10', r2Kohm: '5',
        targetVoltage: '5', loadEnabled, loadKohm: '10' }).map(([id, value]) => ({ id, value })),
    });
    const values = formulaQueryValues(divider.fields, new URL(url, 'https://example.test').searchParams);
    const run = calculateFormulaRun(divider, values);
    assert.equal(run.outputs.find((output) => output.id === 'loadedVoltage').numericValue, expected);
    assert.equal(run.inputs.some((input) => input.id === 'loadKohm'), loadEnabled === 'yes');
    assert.equal(run.inputs.some((input) => input.id === 'r1Kohm'), mode === 'analyse');
  }
});

test('a stale hidden value cannot enter evidence, alter the result or pad a verified example', () => {
  const divider = byName('voltage-divider');
  const fixture = electricalFixtures.find((item) => item.slug === divider.slug);
  const example = fixture.cases[0];
  const values = { ...query(divider, example.inputs), loadKohm: 'invalid', targetVoltage: '5000' };
  const run = calculateFormulaRun(divider, values);
  assert.equal(run.outputs[0].numericValue, 4);
  const entry = roundTrip(divider, run);
  const stale = { ...example, inputs: { ...example.inputs, loadKohm: 10 } };
  assert.equal(verifyFormula(divider, { ...fixture, cases: [stale] }), undefined);
  entry.inputs.push({ id: 'loadKohm', label: 'Unused', numericValue: 10, value: '10' });
  assert.throws(() => replayEvidence(divider, entry), /differs/);
  assert.throws(() => calculateFormulaRun(divider, { ...values, loadEnabled: '1' }), /Load resistance/);
});

test('Ohm’s law keeps sign, zero and incompatible output quantities distinct', () => {
  const tool = byName('ohms-law');
  const voltage = calculateFormulaRun(tool, query(tool, { current: 0, resistance: 1000 }));
  const current = calculateFormulaRun(tool, query(tool, { solveFor: 'current', voltage: -12, resistance: 3 }));
  const worked = ohmsLawWithSteps('current', -12, undefined, 3);
  assert.deepEqual(worked, { result: '-4.000000000 A', kind: "Ohm's law", steps: current.steps });
  assert.equal(ohmsLawWithSteps('resistance', 12, 0), null);
  assert.equal(ohmsLawWithSteps('voltage', undefined, Infinity, 1), null);
  assert.equal(voltage.outputs[0].numericValue, 0);
  assert.equal(current.outputs[0].numericValue, -4);
  assert.deepEqual(compareOutputs(voltage.outputs, current.outputs).map(outputChange), [null, null]);
  assert.throws(() => tool.calculate({ solveFor: 2, voltage: 12, current: 0 }), /nonzero/);
  assert.throws(() => tool.calculate({ solveFor: 1, voltage: 12, resistance: 0 }), /nonzero/);
  assert.throws(() => tool.calculate({ solveFor: 4, voltage: 12, current: 1 }), /Choose/);
});

test('power and RC reject unsupported modes, overflows and nonphysical time constants', () => {
  const power = byName('power');
  assert.throws(() => power.calculate({ mode: 4, voltage: 0, current: 1 }), /Choose/);
  assert.throws(() => power.calculate({ mode: 0, voltage: 1e308, current: 100 }), /range/);
  const rc = byName('rc-time-constant');
  assert.throws(() => rc.calculate({ resistance: -1, capacitance: 1 }), /Resistance/);
  assert.throws(() => rc.calculate({ resistance: 1, capacitance: 0 }), /Capacitance/);
  assert.throws(() => rc.calculate({ resistance: 1e-250, capacitance: 1e-125 }), /range/);
});

test('divider constraints reject bad targets, loads and tolerances without clamping', () => {
  const divider = byName('voltage-divider');
  const values = { mode: 0, inputVoltage: 10, targetVoltage: 5, targetCurrentMa: 1,
    resistorTolerance: 2, supplyTolerance: 5, loadEnabled: 1, loadKohm: 100 };
  assert.throws(() => divider.calculate({ ...values, targetVoltage: 10 }), /Target voltage/);
  assert.throws(() => divider.calculate({ ...values, loadKohm: 0 }), /Load resistance/);
  assert.throws(() => divider.calculate({ ...values, supplyTolerance: 51 }), /Tolerances/);
  assert.throws(() => divider.calculate({ ...values, mode: 1, r1Kohm: 10, r2Kohm: -1 }), /r2Ohm/);
});

test('resistor networks require all listed components and support every size from two to ten', () => {
  for (const name of ['series-resistor', 'parallel-resistor']) {
    const tool = byName(name);
    for (let count = 2; count <= 10; count++) {
      const parts = Object.fromEntries(Array.from({ length: count }, (_, i) => ['r' + (i + 1), 120]));
      const result = tool.calculate({ count, ...parts });
      assert.equal(result.outputs[0].numericValue, name === 'series-resistor' ? 120 * count : 120 / count);
      assert.throws(() => tool.calculate({ count, ...parts, ['r' + count]: 0 }), /greater than zero/);
    }
    for (const count of [1, 2.5, 11]) {
      assert.throws(() => tool.calculate({ count, r1: 1, r2: 2 }), /2 to 10/);
    }
    assert.throws(() => tool.calculate({ count: 3, r1: 100, r2: 200 }), /R3/);
  }
});
