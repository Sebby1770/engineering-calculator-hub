import {
  decodeRow,
  evaluateRow,
  type RowCapacity,
  type RowPlan,
  type CapacityStatus,
} from './rowCapacity.ts';
import { decodeFacility, evaluateFacility, type FacilityPlan } from './facility.ts';
import { decodeMission, evaluateMission, type BatteryMission } from './batteryMission.ts';
import { designFields } from './designEngine.ts';
import { fieldKeys, sensorFields, decodeSensor, evaluateSensor, type SensorPlan } from './sensorPlan.ts';
import { type Transfer } from './designReview.ts';
import { planners, type SavedPlan, type PlanKind } from './savedPlans.ts';
import { escapeCsv, type WorkspaceEntry } from './workspace.ts';
import { engineeringToolDefinitions } from '../data/professionalCalculators.ts';
import { disciplineEngineeringTools } from '../data/disciplineCalculators.ts';
import { replayEvidence } from './formulaRuns.ts';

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
export type ReportItem = {
  id: string;
  title: string;
  kind: PlanKind | 'review';
  type: string;
  scenarios: Scenario[];
  sha256: string;
  createdAt: string;
};

const ranking = { invalid: 0, fail: 1, limit: 2, pass: 3 };
export function formatValue(n: number) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1e6 || (n !== 0 && Math.abs(n) < 0.001)) return n.toExponential(3);
  return String(Number(n.toFixed(3)));
}
export function signedValue(n: number) {
  return (n > 0 ? '+' : '') + formatValue(n);
}
function check(label: string, unit: string, margin: number): Check {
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

function row(plan: RowPlan): Scenario {
  const r = evaluateRow(plan);
  return {
    status: r.status,
    description: `${plan.racks.filter((r) => r.upgraded).length} of ${plan.racks.length} upgraded · ${formatValue(r.totalKw)} kW`,
    inputs: rowInputs(plan),
    checks: rowChecks(r),
  };
}
function facility(plan: FacilityPlan): Scenario {
  const r = evaluateFacility(plan);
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
function battery(plan: BatteryMission): Scenario {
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
function sensor(plan: SensorPlan): Scenario {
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

function planCases({ kind, text }: SavedPlan) {
  switch (kind) {
    case 'capacity': {
      const { plan, comparisons } = decodeRow(text);
      return [plan, ...comparisons].map(row);
    }
    case 'facility': {
      const { plan, comparisons } = decodeFacility(text);
      return [plan, ...comparisons].map(facility);
    }
    case 'battery': {
      const { plan, comparison } = decodeMission(text);
      return [battery(plan), ...(comparison ? [battery(comparison)] : [])];
    }
    case 'sensor': {
      const { plan, comparison } = decodeSensor(text);
      return [sensor(plan), ...(comparison ? [sensor(comparison)] : [])];
    }
  }
}

// Both entry points (project bundle and local records) verify checksums and
// replay reviews before constructing the report. Plans contain inputs only.
export function reportItems(plans: SavedPlan[], reviews: Transfer[]): ReportItem[] {
  return [
    ...plans.map((plan) => ({
      id: plan.id,
      title: plan.title,
      kind: plan.kind,
      type: planners[plan.kind].name,
      sha256: plan.sha256,
      createdAt: plan.createdAt,
      scenarios: planCases(plan),
    })),
    ...reviews.map(({ revision: r, sha256 }) => ({
      id: r.id,
      title: r.title || 'Design review',
      kind: 'review' as const,
      type: r.candidate.result.template === 'rack' ? 'Rack review' : 'Drive review',
      sha256,
      createdAt: r.createdAt,
      scenarios: [r.candidate, r.baseline].map(({ result }, i) => ({
        inputs: Object.fromEntries(
          designFields[result.template].map((field) => [
            field.label,
            result.inputs[field.id] + ' ' + field.unit,
          ]),
        ),
        status: result.status,
        description: (i ? 'Baseline' : 'Candidate') + ' · ' + r.decision,
        checks: result.checks.map((c) => ({ ...check(c.label, c.unit, c.margin), status: c.status })),
      })),
    })),
  ];
}

const tools = [...engineeringToolDefinitions, ...disciplineEngineeringTools];
export function formulaEvidence(entry: WorkspaceEntry) {
  const definition = tools.find((t) => t.slug === entry.calculatorSlug);
  if (!definition || (!entry.comparison && !entry.ruleVersion))
    return { state: 'Historical' as const, summary: entry.result, warning: 'No versioned replay available.' };
  try {
    const { candidate, baseline } = replayEvidence(definition, entry);
    return {
      state: 'Replayed' as const,
      summary: candidate.summary,
      warning: candidate.warning,
      baseline: baseline?.summary,
    };
  } catch {
    return {
      state: 'Check record' as const,
      summary: entry.result,
      warning: 'Could not reproduce the saved calculation. Check its inputs and model version.',
    };
  }
}

export function scenarioLabel(item: ReportItem, index: number) {
  return item.kind === 'review' ? (index ? 'Baseline' : 'Candidate') : index ? 'Pinned ' + index : 'Saved';
}

export function selectedCases(items: ReportItem[], choices: number[]) {
  return items.map((item, i) => {
    const index = item.scenarios[choices[i]] ? choices[i] : 0;
    const scenario = item.scenarios[index];
    const checks = [...scenario.checks].sort((a, b) => ranking[a.status] - ranking[b.status]);
    return { item, index, scenario, checks };
  });
}

export function checksCsv(project: string, items: ReportItem[], choices: number[]) {
  const header = [
    'Project',
    'Record',
    'Planner or review',
    'Case',
    'Description',
    'Result',
    'Check',
    'Margin',
    'Unit',
    'Check result',
    'Source ID',
    'Source checksum',
  ];
  const rows = selectedCases(items, choices).flatMap(({ item, index, scenario, checks }) => {
    const prefix = [
      project,
      item.title,
      item.type,
      scenarioLabel(item, index),
      scenario.description,
      scenario.status,
    ];
    const source = [item.id, item.sha256];
    if (!checks.length) return [[...prefix, scenario.error || 'No checks', '', '', 'invalid', ...source]];
    return checks.map((c) => [...prefix, c.label, c.margin, c.unit, c.status, ...source]);
  });
  return (
    [header, ...rows]
      .map((r) => r.map((v) => (typeof v === 'number' ? String(v) : escapeCsv(v))).join(','))
      .join('\r\n') + '\r\n'
  );
}
