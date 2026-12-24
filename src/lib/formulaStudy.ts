import { Decimal } from 'decimal.js';
import type { EngineeringToolDefinition } from '../data/professionalCalculators.ts';
import type { EngineeringOutput } from './engineeringCalculations.ts';
import { escapeCsv, type CalculationOutput, type FormulaRun } from './workspace.ts';

export type StudyInput = {
  id: string;
  label: string;
  unit?: string;
  current: number;
  integer: boolean;
  start: number;
  end: number;
};
export type StudyOutput = CalculationOutput & { id: string; numericValue: number };
export type StudyGoal = { mode: 'ceiling' | 'floor'; value: number };
export type StudySample = { x: number; outputs: EngineeringOutput[]; warning?: string; error?: string };
export type StudyPoint = Omit<StudySample, 'outputs'> & { y?: number; meets?: boolean };

export function studyLabel(field: { label: string; unit?: string }) {
  return field.unit && !field.label.endsWith('(' + field.unit + ')')
    ? field.label + ' (' + field.unit + ')'
    : field.label;
}

// Choose an informative axis pair for the first view. Always respect the active equation and its outputs.
const initialAxes: Record<string, [string, string]> = {
  'battery-runtime-calculator': ['loadWatts', 'runtime'],
  'simply-supported-beam-calculator': ['lengthM', 'deflectionMm'],
  'series-rlc-resonance-calculator': ['capacitanceNf', 'resonantFrequency'],
  'dc-wire-voltage-drop-designer': ['conductorAreaMm2', 'dropPercent'],
  'op-amp-gain-checker': ['feedbackResistanceKohm', 'outputHeadroom'],
  'pcb-trace-voltage-drop-calculator': ['widthMm', 'voltageDrop'],
  'regulator-thermal-designer': ['outputCurrentA', 'junctionTemperature'],
  'rc-low-pass-filter-designer': ['signalFrequencyHz', 'attenuation'],
  'shaft-torsion-calculator': ['diameterMm', 'shearStress'],
  'helical-spring-calculator': ['wireDiameterMm', 'shearStress'],
  'euler-buckling-calculator': ['lengthM', 'criticalLoad'],
  'manning-flow-calculator': ['depthM', 'discharge'],
  'pump-power-calculator': ['flowM3s', 'shaftPower'],
  'darcy-weisbach-calculator': ['velocityMs', 'pressureDropKpa'],
};

function ignoredFields(run: FormulaRun) {
  const value = (id: string) => run.inputs.find((field) => field.id === id)?.numericValue;
  switch (run.calculatorSlug) {
    // These solved fields remain visible in older forms and saved records.
    case 'ideal-gas-calculator':
      return [['pressurePa', 'volumeM3', 'amountMol', 'temperatureK'][value('solveCode')!]];
    case 'solution-dilution-calculator':
      return [['concentration1', 'volume1', 'concentration2', 'volume2'][value('solveCode')!]];
    case 'regulator-thermal-designer':
      return value('topologyCode') === 0 ? ['buckEfficiencyPercent'] : [];
    case 'series-resistor-calculator':
    case 'parallel-resistor-calculator':
      return ['count'];
    default:
      return [];
  }
}

function rounded(value: number) {
  return Number(value.toPrecision(12));
}

export function studySetup(definition: EngineeringToolDefinition, run: FormulaRun) {
  const ignored = ignoredFields(run);
  const inputs: StudyInput[] = [];
  for (const field of definition.fields) {
    if (field.options || ignored.includes(field.id)) continue;
    const current = run.inputs.find((item) => item.id === field.id)?.numericValue;
    if (current === undefined || !Number.isFinite(current)) continue;
    const integer =
      (field.quantityKind === 'count' || field.quantityKind === 'resolution') && field.step === 1;
    const delta = Math.abs(current) * 0.5 || field.step || 1;
    let start = rounded(current - delta),
      end = rounded(current + delta);
    if (integer) {
      start = Math.floor(start);
      end = Math.ceil(end);
    }
    if (field.min !== undefined) start = Math.max(start, field.min);
    if (field.max !== undefined) end = Math.min(end, field.max);
    inputs.push({ id: field.id, label: field.label, unit: field.unit, current, integer, start, end });
  }
  const outputs = run.outputs.filter(
    (o): o is StudyOutput => Boolean(o.id) && Number.isFinite(o.numericValue),
  );
  const axes = initialAxes[definition.slug];
  return {
    inputs,
    outputs,
    input: inputs.find((f) => f.id === axes?.[0]) ?? inputs[0],
    output: outputs.find((o) => o.id === axes?.[1]) ?? outputs.find((o) => o.emphasis) ?? outputs[0],
  };
}

