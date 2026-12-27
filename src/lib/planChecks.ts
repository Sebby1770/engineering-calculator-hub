import { evaluateRow, type RowCapacity, type RowPlan, type CapacityStatus } from './rowCapacity.ts';
import { evaluateFacility, type FacilityPlan } from './facility.ts';
import { evaluateMission, type BatteryMission } from './batteryMission.ts';
import { fieldKeys, sensorFields, evaluateSensor, type SensorPlan } from './sensorPlan.ts';
import { evaluateBeam, type BeamPlan } from './beamPlan.ts';
export const statusNames = {
  pass: 'Within limits',
  limit: 'At limit',
  fail: 'Over limit',
  invalid: 'Incomplete',
} as const;
type Check = { label: string; unit: string; margin: number; status: CapacityStatus };
export type Scenario = {
  inputs: Record<string, string>;
  description: string;
  status: CapacityStatus;
  checks: Check[];
  error?: string;
};
export function formatValue(n: number) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1e6 || (n !== 0 && Math.abs(n) < 0.001)) return n.toExponential(3);
  return String(Number(n.toFixed(3)));
}
export function signedValue(n: number) {
  return (n > 0 ? '+' : '') + formatValue(n);
}
export function check(label: string, unit: string, margin: number): Check {
  return { label, unit, margin, status: margin < 0 ? 'fail' : margin === 0 ? 'limit' : 'pass' };
}
function rowChecks(r: RowCapacity, prefix = ''): Check[] {
  const pair = (name: string, item: Pick<RowCapacity, 'water' | 'air'>) => [
    check(name + 'water', 'kg/s', item.water.margin),
    check(name + 'air', 'kW', item.air.margin),
  ];
  return [...pair(prefix + 'Row ', r), ...r.racks.flatMap((rack) => pair(prefix + rack.id + ' · ', rack))];
}
export function changedInputs(before: Scenario, after: Scenario) {
  const labels = new Set([...Object.keys(before.inputs), ...Object.keys(after.inputs)]);
  return [...labels].flatMap((label) => {
    const from = before.inputs[label],
      to = after.inputs[label];
    return from === to ? [] : [{ label, from, to }];
  });
}

function rowInputs(plan: RowPlan, prefix = ''): Record<string, string> {
  const inputs: Record<string, string> = {
    [prefix + 'Water supply']: plan.waterKgS + ' kg/s',
    [prefix + 'Air cooling']: plan.airKw + ' kW',
    [prefix + 'Liquid capture']: plan.minCapturePct + '–' + plan.maxCapturePct + '%',
    [prefix + 'Heat capacity']: plan.cpKjKgK + ' kJ/(kg·K)',
    [prefix + 'Temperature rise']: plan.riseK + ' K',
  };
  for (const rack of plan.racks) {
    const label = prefix + 'Rack ' + rack.id;
    inputs[label + ' · selection'] = rack.upgraded ? 'Upgrade' : 'Base';
    inputs[label + ' · base / upgrade'] = rack.baseKw + ' / ' + rack.upgradeKw + ' kW';
    inputs[label + ' · cooling'] = rack.flowKgS + ' kg/s · ' + rack.airKw + ' kW';
  }
  return inputs;
}

export function row(plan: RowPlan): Scenario {
  const r = evaluateRow(plan);
  if (r.status === 'invalid')
    return { inputs: {}, description: plan.name, status: 'invalid', checks: [], error: r.errors.join(' ') };
  return {
    status: r.status,
    description: `${plan.racks.filter((r) => r.upgraded).length} of ${plan.racks.length} upgraded · ${formatValue(r.totalKw)} kW`,
    inputs: rowInputs(plan),
    checks: rowChecks(r),
  };
}
export function facility(plan: FacilityPlan): Scenario {
  return facilityChecks(plan, evaluateFacility(plan));
}

