import { disciplineEngineeringTools } from '../data/disciplineCalculators.ts';
import {
  engineeringToolDefinitions,
  type EngineeringToolDefinition,
} from '../data/professionalCalculators.ts';
import { formulaFixtures, type FormulaReference } from '../data/formulaFixtures.ts';
import { verifyFormula } from '../data/formulaVerification.ts';
import type { EngineeringOutput } from './engineeringCalculations.ts';
import { evaluateRow, exampleRow, ROW_MODEL_VERSION, type CapacityStatus } from './rowCapacity.ts';
import { withCount } from './rowPlanning.ts';
import { evaluateFacility, exampleFacility, FACILITY_MODEL_VERSION } from './facility.ts';
import { evaluateMission, missions, MISSION_MODEL_VERSION } from './batteryMission.ts';
import { BEAM_VERSION, evaluateBeam, exampleBeam, type BeamPlan } from './beamPlan.ts';
import { evaluateSensor, exampleSensor, SENSOR_VERSION } from './sensorPlan.ts';

type Reading = {
  label: string;
  id: string;
  expected: number | string | null;
  measured: number | string | null;
  unit: string;
  measuredUnit: string;
};
export type ReplayCheck = {
  kind: 'formula' | 'planner';
  slug: string;
  name: string;
  sample: string;
  matched: boolean;
  inputs: unknown;
  expectedVersion: string;
  measuredVersion: string;
  relativeTolerance: number;
  readings: Reading[];
  expectedStatus?: CapacityStatus;
  measuredStatus?: CapacityStatus;
  issue?: string;
};

// Run each fixture independently so one failing example cannot erase the
// measurements for the rest. Keep verifyFormula as the sole acceptance test.
export function replayFormula(
  tool: EngineeringToolDefinition | undefined,
  ref: FormulaReference,
  name: string,
): ReplayCheck[] {
  const expectedVersion = 'Equation ' + ref.equationVersion + ' · Rules ' + ref.ruleVersion;
  const measuredVersion = tool
    ? 'Equation ' + tool.equationVersion + ' · Rules ' + tool.ruleVersion
    : 'Missing';
  return ref.cases.map((sample) => {
    let outputs: EngineeringOutput[] = [];
    const run =
      tool &&
      verifyFormula(
        {
          ...tool,
          calculate(values) {
            const measured = tool.calculate(values);
            outputs = measured.outputs;
            return measured;
          },
        },
        { ...ref, cases: [sample] },
      );
    const ids = new Set([...Object.keys(sample.expected), ...outputs.map((o) => o.id)]);
    const readings = [...ids].map((id) => {
      const output = outputs.find((o) => o.id === id);
      return {
        id,
        label: output?.label ?? id,
        unit: ref.units[id] ?? '',
        measuredUnit: output?.unit ?? '',
        expected: sample.expected[id] ?? null,
        measured: output?.numericValue ?? output?.value ?? null,
      };
    });
    const issue = run
      ? undefined
      : !tool
        ? 'Missing calculator.'
        : expectedVersion !== measuredVersion
          ? 'Equation or rule version changed.'
          : outputs.length
            ? 'Check the output identifiers, units and values.'
            : 'Could not evaluate these inputs.';
    return {
      kind: 'formula',
      slug: ref.slug,
      name,
      sample: sample.name,
      inputs: sample.inputs,
      expectedVersion,
      measuredVersion,
      relativeTolerance: sample.tolerance,
      matched: !!run,
      readings,
      issue,
    };
  });
}

type PlannerFixture = {
  slug: string;
  name: string;
  sample: string;
  inputs: unknown;
  expectedVersion: string;
  measuredVersion: string;
  expectedStatus: CapacityStatus;
  expected: [string, string, number][];
  run: () => { status: CapacityStatus; values: number[] };
};

function replayPlanner({ expected, run, ...fixture }: PlannerFixture): ReplayCheck {
  const relativeTolerance = 1e-10;
  let result;
  try {
    result = run();
  } catch {
    result = { status: 'invalid' as const, values: [] };
  }
  const readings = expected.map(([label, unit, expectedValue], i) => ({
    label,
    id: label,
    unit,
    measuredUnit: unit,
    expected: expectedValue,
    measured: result.values[i] ?? null,
  }));
  const sameVersion = fixture.expectedVersion === fixture.measuredVersion;
  const matched =
    sameVersion &&
    result.status === fixture.expectedStatus &&
    readings.length === result.values.length &&
    readings.every(
      ({ expected, measured }) =>
        Number.isFinite(measured) && Math.abs(expected - measured) <= relativeTolerance * Math.abs(expected),
    );
  return {
    ...fixture,
    kind: 'planner',
    readings,
    relativeTolerance,
    matched,
    measuredStatus: result.status,
    issue: matched
      ? undefined
      : sameVersion
        ? 'Check the design outcome and unrounded margins.'
        : 'Planner version changed.',
  };
}

