import assert from 'node:assert/strict';
import test from 'node:test';
import { comparableCalculators, compareCalculations } from '../src/lib/calculationComparison.ts';

const baseline = {
  id: 'a', calculatorSlug: 'beam', calculatorTitle: 'Beam', result: '80', formula: 'F × L',
  note: '', createdAt: '2026-01-01T12:00:00.000Z',
  inputs: [
    { id: 'load', label: 'Load', value: '40', unit: 'N' },
    { id: 'span', label: 'Span', value: '2', unit: 'm' },
  ],
  outputs: [{ label: 'Moment', value: '80', unit: 'Nm' }],
  steps: [{ label: 'Solve', value: 'a' }, { label: 'Solve', value: 'b' }],
};
const candidate = {
  ...baseline, id: 'b', result: '160', createdAt: '2026-01-01T13:00:00.000Z',
  inputs: [
    { id: 'span', label: 'Length', value: '2', unit: 'mm' },
    { id: 'load', label: 'Load', value: '40', unit: 'N' },
    { id: 'factor', label: 'Safety factor', value: '1.5' },
  ],
  outputs: [], warning: 'Check design load', steps: [{ label: 'Solve', value: 'a' }],
};

test('compares only distinct runs of the same calculator', () => {
  assert.equal(compareCalculations(baseline, { ...baseline }), null);
  assert.equal(compareCalculations(baseline, { ...candidate, calculatorSlug: 'fluid' }), null);
});

test('uses input IDs, includes units, and distinguishes reordered, repeated and missing fields', () => {
  const { rows, unavailable } = compareCalculations(baseline, candidate);
  assert.deepEqual(unavailable, []);
  const row = label => rows.find(item => item.label === label);
  assert.deepEqual(row('Span → Length'), {
    group: 'Input', label: 'Span → Length', before: '2 m', after: '2 mm', status: 'changed',
  });
  assert.equal(row('Load').status, 'unchanged');
  assert.equal(row('Safety factor').status, 'added');
  assert.deepEqual(row('Moment'), { group: 'Output', label: 'Moment', before: '80 Nm', after: null, status: 'removed' });
  assert.equal(row('Design warning').status, 'added');
  assert.equal(row('Result').status, 'changed');
  assert.deepEqual(rows.filter(item => item.label === 'Solve').map(item => item.status), ['unchanged', 'removed']);
  const reversed = compareCalculations(candidate, baseline);
  assert.equal(reversed.rows.find(item => item.label === 'Moment').status, 'added');
  assert.equal(reversed.rows.find(item => item.label === 'Safety factor').status, 'removed');
});

test('legacy summary-only captures do not mislabel uncaptured fields as changes', () => {
  const legacy = { ...baseline, inputs: undefined, outputs: undefined, steps: undefined };
  const result = compareCalculations(legacy, candidate);
  assert.deepEqual(result.unavailable, ['inputs', 'outputs', 'worked steps']);
  assert.ok(result.rows.every(row => row.group === 'Calculation'));
  assert.equal(result.rows.find(row => row.label === 'Formula').status, 'unchanged');
});

test('captures with identical displayed options distinguish different saved selection values', () => {
  const input = { id: 'mode', label: 'Mode', value: 'Design', reopenValue: '2' };
  const result = compareCalculations({ ...baseline, inputs: [input] }, { ...candidate, inputs: [{ ...input, reopenValue: '3' }] });
  const mode = result.rows.find(row => row.group === 'Input');
  assert.deepEqual([mode.before, mode.after, mode.status], ['Design (2)', 'Design (3)', 'changed']);
});

test('limits choices to comparable runs and orders each group newest first without mutating the project', () => {
  const entries = [baseline, { ...baseline, calculatorSlug: 'led' }, candidate];
  const groups = comparableCalculators(entries);
  assert.deepEqual([...groups.keys()], ['beam']);
  assert.deepEqual(groups.get('beam').map(entry => entry.id), ['b', 'a']);
  assert.equal(entries[0], baseline);
  assert.equal(comparableCalculators([baseline, { ...baseline }]).size, 0);
});