export function facilityChecks(plan: FacilityPlan, r: ReturnType<typeof evaluateFacility>): Scenario {
  if (r.status === 'invalid')
    return { inputs: {}, description: plan.name, status: 'invalid', checks: [], error: r.errors.join(' ') };
  const inputs: Record<string, string> = {
    'Power modules': plan.power.units + ' × ' + plan.power.capacity + ' kW',
    'Operating mode': plan.contingency ? 'N−1' : 'Normal',
    Reserve: plan.reservePct + '%',
  };
  for (const g of plan.air) inputs['Air ' + g.id] = g.units + ' × ' + g.capacity + ' kW';
  for (const g of plan.water) inputs['Water ' + g.id] = g.units + ' × ' + g.capacity + ' kg/s';
  for (const row of plan.rows) {
    const prefix = row.plan.name + ' / ';
    inputs[prefix + 'Water loop'] = row.waterId;
    inputs[prefix + 'Air zone'] = row.airId;
    Object.assign(inputs, rowInputs(row.plan, prefix));
  }
  return {
    status: r.status,
    description: `${plan.contingency ? 'N−1' : 'Normal'} · ${formatValue(r.totalKw)} kW · ${plan.rows.length} rows`,
    inputs,
    checks: [
      ...r.shared.map((c) =>
        check(
          c.kind === 'power' ? 'Power feed' : (c.kind === 'air' ? 'Air ' : 'Water ') + c.id,
          c.kind === 'water' ? 'kg/s' : 'kW',
          c.margin,
        ),
      ),
      ...r.rows.flatMap((rc, i) => rowChecks(rc, plan.rows[i].plan.name + ' / ')),
    ],
  };
}
export function battery(plan: BatteryMission): Scenario {
  const r = evaluateMission(plan);
  const inputs: Record<string, string> = {
    Rounds: String(plan.cycles),
    'Pack voltage': plan.voltageV + ' V',
    Capacity: plan.capacityAh + ' Ah',
    'Usable fraction': plan.usablePct + '%',
    Efficiency: plan.efficiencyPct + '%',
    'Current limit': plan.currentLimitA + ' A',
  };
  if (plan.supply)
    Object.assign(inputs, {
      'Wire resistance': plan.supply.wireMohm + ' mΩ',
      'Contact resistance': plan.supply.contactMohm + ' mΩ',
      'Board resistance': plan.supply.boardMohm + ' mΩ',
      'Minimum input': plan.supply.minInputV + ' V',
    });
  plan.stages.forEach((stage, i) => {
    inputs['Stage ' + (i + 1)] = stage.name + ' · ' + stage.minutes + ' min · ' + stage.loadW + ' W';
  });
  const description = `${plan.cycles} × ${plan.stages.length} stages · ${plan.voltageV} V · ${plan.capacityAh} Ah`;
  if (r.status === 'invalid') return { inputs, status: r.status, description, error: r.error, checks: [] };
  const checks = [check('Pack energy', 'Wh', r.marginWh), check('Peak current', 'A', r.marginA)];
  if (r.supply) {
    checks.push(check('Converter input', 'V', r.supply.marginV));
    if (r.supply.atTransferLimit) checks.push(check('Power transfer', 'W', 0));
  }
  return { inputs, status: r.status, description, checks };
}
export function sensor(plan: SensorPlan): Scenario {
  const r = evaluateSensor(plan);
  const inputs = Object.fromEntries(
    fieldKeys.map((key) => [sensorFields[key][0], plan[key] + ' ' + sensorFields[key][1]]),
  );
  const description = `${plan.minV}–${plan.maxV} V · ${plan.bits} bits · ${plan.referenceV} V reference`;
  if (r.status === 'invalid') return { inputs, status: r.status, description, error: r.error, checks: [] };
  return {
    inputs,
    status: r.status,
    description,
    checks: r.checks.map((c) => check(c.label, c.unit, c.margin)),
  };
}

export function beam(plan: BeamPlan): Scenario {
  const r = evaluateBeam(plan);
  const inputs: Record<string, string> = {
    Support: plan.support === 'simple' ? 'Simply supported' : 'Fixed at left',
    Span: plan.spanM + ' m',
    Width: plan.widthMm + ' mm',
    Depth: plan.depthMm + ' mm',
    'Elastic modulus': plan.modulusGpa + ' GPa',
    'Allowable stress': plan.allowableMpa + ' MPa',
    'Deflection limit': 'L/' + plan.deflectionRatio,
  };
  plan.points.forEach(({ atM, loadKn }, i) => {
    inputs['Point load ' + (i + 1)] = `${loadKn} kN at ${atM} m`;
  });
  plan.distributed.forEach(({ startM, endM, knPerM }, i) => {
    inputs['Distributed load ' + (i + 1)] = `${knPerM} kN/m from ${startM} to ${endM} m`;
  });
  if (r.status === 'invalid') return { inputs, ...r, description: plan.name, checks: [] };
  return {
    inputs,
    description: `${inputs.Support} · ${formatValue(r.totalKn)} kN · ${formatValue(Math.abs(r.peakDeflection.value))} mm peak deflection`,
    status: r.status,
    checks: r.checks.map((c) => check(c.label, c.unit, c.margin)),
  };
}
