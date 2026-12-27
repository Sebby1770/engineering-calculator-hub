import { Decimal } from 'decimal.js';
import { decodeRow, encodeRow, exampleRow, type RowPlan } from './rowCapacity.ts';
import { withCount, selectedCount } from './rowPlanning.ts';
import { decodeMission, encodeMission, missions, type BatteryMission } from './batteryMission.ts';
import {
  fixedRackStudy,
  decodeFacility,
  encodeFacility,
  exampleFacility,
  type FacilityPlan,
} from './facility.ts';
import {
  decodeSensor,
  encodeSensor,
  sensorExamples,
  fieldKeys,
  sensorFields,
  type SensorPlan,
} from './sensorPlan.ts';
import { decodeBeam, encodeBeam, exampleBeam, resizeBeam, type BeamPlan } from './beamPlan.ts';
import { beam, row, facilityChecks, battery, sensor, type Scenario } from './planChecks.ts';
import type { LabSource } from './labTransfer.ts';
import type { PlanKind } from './savedPlans.ts';

export type Range = { key: string; start: number; step: number; count: number };
export type Axis = {
  key: string;
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  whole: boolean;
  initial: Range;
};
export type Model = {
  source: LabSource;
  name: string;
  baseline: Scenario;
  axes: Axis[];
  focus: string;
  note: string;
  run: (xKey: string, x: number, yKey: string, y: number) => Scenario;
  encode: (xKey: string, x: number, yKey: string, y: number) => string;
  original: () => string;
};
type Variable<P> = Axis & { set: (p: P, v: number) => P };
export const examples: { kind: PlanKind; label: string }[] = [
  { kind: 'battery', label: 'Rover cable' },
  { kind: 'beam', label: 'Beam section' },
  { kind: 'sensor', label: 'Sensor filter' },
  { kind: 'capacity', label: 'Rack upgrades' },
  { kind: 'facility', label: 'Power outage' },
];
export function exampleSource(kind: PlanKind): LabSource {
  const text = {
    capacity: () => encodeRow(exampleRow(), []),
    facility: () => encodeFacility(exampleFacility(), []),
    battery: () => encodeMission(missions[3]),
    beam: () => encodeBeam(exampleBeam()),
    sensor: () => encodeSensor(sensorExamples[1]),
  }[kind]();
  return { kind, text, caseIndex: 0 };
}

function variable<P>(
  key: string,
  label: string,
  unit: string,
  value: number,
  set: (p: P, v: number) => P,
  min = 0,
  max = 1e12,
  increment?: number,
  count = 11,
  whole = false,
): Variable<P> {
  const rough = Math.abs(value || 1) / 10;
  const scale = 10 ** Math.floor(Math.log10(rough));
  const step =
    increment ??
    (whole ? 1 : Number((scale * (rough / scale < 2 ? 1 : rough / scale < 5 ? 2 : 5)).toPrecision(12)) || 1);
  // Always include the starting design when it is inside the editable range.
  const below = new Decimal(value).minus(min).div(step).floor().toNumber();
  const above = new Decimal(max).minus(value).div(step).floor().toNumber();
  const left = Math.max(0, Math.min(below, Math.max(Math.floor(count / 2), count - 1 - above)));
  const start = new Decimal(value).minus(new Decimal(step).mul(left)).toNumber();
  const initial = { key, start, step, count: Math.max(2, Math.min(count, left + above + 1)) };
  return { key, label, unit, value, min, max, whole, initial, set };
}

function build<P extends { name: string }>(
  source: LabSource,
  plan: P,
  axes: Variable<P>[],
  evaluate: (p: P) => Scenario,
  encode: (current: P, base?: P) => string,
  focus: string,
  note: string,
): Model {
  function change(xKey: string, x: number, yKey: string, y: number) {
    const a = axes.find((v) => v.key === xKey);
    const b = axes.find((v) => v.key === yKey);
    if (!a || !b || a === b) throw new Error('Choose two different inputs.');
    return b.set(a.set(plan, x), y);
  }
  return {
    source,
    name: plan.name,
    axes,
    baseline: evaluate(plan),
    note,
    focus,
    run: (...args) => evaluate(change(...args)),
    encode: (...args) => encode(change(...args), plan),
    original: () => (source.caseIndex === 0 ? source.text : encode(plan)),
  };
}