function plannerFixtures(): PlannerFixture[] {
  const fixtures: PlannerFixture[] = [];
  // 480 + 30n kW. Air sees 25%, water sees 85% divided by 41.8 kJ/kg.
  for (const [count, status, air, water] of [
    [3, 'pass', 7.5, 0.9090909090909091],
    [4, 'limit', 0, 0.29904306220095694],
    [5, 'fail', -7.5, -0.3110047846889952],
  ] as const) {
    const inputs = withCount(exampleRow(), count);
    fixtures.push({
      slug: 'capacity',
      name: 'Rack capacity',
      sample: count + ' rack upgrades',
      inputs,
      expectedVersion: '1.0.0',
      measuredVersion: ROW_MODEL_VERSION,
      expectedStatus: status,
      expected: [
        ['Air margin', 'kW', air],
        ['Water margin', 'kg/s', water],
      ],
      run: () => {
        const r = evaluateRow(inputs);
        return { status: r.status, values: [r.air.margin, r.water.margin] };
      },
    });
  }
  for (const contingency of [false, true]) {
    const inputs = { ...exampleFacility(), contingency };
    fixtures.push({
      slug: 'facility',
      name: 'Facility capacity',
      sample: contingency ? 'One module offline' : 'All modules online',
      inputs,
      expectedVersion: '1.0.0',
      measuredVersion: FACILITY_MODEL_VERSION,
      expectedStatus: contingency ? 'fail' : 'pass',
      expected: [['Power margin', 'kW', contingency ? -10 : 840]],
      run: () => {
        const r = evaluateFacility(inputs);
        return { status: r.status, values: [r.shared.find((check) => check.kind === 'power')!.margin] };
      },
    });
  }
  // Fixed reference totals from 408 Wh usable at 92% efficiency. The long
  // cable uses the higher-voltage solution of V(24 − V) = 0.14 P / 0.92.
  for (const [cycles, wire, energy] of [
    [4, false, 65.97101449275362],
    [5, false, -19.53623188405797],
    [4, true, 44.29320647492542],
  ] as const) {
    const inputs = { ...missions[wire ? 3 : 0], cycles };
    const expected: PlannerFixture['expected'] = [['Energy margin', 'Wh', energy]];
    if (wire) expected.push(['Converter margin', 'V', -0.23760542560960833]);
    fixtures.push({
      slug: 'battery',
      name: 'Battery mission',
      sample: wire ? 'Long cable on the climb' : cycles + ' survey rounds',
      inputs,
      expectedVersion: '1.1.0',
      measuredVersion: MISSION_MODEL_VERSION,
      expectedStatus: wire || cycles === 5 ? 'fail' : 'pass',
      expected,
      run: () => {
        const r = evaluateMission(inputs);
        if (r.status === 'invalid') return { status: r.status, values: [] };
        return { status: r.status, values: r.supply ? [r.marginWh, r.supply.marginV] : [r.marginWh] };
      },
    });
  }
  for (const [maxV, rail] of [
    [4.5, 0.3181256422763914],
    [6, -0.5697095610561625],
  ] as const) {
    const inputs = { ...exampleSensor(), maxV };
    fixtures.push({
      slug: 'sensor',
      name: 'Sensor signal chain',
      sample: maxV + ' V peak sensor output',
      inputs,
      expectedVersion: '1.0.0',
      measuredVersion: SENSOR_VERSION,
      expectedStatus: maxV === 6 ? 'fail' : 'pass',
      expected: [['ADC rail margin', 'V', rail]],
      run: () => {
        const r = evaluateSensor(inputs);
        return { status: r.status, values: r.status === 'invalid' ? [] : [r.railMarginV] };
      },
    });
  }
  // Reference cases for L = 4 m, b = 60 mm and E = 200 GPa. Expected
  // values use PL³/48EI, 5wL⁴/384EI and PL³/3EI respectively.
  const section: BeamPlan = { ...exampleBeam(), depthMm: 100 };
  const beams: [string, BeamPlan, number, number, number, number][] = [
    ['Centre load · 10 kN', section, 5, 10, 100, 40 / 3],
    [
      'Uniform load · 2.5 kN/m',
      { ...section, points: [], distributed: [{ startM: 0, endM: 4, knPerM: 2.5 }] },
      5,
      5,
      50,
      25 / 3,
    ],
    [
      'Cantilever tip · 1 kN',
      { ...section, support: 'cantilever', depthMm: 160, points: [{ atM: 4, loadKn: 1 }] },
      1,
      4,
      15.625,
      125 / 24,
    ],
  ];
  for (const [sample, inputs, left, moment, stress, deflection] of beams) {
    fixtures.push({
      slug: 'beam',
      name: 'Beam planner',
      sample,
      inputs,
      expectedVersion: '1.0.0',
      measuredVersion: BEAM_VERSION,
      expectedStatus: deflection > 100 / 9 ? 'fail' : 'pass',
      expected: [
        ['Left reaction', 'kN', left],
        ['Peak moment magnitude', 'kN·m', moment],
        ['Bending stress', 'MPa', stress],
        ['Peak displacement magnitude', 'mm', deflection],
        ['Deflection margin', 'mm', 100 / 9 - deflection],
      ],
      run: () => {
        const r = evaluateBeam(inputs);
        return {
          status: r.status,
          values:
            r.status === 'invalid'
              ? []
              : [
                  r.leftKn,
                  Math.abs(r.peakMoment.value),
                  r.stressMpa,
                  Math.abs(r.peakDeflection.value),
                  r.limitMm - Math.abs(r.peakDeflection.value),
                ],
        };
      },
    });
  }
  return fixtures;
}

export function runReplayChecks(titles: Record<string, string>) {
  const tools = [...disciplineEngineeringTools, ...engineeringToolDefinitions];
  const formulas = formulaFixtures.flatMap((ref) =>
    replayFormula(
      tools.find((tool) => tool.slug === ref.slug),
      ref,
      titles[ref.slug] ?? ref.slug,
    ),
  );
  const planners = plannerFixtures().map(replayPlanner);
  const checks = [...formulas, ...planners];
  return {
    format: 'engcalc.reference-replay.v1',
    createdAt: new Date().toISOString(),
    formulaCount: formulas.length,
    plannerCount: planners.length,
    matched: checks.filter((check) => check.matched).length,
    scope:
      'Fixed examples only. Expected over-limit designs count as matches when the status and margins agree. No independent validation or certification is implied.',
    checks,
  };
}
