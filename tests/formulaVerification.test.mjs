import assert from 'node:assert/strict';
import test from 'node:test';
import { disciplineEngineeringTools } from '../src/data/disciplineCalculators.ts';
import { engineeringToolDefinitions } from '../src/data/professionalCalculators.ts';
import { formulaFixtures } from '../src/data/formulaFixtures.ts';
import { getFormulaVerification, verifyFormula } from '../src/data/formulaVerification.ts';
import { calculateFormulaRun } from '../src/lib/formulaRuns.ts';
import { compareOutputs, outputChange } from '../src/lib/scenarioComparison.ts';
import { formatEngineering } from '../src/lib/engineeringCalculations.ts';

const tools = [...disciplineEngineeringTools, ...engineeringToolDefinitions];

test('each shared formula has one independently versioned reference record', () => {
  assert.equal(tools.length, 36);
  assert.deepEqual(tools.map((tool) => tool.slug).sort(), formulaFixtures.map((fixture) => fixture.slug).sort());
  assert.equal(getFormulaVerification('unknown-calculator'), undefined);
});

// Change a single condition from the first passing example, or set a deliberately
// contradictory pair. Rejections never contribute to the public numerical count.
const invalidCases = {
  'ohms-law-calculator': [{ solveFor: 1, voltage: 5, resistance: 0 }, /nonzero/],
  'power-calculator': [{ mode: 2, resistance: 0 }, /nonzero/],
  'rc-time-constant-calculator': [{ capacitance: 0 }, /Capacitance/],
  'series-resistor-calculator': [{ r2: -1 }, /R2/],
  'parallel-resistor-calculator': [{ r1: 0 }, /R1/],
  'voltage-divider-calculator': [{ resistorTolerance: -1 }, /Tolerances/],
  'simply-supported-beam-calculator': [{ secondMomentM4: 0 }, /secondMomentM4/],
  'gear-train-calculator': [{ teeth1: 0 }, /pinion teeth/i],
  'shaft-torsion-calculator': [{ diameterMm: 0 }, /diameterMm/],
  'helical-spring-calculator': [{ meanDiameterMm: 3 }, /larger than the wire diameter/],
  'manning-flow-calculator': [{ roughnessN: 0 }, /roughnessN/],
  'euler-buckling-calculator': [{ kFactor: 1.5 }, /effective-length factor/i],
  'rational-runoff-calculator': [{ runoffCoefficient: 1.01 }, /runoff coefficient/i],
  'section-modulus-calculator': [{ heightM: 0 }, /heightM/],
  'ideal-gas-calculator': [{ temperatureK: 0 }, /temperatureK/],
  'bernoulli-calculator': [{ pressure2Pa: 200000 }, /imaginary/],
  'darcy-weisbach-calculator': [{ diameterM: 0 }, /diameterM/],
  'carnot-efficiency-calculator': [{ coldTemperatureC: -273.15 }, /absolute zero/],
  'lmtd-heat-exchanger-calculator': [{ deltaT2K: 0 }, /deltaT2K/],
  'reynolds-number-calculator': [{ dynamicViscosityPaS: 0 }, /dynamicViscosityPaS/],
  'solution-dilution-calculator': [{ concentration2: 0 }, /concentration2/],
  'thermal-expansion-calculator': [{ lengthM: -1 }, /lengthM/],
  'stress-strain-calculator': [{ elongationM: 0 }, /elongationM/],
  'pump-power-calculator': [{ efficiencyPercent: 101 }, /efficiencyPercent/],
  'principal-stress-calculator': [{ tauXyPa: NaN }, /tauXyPa/],
  'convection-heat-transfer-calculator': [{ areaM2: -1 }, /areaM2/],
  'led-resistor-designer': [{ supplyVoltage: 6 }, /total LED forward voltage/],
  'pcb-trace-voltage-drop-calculator': [{ thicknessUm: 0 }, /thicknessUm/],
  'series-rlc-resonance-calculator': [{ resistanceOhm: 0 }, /resistanceOhm/],
  'three-phase-power-calculator': [{ powerFactor: 1.01 }, /power factor/i],
  'battery-runtime-calculator': [{ usablePercent: 0 }, /usable capacity/i],
  'adc-resolution-calculator': [{ inputVoltage: 4.1 }, /reference voltage/],
  'rc-low-pass-filter-designer': [{ capacitanceNf: 0 }, /capacitanceNf/],
  'dc-wire-voltage-drop-designer': [{ maxDropPercent: 100 }, /maximum voltage drop/i],
  'regulator-thermal-designer': [{ topologyCode: 1, buckEfficiencyPercent: 100 }, /buck efficiency/i],
  'op-amp-gain-checker': [{ outputSwingLowVoltage: 4.9 }, /output swing range/],
};

for (const tool of tools) {
  test(`rejects an invalid input for ${tool.slug}`, () => {
    const [changes, reason] = invalidCases[tool.slug];
    const reference = formulaFixtures.find((record) => record.slug === tool.slug);
    const inputs = { ...reference.cases[0].inputs, ...changes };
    assert.throws(() => tool.calculate(inputs), reason);
  });

  test(`reference outputs and quantities for ${tool.slug}`, () => {
    const result = getFormulaVerification(tool.slug);
    assert.ok(result, 'All outputs must match the independent reference at the deployed equation and rule versions');
    assert.match(result.sourceUrl, /^https:\/\//);
    assert.ok(result.source && result.limits && result.checkedOn);
    assert.ok(tool.fields.every((field) => field.id && field.quantityKind));
    assert.equal(new Set(tool.fields.map((field) => field.id)).size, tool.fields.length);
    const cases = result.cases;
    assert.ok(cases.length >= 3, 'A single example cannot establish the behaviour at other inputs');
    assert.equal(new Set(cases.map((c) => c.name)).size, cases.length);
    const vectors = cases.map(({ inputs }) => JSON.stringify(tool.fields.map(({ id }) => inputs[id])));
    assert.equal(new Set(vectors).size, cases.length, 'Examples need distinct inputs');
    for (const { id, options } of tool.fields) {
      if (!options) continue;
      assert.deepEqual(new Set(cases.map((c) => c.inputs[id])), new Set(options.map((o) => o.value)), id);
    }
    for (const fixture of cases) {
      // Replay through the same string inputs a visitor opens from /verification.
      const params = new URLSearchParams(fixture.inputs);
      const run = calculateFormulaRun(tool, Object.fromEntries(params));
      assert.deepEqual(run.outputs, fixture.outputs, fixture.name);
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

test('a sign error confined to one operating mode suppresses verification', () => {
  const tool = tools.find((item) => item.slug === 'op-amp-gain-checker');
  const reference = formulaFixtures.find((item) => item.slug === tool.slug);
  const wrongSign = (inputs) => {
    const result = tool.calculate(inputs);
    const gain = result.outputs.find((output) => output.id === 'signalGain');
    gain.numericValue = Math.abs(gain.numericValue);
    return result;
  };
  assert.equal(verifyFormula({ ...tool, calculate: wrongSign }, reference), undefined);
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