function batteryModel(source: LabSource, plan: BatteryMission) {
  const v = variable<BatteryMission>;
  const axes: Variable<BatteryMission>[] = [];
  const rounds = v(
    'cycles',
    'Rounds',
    '',
    plan.cycles,
    (p, cycles) => ({ ...p, cycles }),
    1,
    1e6,
    1,
    9,
    true,
  );
  const peak = plan.stages.reduce((acc, stage, i) => (stage.loadW > plan.stages[acc].loadW ? i : acc), 0);
  const loads = plan.stages.map((stage, i) =>
    v(
      'load' + i,
      'Stage ' + (i + 1) + ' · ' + stage.name,
      'W',
      stage.loadW,
      (p, loadW) => ({ ...p, stages: p.stages.map((s, n) => (i === n ? { ...s, loadW } : s)) }),
      0,
      1e6,
      stage.loadW === 320 ? 40 : undefined,
      9,
    ),
  );
  if (plan.supply)
    axes.push(
      v(
        'wire',
        'Wire loop',
        'mΩ',
        plan.supply.wireMohm,
        (p, wireMohm) => ({ ...p, supply: { ...p.supply!, wireMohm } }),
        0,
        1e6,
        plan.supply.wireMohm === 120 ? 20 : undefined,
      ),
    );
  else axes.push(rounds);
  axes.push(loads[peak], ...loads.filter((_, i) => i !== peak));
  if (plan.supply) axes.push(rounds);
  axes.push(
    v(
      'capacity',
      'Pack capacity',
      'Ah',
      plan.capacityAh,
      (p, capacityAh) => ({ ...p, capacityAh }),
      1e-6,
      1e6,
    ),
    v('voltage', 'Pack voltage', 'V', plan.voltageV, (p, voltageV) => ({ ...p, voltageV }), 1e-6, 1e6),
    v(
      'efficiency',
      'Efficiency',
      '%',
      plan.efficiencyPct,
      (p, efficiencyPct) => ({ ...p, efficiencyPct }),
      1e-6,
      100,
      1,
    ),
    v(
      'usable',
      'Usable capacity',
      '%',
      plan.usablePct,
      (p, usablePct) => ({ ...p, usablePct }),
      1e-6,
      100,
      1,
    ),
    v(
      'current',
      'Peak current limit',
      'A',
      plan.currentLimitA,
      (p, currentLimitA) => ({ ...p, currentLimitA }),
      1e-6,
      1e6,
    ),
  );
  return build(
    source,
    plan,
    axes,
    battery,
    encodeMission,
    plan.supply ? 'Converter input' : 'Pack energy',
    'Each point replays the entire schedule with fixed pack voltage and efficiency. Stage power is delivered to the load. Startup and temperature effects are excluded.',
  );
}

function rowModel(source: LabSource, plan: RowPlan) {
  const v = variable<RowPlan>;
  return build(
    source,
    plan,
    [
      v(
        'count',
        'Upgraded racks',
        '',
        selectedCount(plan),
        withCount,
        0,
        plan.racks.length,
        1,
        Math.min(15, plan.racks.length + 1),
        true,
      ),
      v(
        'air',
        'Air cooling',
        'kW',
        plan.airKw,
        (p, airKw) => ({ ...p, airKw }),
        0,
        1e12,
        plan.airKw === 150 ? 5 : undefined,
        9,
      ),
      v('water', 'Water flow', 'kg/s', plan.waterKgS, (p, waterKgS) => ({ ...p, waterKgS })),
      v('rise', 'Water temperature rise', 'K', plan.riseK, (p, riseK) => ({ ...p, riseK }), 1e-6),
      v(
        'low',
        'Minimum capture',
        '%',
        plan.minCapturePct,
        (p, minCapturePct) => ({ ...p, minCapturePct }),
        0,
        100,
        1,
      ),
      v(
        'high',
        'Maximum capture',
        '%',
        plan.maxCapturePct,
        (p, maxCapturePct) => ({ ...p, maxCapturePct }),
        0,
        100,
        1,
      ),
    ],
    row,
    (p, b) => encodeRow(p, b ? [b] : []),
    'Row air',
    'Upgrade counts retain selected racks first, then add others in display order. Every point checks the shared row and individual rack limits. Water and air use their own worst capture endpoints.',
  );
}

function facilityModel(source: LabSource, plan: FacilityPlan) {
  const v = variable<FacilityPlan>;
  const assess = fixedRackStudy(plan.rows);
  const axes = [
    v(
      'power',
      'Power per module',
      'kW',
      plan.power.capacity,
      (p, capacity) => ({ ...p, power: { ...p.power, capacity } }),
      1e-6,
      1e12,
      plan.power.capacity === 850 ? 50 : undefined,
    ),
    v(
      'reserve',
      'Shared reserve',
      '%',
      plan.reservePct,
      (p, reservePct) => ({ ...p, reservePct }),
      0,
      99.999999,
      1,
      9,
    ),
    v(
      'units',
      'Installed power modules',
      '',
      plan.power.units,
      (p, units) => ({ ...p, power: { ...p.power, units } }),
      1,
      64,
      1,
      9,
      true,
    ),
  ];
  for (const kind of ['air', 'water'] as const) {
    plan[kind].forEach((g, i) => {
      if (!plan.rows.some((r) => r[kind === 'air' ? 'airId' : 'waterId'] === g.id)) return;
      axes.push(
        v(
          kind + i,
          g.id + ' per module',
          kind === 'air' ? 'kW' : 'kg/s',
          g.capacity,
          (p, capacity) => ({
            ...p,
            [kind]: p[kind].map((item, n) => (i === n ? { ...item, capacity } : item)),
          }),
          1e-6,
        ),
      );
    });
  }
  return build(
    source,
    plan,
    axes,
    (p) => facilityChecks(p, assess(p)),
    (p, b) => encodeFacility(p, b ? [b] : []),
    'Power feed',
    (plan.contingency
      ? 'N−1 mode checks one module offline in each group, one outage at a time.'
      : 'Normal mode keeps all modules online.') +
      ' Reserve applies to every shared group. Rack selections stay fixed.',
  );
}

