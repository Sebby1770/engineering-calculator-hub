import assert from 'node:assert/strict';
import test from 'node:test';
import { disciplineEngineeringTools } from '../src/data/disciplineCalculators.ts';
import { engineeringToolDefinitions } from '../src/data/professionalCalculators.ts';
import { formulaFixtures } from '../src/data/formulaFixtures.ts';
import { getFormulaVerification, verifyFormula } from '../src/data/formulaVerification.ts';
import { compareOutputs, outputChange } from '../src/lib/scenarioComparison.ts';
import { formatEngineering } from '../src/lib/engineeringCalculations.ts';

const tools = [...disciplineEngineeringTools, ...engineeringToolDefinitions];

test('each shared formula has one independently versioned reference record', () => {
  assert.equal(tools.length, 30);
  assert.deepEqual(tools.map((tool) => tool.slug).sort(), formulaFixtures.map((fixture) => fixture.slug).sort());
  assert.equal(getFormulaVerification('unknown-calculator'), undefined);
});

for (const tool of tools) {
  test(`reference outputs and quantities for ${tool.slug}`, () => {
    const result = getFormulaVerification(tool.slug);
    assert.ok(result, 'All outputs must match the independent reference at the deployed equation and rule versions');
    assert.match(result.sourceUrl, /^https:\/\//);
    assert.ok(result.source && result.limits && result.checkedOn);
    assert.ok(tool.fields.every((field) => field.id && field.quantityKind));
    assert.equal(new Set(tool.fields.map((field) => field.id)).size, tool.fields.length);
    for (const fixture of result.cases) {
      assert.ok(fixture.tolerance <= 1e-9);
      for (const output of fixture.outputs) {
        assert.match(output.id, /^[a-z][A-Za-z0-9]*$/);
        if (typeof fixture.expected[output.id] === 'number') {
          assert.equal(output.value, formatEngineering(output.numericValue));
        }
      }
    }
  });
}

test('a changed equation, rule, raw conversion factor or incomplete reference suppresses verification', () => {
  const beam = tools.find((tool) => tool.slug === 'simply-supported-beam-calculator');
  const reference = formulaFixtures.find((record) => record.slug === beam.slug);
  for (const key of ['equationVersion', 'ruleVersion']) {
    assert.equal(verifyFormula({ ...beam, [key]: '2.0.0' }, reference), undefined);
  }
  assert.equal(verifyFormula(beam, { ...reference, cases: [] }), undefined);
  assert.equal(verifyFormula(beam, { ...reference, units: { ...reference.units, deflectionMm: 'm' } }), undefined);
  const badConversion = (inputs) => {
    const result = beam.calculate(inputs);
    result.outputs.find((output) => output.id === 'deflectionMm').numericValue *= 1000;
    return result;
  };
  assert.equal(verifyFormula({ ...beam, calculate: badConversion }, reference), undefined);
});

test('a 10 to 20 kN beam comparison subtracts unrounded millimetres even after a relabel', () => {
  const [baseline, candidate] = getFormulaVerification('simply-supported-beam-calculator').cases;
  const renamed = candidate.outputs.map((output) => ({ ...output, label: `New ${output.label}` })).reverse();
  const row = compareOutputs(baseline.outputs, renamed).find((output) => output.id === 'deflectionMm');
  assert.equal(row.baseline, '8.3333');
  assert.equal(row.current, '16.667');
  assert.equal(formatEngineering(Number(row.current) - Number(row.baseline)), '8.3337');
  assert.equal(formatEngineering(outputChange(row)), '8.3333');
});

test('an identical displayed number can hide a nonzero change, and incompatible quantities stay separate', () => {
  const first = { id: 'energy', quantityKind: 'energy', value: '10', numericValue: 10, unit: 'N·m', label: 'Work' };
  const second = { ...first, numericValue: 10.0000002 };
  assert.ok(outputChange(compareOutputs([first], [second])[0]) > 0);
  assert.deepEqual(compareOutputs([first], [{ ...second, quantityKind: 'torque' }]).map(outputChange), [null, null]);
  assert.deepEqual(compareOutputs([first], [{ ...second, id: 'other' }]).map(outputChange), [null, null]);
  assert.equal(outputChange(compareOutputs([first], [{ ...second, numericValue: undefined }])[0]), null);
});