// Sample explicit, representable points only. The same endpoints and integer rounding
// drive the visualisation, table and exported data.
export function studyGrid(start: number, end: number, count: number, integer: boolean) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || !(end > start))
    throw new Error('Enter a start value below the end value.');
  if (!Number.isInteger(count) || count < 2 || count > 81)
    throw new Error('Choose between 2 and 81 samples.');
  if (integer) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end))
      throw new Error('Use whole numbers for this input.');
    count = Math.min(count, end - start + 1);
  }
  const span = new Decimal(end).minus(start);
  const grid = Array.from({ length: count }, (_, index) => {
    if (index === 0) return start;
    if (index === count - 1) return end;
    const value = span
      .mul(index)
      .div(count - 1)
      .plus(start);
    return integer ? value.round().toNumber() : value.toNumber();
  });
  if (grid.some((value, i) => !Number.isFinite(value) || (i > 0 && value <= grid[i - 1])))
    throw new Error('These samples are too close to distinguish. Widen the range or choose fewer samples.');
  return grid;
}

export function studyEvaluator(definition: EngineeringToolDefinition, run: FormulaRun, input: StudyInput) {
  // Only the numeric inputs of a successful run are eligible. Category and mode
  // selectors are fixed, so every sample runs exactly the same equation.
  const fixed = Object.fromEntries(run.inputs.map((field) => [field.id, field.numericValue!]));
  return (x: number): StudySample => {
    try {
      const { outputs, warning } = definition.calculate({ ...fixed, [input.id]: x });
      return { x, outputs, warning };
    } catch (cause) {
      return {
        x,
        outputs: [],
        error: cause instanceof Error ? cause.message : 'Could not evaluate these inputs.',
      };
    }
  };
}

export function studyResults(samples: StudySample[], output: StudyOutput, goal?: StudyGoal) {
  const points: StudyPoint[] = samples.map(({ x, outputs, warning, error }) => {
    const y = outputs.find(
      (o) => o.id === output.id && o.unit === output.unit && o.quantityKind === output.quantityKind,
    )?.numericValue;
    if (y === undefined || !Number.isFinite(y))
      return { x, error: error ?? 'No compatible numeric output at this point.', warning };
    const meets = goal ? (goal.mode === 'ceiling' ? y <= goal.value : y >= goal.value) : undefined;
    return { x, y, meets, warning };
  });
  let min = -1,
    max = -1,
    closest = -1,
    valid = 0,
    matching = 0;
  for (const [i, p] of points.entries()) {
    if (p.y === undefined) continue;
    valid++;
    if (min === -1 || p.y < points[min].y!) min = i;
    if (max === -1 || p.y > points[max].y!) max = i;
    if (p.meets) {
      matching++;
      // All eligible values are on the same side of the limit.
      if (closest === -1 || (goal?.mode === 'ceiling' ? p.y > points[closest].y! : p.y < points[closest].y!))
        closest = i;
    }
  }
  return { points, min, max, closest, valid, matching };
}

export function studyCsv(
  run: FormulaRun,
  input: StudyInput,
  output: StudyOutput,
  points: StudyPoint[],
  goal?: StudyGoal,
) {
  const fixed = run.inputs.filter((field) => field.id !== input.id);
  const header = [
    'Calculator',
    'Equation version',
    'Rule version',
    studyLabel(input),
    studyLabel(output),
    'Goal',
    'Threshold',
    'Result',
    'Error',
    'Warning',
    ...fixed.map((field) => 'Fixed · ' + studyLabel(field)),
  ];
  const rows = points.map((p) => [
    run.calculatorSlug,
    run.calculatorVersion,
    run.ruleVersion,
    p.x,
    p.y ?? '',
    goal?.mode ?? '',
    goal?.value ?? '',
    p.error ? 'invalid' : p.meets === undefined ? 'sampled' : p.meets ? 'meets' : 'outside',
    p.error ?? '',
    p.warning ?? '',
    ...fixed.map((field) =>
      field.reopenValue === undefined ? (field.numericValue ?? field.value) : field.value,
    ),
  ]);
  return (
    [header, ...rows]
      .map((row) => row.map((v) => (typeof v === 'number' ? String(v) : escapeCsv(v))).join(','))
      .join('\r\n') + '\r\n'
  );
}