function beamModel(source: LabSource, plan: BeamPlan) {
  const v = variable<BeamPlan>;
  const axes = [
    v('depth', 'Section depth', 'mm', plan.depthMm, (p, depthMm) => ({ ...p, depthMm }), 1, 5000),
    ...plan.points.map(({ loadKn }, i) =>
      v(
        'point' + i,
        'Point load ' + (i + 1),
        'kN',
        loadKn,
        (p, loadKn) => ({
          ...p,
          points: p.points.map((load, j) => (i === j ? { ...load, loadKn } : load)),
        }),
        0,
        1e6,
        loadKn === 10 ? 2 : undefined,
        9,
      ),
    ),
    ...plan.distributed.map(({ knPerM }, i) =>
      v(
        'udl' + i,
        'Distributed load ' + (i + 1),
        'kN/m',
        knPerM,
        (p, knPerM) => ({
          ...p,
          distributed: p.distributed.map((load, j) => (i === j ? { ...load, knPerM } : load)),
        }),
        0,
        1e6,
        undefined,
        9,
      ),
    ),
    v('width', 'Section width', 'mm', plan.widthMm, (p, widthMm) => ({ ...p, widthMm }), 1, 5000),
    v('span', 'Span', 'm', plan.spanM, resizeBeam, 0.05, 100),
    v(
      'modulus',
      'Elastic modulus',
      'GPa',
      plan.modulusGpa,
      (p, modulusGpa) => ({ ...p, modulusGpa }),
      0.001,
      1000,
    ),
    v(
      'stress',
      'Allowable stress',
      'MPa',
      plan.allowableMpa,
      (p, allowableMpa) => ({ ...p, allowableMpa }),
      0.001,
      10000,
    ),
    v(
      'ratio',
      'Deflection divisor',
      'L/n',
      plan.deflectionRatio,
      (p, deflectionRatio) => ({ ...p, deflectionRatio }),
      1,
      10000,
    ),
  ];
  return build(
    source,
    plan,
    axes,
    beam,
    encodeBeam,
    'Deflection',
    'A span change moves each load in proportion to the span and keeps distributed intensities constant. Only elastic bending stress and deflection are checked. Include self-weight explicitly.',
  );
}

function sensorModel(source: LabSource, plan: SensorPlan) {
  const order = ['topKohm', 'capNf'];
  const axes = [...fieldKeys]
    .sort((a, b) => (order.includes(a) ? order.indexOf(a) : 2) - (order.includes(b) ? order.indexOf(b) : 2))
    .map((key) => {
      const [label, unit, min, max] = sensorFields[key];
      const increment =
        key === 'topKohm' && plan[key] === 10 ? 2 : key === 'capNf' && plan[key] === 1 ? 0.2 : undefined;
      return variable<SensorPlan>(
        key,
        label,
        unit,
        plan[key],
        (p, n) => ({ ...p, [key]: n }),
        min,
        max,
        increment,
        key === 'capNf' ? 9 : 11,
        key === 'bits',
      );
    });
  return build(
    source,
    plan,
    axes,
    sensor,
    encodeSensor,
    'ADC rails',
    'Each combination is checked across component tolerances. The model assumes a resistive converter input and a single filter pole. Component values may need rounding to available parts.',
  );
}

function pick<T>(source: LabSource, plan: T, alternatives: T[]): T {
  const index = source.caseIndex;
  if (!Number.isInteger(index) || index < 0 || index > alternatives.length)
    throw new Error('This comparison is unavailable.');
  return index === 0 ? plan : alternatives[index - 1];
}

export function prepareModel(source: LabSource): Model {
  switch (source.kind) {
    case 'capacity': {
      const d = decodeRow(source.text);
      return rowModel(source, pick(source, d.plan, d.comparisons));
    }
    case 'facility': {
      const d = decodeFacility(source.text);
      return facilityModel(source, pick(source, d.plan, d.comparisons));
    }
    case 'battery': {
      const d = decodeMission(source.text);
      return batteryModel(source, pick(source, d.plan, d.comparison ? [d.comparison] : []));
    }
    case 'beam': {
      const d = decodeBeam(source.text);
      return beamModel(source, pick(source, d.plan, d.comparison ? [d.comparison] : []));
    }
    case 'sensor': {
      const d = decodeSensor(source.text);
      return sensorModel(source, pick(source, d.plan, d.comparison ? [d.comparison] : []));
    }
    default:
      throw new Error('Choose a supported planner file.');
  }
}
