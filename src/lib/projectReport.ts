import { decodeRow } from './rowCapacity.ts';
import { decodeFacility } from './facility.ts';
import { decodeMission } from './batteryMission.ts';
import { decodeBeam } from './beamPlan.ts';
import { decodeSensor } from './sensorPlan.ts';
import { designFields } from './designEngine.ts';
import { row, facility, battery, beam, sensor, check, type Scenario } from './planChecks.ts';
export { statusNames, changedInputs, formatValue, signedValue, type Scenario } from './planChecks.ts';
import { type Transfer } from './designReview.ts';
import { planners, type SavedPlan, type PlanKind } from './savedPlans.ts';
import { escapeCsv, type WorkspaceEntry } from './workspace.ts';
import { engineeringToolDefinitions } from '../data/professionalCalculators.ts';
import { disciplineEngineeringTools } from '../data/disciplineCalculators.ts';
import { replayEvidence } from './formulaRuns.ts';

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
    case 'beam': {
      const { plan, comparison } = decodeBeam(text);
      return [beam(plan), ...(comparison ? [beam(comparison)] : [])];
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
