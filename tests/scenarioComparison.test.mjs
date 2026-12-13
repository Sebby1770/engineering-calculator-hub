import assert from 'node:assert/strict';
import test from 'node:test';
import { compareOutputs, outputChange } from '../src/lib/scenarioComparison.ts';
import { calculateSolutionDilution, calculateSimplySupportedBeam } from '../src/lib/disciplineCalculations.ts';

test('doubling the applied load compares beam results in each output unit', () => {
  const inputs = { loadN: 1000, lengthM: 2, youngsModulusGpa: 200, secondMomentM4: 0.00001, centroidDistanceM: 0.05 };
  const baseline = calculateSimplySupportedBeam(inputs);
  const current = calculateSimplySupportedBeam({ ...inputs, loadN: 2000 });
  const rows = compareOutputs(baseline.outputs, current.outputs);
  const moment = rows.find((row) => row.label === 'Maximum moment');
  assert.equal(moment.unit, 'N·m');
  assert.equal(outputChange(moment), 500);
  assert.ok(rows.some((row) => row.unit === 'mm'));
  assert.ok(rows.some((row) => row.unit === 'm'));
});

test('switching the dilution solve target pairs each physical quantity once', () => {
  const inputs = { solveCode: 3, concentration1: 2, volume1: 0.25, concentration2: 0.5, volume2: 1 };
  const baseline = calculateSolutionDilution(inputs);
  const current = calculateSolutionDilution({ ...inputs, solveCode: 2, volume2: 2 });
  const rows = compareOutputs(baseline.outputs, current.outputs);
  assert.equal(rows.length, 4);
  assert.equal(outputChange(rows.find((row) => row.label === 'V2')), 1);
  assert.equal(outputChange(rows.find((row) => row.label === 'C2')), -0.25);
});

test('a missing output or changed unit has no arithmetic difference', () => {
  const rows = compareOutputs([{ label: 'Power', value: '1000', unit: 'W' }], [{ label: 'Power', value: 1, unit: 'kW' }]);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(outputChange), [null, null]);
  assert.equal(outputChange({ label: 'Limit', current: '—', baseline: '10' }), null);
});

test('differences support zero, negative and exponential values', () => {
  assert.equal(outputChange({ label: 'Torque', baseline: 0, current: -3 }), -3);
  assert.equal(outputChange({ label: 'Displacement', baseline: '-1e-6', current: '2e-6' }), 3e-6);
  assert.equal(outputChange({ label: 'Pressure', baseline: '1.0', current: '1' }), 0);
});

test('codes, ranges and statuses compare as labels', () => {
  for (const [before, after] of [['0x800', '0x801'], ['1 to 4', '2 to 5'], ['Laminar', 'Turbulent']]) {
    assert.equal(outputChange({ label: 'Value', baseline: before, current: after }), 'Changed');
    assert.equal(outputChange({ label: 'Value', baseline: before, current: before }), 'Same');
  }
});
