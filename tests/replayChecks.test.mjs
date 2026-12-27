import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formulaFixtures } from '../src/data/formulaFixtures.ts';
import { disciplineEngineeringTools } from '../src/data/disciplineCalculators.ts';
import { engineeringToolDefinitions } from '../src/data/professionalCalculators.ts';
import { replayFormula, runReplayChecks } from '../src/lib/replayChecks.ts';

const tools = [...disciplineEngineeringTools, ...engineeringToolDefinitions];
const ref = formulaFixtures[0];
const beam = tools.find((tool) => tool.slug === ref.slug);
const replay = (tool, reference = ref) => replayFormula(tool, reference, 'Beam');

test('all formula cases and thirteen fixed planner examples run on demand with raw evidence', () => {
  const result = runReplayChecks({ [ref.slug]: 'Beam' });
  assert.equal(result.formulaCount, 122);
  assert.equal(result.plannerCount, 13);
  assert.equal(result.matched, 135);
  assert.equal(result.checks.length, 135);
  assert.equal(new Set(result.checks.map((c) => c.slug + '-' + c.sample)).size, 135);
  assert.equal(result.checks[0].name, 'Beam');
  assert.equal(new Set(result.checks.filter((c) => c.kind === 'formula').map((c) => c.slug)).size, 36);
  for (const check of JSON.parse(JSON.stringify(result)).checks) {
    assert.ok(check.matched && check.readings.length > 0);
    assert.equal(check.measuredVersion, check.expectedVersion);
    assert.ok(check.inputs && Object.keys(check.inputs).length);
    for (const m of check.readings) {
      assert.equal(m.measuredUnit, m.unit);
      if (typeof m.expected === 'number') {
        assert.ok(Number.isFinite(m.measured));
        assert.ok(Math.abs(m.measured - m.expected) <= Math.abs(m.expected) * check.relativeTolerance);
      } else assert.equal(m.measured, m.expected);
    }
  }
  assert.equal(result.checks[0].readings[0].measured, 0.008333333333333333);
});

test('six shortfalls and one at-limit case are expected outcomes across five planners', () => {
  const planners = runReplayChecks({}).checks.filter((c) => c.kind === 'planner');
  assert.equal(planners.filter((c) => c.expectedStatus === 'fail').length, 6);
  assert.equal(planners.filter((c) => c.expectedStatus === 'limit').length, 1);
  for (const slug of ['capacity', 'facility', 'battery', 'sensor', 'beam']) {
    const cases = planners.filter((c) => c.slug === slug);
    for (const state of ['pass', 'fail']) {
      const check = cases.find((c) => c.expectedStatus === state);
      assert.ok(check.matched);
      assert.equal(check.measuredStatus, state);
      assert.equal(
        check.readings.some((m) => m.measured < 0),
        state === 'fail',
      );
    }
  }
  const limit = planners.find((c) => c.expectedStatus === 'limit');
  assert.equal(limit.readings[0].expected, 0);
  assert.equal(limit.readings[0].measured, 0);
  const cable = planners.find((c) => c.sample.includes('Long cable'));
  assert.ok(cable.readings[0].measured > 44);
  assert.ok(cable.readings[1].measured < 0);
});

test('a numerical or units mismatch retains the faulty output and does not mask other samples', () => {
  for (const change of [(out) => (out.numericValue += 1), (out) => (out.unit = 'mm')]) {
    const cases = replay({
      ...beam,
      calculate(inputs) {
        const r = beam.calculate(inputs);
        if (inputs.loadN === 10000 && inputs.lengthM === 4) change(r.outputs[0]);
        return r;
      },
    });
    assert.deepEqual(
      cases.map((c) => c.matched),
      [false, true, true],
    );
    const row = cases[0].readings[0];
    assert.ok(row.measured !== row.expected || row.measuredUnit !== row.unit);
    assert.match(cases[0].issue, /output/);
  }
});

test('missing definitions, stale versions, missing inputs and exceptions stay visible', () => {
  for (const checks of [
    replay(undefined),
    replay({ ...beam, ruleVersion: 'later' }),
    replay({
      ...beam,
      calculate() {
        throw new Error('unavailable');
      },
    }),
    replay(beam, { ...ref, cases: ref.cases.map((c) => ({ ...c, inputs: {} })) }),
  ]) {
    assert.equal(checks.length, ref.cases.length);
    for (const check of checks) {
      assert.ok(!check.matched && check.issue);
      assert.equal(check.readings[0].measured, null);
    }
  }
});

test('text and numeric zero require exact matches', () => {
  for (const expected of [0, 'Within limits']) {
    const tool = {
      ...beam,
      calculate() {
        return {
          outputs: [
            {
              id: 'only',
              label: 'Only',
              quantityKind: 'number',
              unit: 'V',
              ...(expected === 0 ? { numericValue: 1e-20, value: '0' } : { value: 'within limits' }),
            },
          ],
        };
      },
    };
    const [check] = replay(tool, {
      ...ref,
      units: { only: 'V' },
      cases: [{ ...ref.cases[0], expected: { only: expected } }],
    });
    assert.equal(check.matched, false);
    assert.notEqual(check.readings[0].measured, expected);
  }
});
