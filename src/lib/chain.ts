import { Decimal } from 'decimal.js';
import {
  engineeringToolDefinitions,
  type EngineeringToolDefinition,
  type EngineeringToolField,
} from '../data/professionalCalculators.ts';
import { disciplineEngineeringTools } from '../data/disciplineCalculators.ts';
import type { EngineeringOutput, EngineeringResult } from './engineeringCalculations.ts';
import { activeFormulaFields } from './formulaInputs.ts';

export const CHAIN_LIMIT = 12;
export const CHAIN_BYTES = 32768;
export const chainTools = [...engineeringToolDefinitions, ...disciplineEngineeringTools];

export type ChainLink = { step: number; output: string }; // One-based, just like the UI.
export type ChainValue = string | ChainLink;
export type ChainStep = { slug: string; inputs: Record<string, ChainValue> };
export type ChainRun = {
  fields: EngineeringToolField[];
  values: Record<string, number>;
  issues: Record<string, string>;
  result?: EngineeringResult;
  error?: string;
  blocked?: boolean;
};
export type ChainSource = { link: ChainLink; output: EngineeringOutput; value: number };

function tool(slug: string) {
  const definition = chainTools.find((entry) => entry.slug === slug);
  if (!definition) throw new Error('Unrecognized calculator.');
  return definition;
}

// Exclude legacy placeholders for unknowns as well as conditionally inactive inputs.
// Only the selector fields influence which inputs are required.
function fieldsFor(def: EngineeringToolDefinition, inputs: ChainStep['inputs']) {
  const modes = Object.fromEntries(
    def.fields
      .filter((field) => field.options || field.id === 'count')
      .map((field) => [field.id, String(inputs[field.id] ?? field.defaultValue)]),
  );
  const solveCode = Number(modes.solveCode);
  const omit =
    def.slug === 'ideal-gas-calculator'
      ? ['pressurePa', 'volumeM3', 'amountMol', 'temperatureK'][solveCode]
      : def.slug === 'solution-dilution-calculator'
        ? ['concentration1', 'volume1', 'concentration2', 'volume2'][solveCode]
        : def.slug === 'regulator-thermal-designer' && modes.topologyCode === '0'
          ? 'buckEfficiencyPercent'
          : undefined;
  return activeFormulaFields(def.fields, modes).filter((field) => field.id !== omit);
}

// Use for authoring only. The decoder never silently supplies missing inputs.
export function chainStep(slug: string, inputs: ChainStep['inputs'] = {}): ChainStep {
  return {
    slug,
    inputs: Object.fromEntries(
      fieldsFor(tool(slug), inputs).map((field) => [
        field.id,
        inputs[field.id] ?? String(field.defaultValue),
      ]),
    ),
  };
}

// Supported unit changes only. A matching dimension alone is insufficient (e.g. moment vs torque).
// Each factor is the number of base units per displayed unit.
const factors: Record<string, Record<string, number>> = {
  current: { A: 1, mA: 0.001 },
  voltage: { V: 1, mV: 0.001 },
  resistance: { Ω: 1, kΩ: 1000 },
  power: { W: 1, kW: 1000 },
  frequency: { Hz: 1, kHz: 1000, MHz: 1e6 },
  stress: { Pa: 1, MPa: 1e6 },
  pressure: { Pa: 1, kPa: 1000 },
  length: { m: 1, mm: 1e-3, µm: 1e-6 },
  area: { 'm²': 1, 'mm²': 1e-6, ha: 1e4 },
  temperatureDifference: { K: 1, '°C': 1 },
};

export function chainConvert(output: EngineeringOutput, input: EngineeringToolField): number | undefined {
  const { quantityKind: kind, numericValue: value, unit: from } = output;
  const to = input.unit;
  if (
    input.options ||
    kind !== input.quantityKind ||
    !from ||
    !to ||
    value === undefined ||
    !Number.isFinite(value)
  )
    return;
  if (from === to) return value;
  let converted: number;
  if (kind === 'temperature' && from === 'K' && to === '°C') {
    converted = new Decimal(value).minus('273.15').toNumber();
  } else {
    const scales = factors[kind];
    if (!scales?.[from] || !scales[to]) return;
    converted = new Decimal(value).times(scales[from]).div(scales[to]).toNumber();
    if (converted === 0 && value !== 0) return;
  }
  return Number.isFinite(converted) ? converted : undefined;
}

export function chainSources(previous: ChainRun[], input: EngineeringToolField): ChainSource[] {
  return previous.flatMap(({ result }, index) =>
    (result?.outputs ?? []).flatMap((output) => {
      const value = chainConvert(output, input);
      return value === undefined ? [] : [{ link: { step: index + 1, output: output.id }, output, value }];
    }),
  );
}

function readField(field: EngineeringToolField, raw: ChainValue, runs: ChainRun[]) {
  let value: number | undefined;
  if (typeof raw === 'string') {
    if (
      raw.length > 64 ||
      !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw) ||
      !Number.isFinite(Number(raw)) ||
      (Number(raw) === 0 && /[1-9]/.test(raw.split(/[eE]/)[0]))
    ) {
      throw new Error('Enter a finite decimal number.');
    }
    value = Number(raw);
    if (
      (field.id === 'count' && String(value) !== raw) ||
      (field.options && !field.options.some((option) => String(option.value) === raw))
    )
      throw new Error('Choose a listed option.');
  } else {
    const source = raw && runs[raw.step - 1];
    if (!source) throw new Error('Link to an earlier step.');
    if (!source.result) throw new Error(`Fix step ${raw.step} first.`);
    const output = source.result.outputs.find((item) => item.id === raw.output);
    value = output && chainConvert(output, field);
    if (value === undefined)
      throw new Error(`Step ${raw.step} has no compatible output for this link. Select another source.`);
  }
  if (field.min !== undefined && value < field.min) throw new Error(`Minimum is ${field.min}.`);
  if (field.max !== undefined && value > field.max) throw new Error(`Maximum is ${field.max}.`);
  if (
    ['count', 'resolution'].includes(field.quantityKind) &&
    field.step === 1 &&
    !Number.isSafeInteger(value)
  ) {
    throw new Error('Enter a whole number.');
  }
  return value;
}

export function runChain(steps: ChainStep[]) {
  if (!steps.length || steps.length > CHAIN_LIMIT) throw new Error(`Use 1 to ${CHAIN_LIMIT} steps.`);
  const runs: ChainRun[] = [];
  for (const { slug, inputs } of steps) {
    const definition = tool(slug);
    const fields = fieldsFor(definition, inputs);
    const run: ChainRun = { fields, values: {}, issues: {} };
    for (const field of fields) {
      const raw = inputs[field.id];
      try {
        run.values[field.id] = readField(field, raw, runs);
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'Invalid input.';
        run.issues[field.id] = reason;
        run.error ??= `${field.label} · ${reason}`;
        if (typeof raw === 'object') run.blocked = true;
      }
    }
    if (!run.error) {
      try {
        // Some legacy calculators require a finite placeholder even when an input has no effect.
        const values = Object.fromEntries(
          activeFormulaFields(definition.fields, run.values).map((field) => [
            field.id,
            run.values[field.id] ?? field.defaultValue,
          ]),
        );
        const result = definition.calculate(values);
        if (
          result.outputs.some((out) => out.numericValue !== undefined && !Number.isFinite(out.numericValue))
        ) {
          throw new Error('Result outside the supported range.');
        }
        run.result = result;
      } catch (e) {
        run.error = e instanceof Error ? e.message : 'Check your inputs.';
      }
    }
    runs.push(run);
  }
  return runs;
}

export function chainHref(step: ChainStep, run: ChainRun) {
  if (!run.result) throw new Error('Resolve this step before opening the calculator.');
  const params = new URLSearchParams();
  for (const [id, value] of Object.entries(run.values)) params.set(id, String(value));
  return `/${step.slug}?${params}`;
}

export function removeChainStep(steps: ChainStep[], index: number): ChainStep[] {
  if (steps.length === 1 || !steps[index]) throw new Error('Keep at least one step.');
  return steps
    .filter((_, i) => i !== index)
    .map(({ slug, inputs }) => ({
      slug,
      inputs: Object.fromEntries(
        Object.entries(inputs).map(([id, raw]) => {
          if (typeof raw === 'string' || raw.step < index + 1) return [id, raw];
          if (raw.step === index + 1) throw new Error('Disconnect this step’s outputs before removing it.');
          return [id, { ...raw, step: raw.step - 1 }];
        }),
      ),
    }));
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function exact(obj: Record<string, unknown>, keys: string[]) {
  return Object.keys(obj).length === keys.length && keys.every((key) => Object.hasOwn(obj, key));
}

function checkResults(steps: ChainStep[]) {
  runChain(steps).forEach(({ error }, i) => {
    if (error) throw new Error(`Step ${i + 1} · ${error}`);
  });
  return steps;
}

const header = { format: 'hub.chain', version: 1 };

export function encodeChain(steps: ChainStep[]) {
  const data = checkResults(steps).map(({ slug, inputs }) => {
    const { equationVersion, ruleVersion } = tool(slug);
    return { slug, equationVersion, ruleVersion, inputs };
  });
  return JSON.stringify({ ...header, steps: data });
}

export function decodeChain(text: string): ChainStep[] {
  if (text.length > CHAIN_BYTES || new TextEncoder().encode(text).length > CHAIN_BYTES) {
    throw new Error('Choose a chain file up to 32 KB.');
  }
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid JSON file.');
  }
  if (
    !record(root) ||
    !exact(root, ['format', 'version', 'steps']) ||
    root.format !== header.format ||
    root.version !== header.version ||
    !Array.isArray(root.steps) ||
    !root.steps.length ||
    root.steps.length > CHAIN_LIMIT
  ) {
    throw new Error('Choose a supported calculator chain JSON file.');
  }
  const steps = root.steps.map((entry: unknown, index): ChainStep => {
    if (
      !record(entry) ||
      !exact(entry, ['slug', 'equationVersion', 'ruleVersion', 'inputs']) ||
      typeof entry.slug !== 'string' ||
      !record(entry.inputs)
    )
      throw new Error(`Invalid step ${index + 1}.`);
    const def = tool(entry.slug);
    if (entry.equationVersion !== def.equationVersion || entry.ruleVersion !== def.ruleVersion) {
      throw new Error(`Step ${index + 1} requires another calculator version.`);
    }
    const inputs: ChainStep['inputs'] = {};
    for (const [id, raw] of Object.entries(entry.inputs)) {
      const field = def.fields.find((f) => f.id === id);
      if (!field) throw new Error(`Unknown input in step ${index + 1}.`);
      if (typeof raw === 'string') inputs[id] = raw;
      else if (
        !field.options &&
        !!field.unit &&
        record(raw) &&
        exact(raw, ['step', 'output']) &&
        typeof raw.step === 'number' &&
        Number.isInteger(raw.step) &&
        raw.step >= 1 &&
        raw.step <= index &&
        typeof raw.output === 'string' &&
        raw.output.length <= 64
      ) {
        inputs[id] = { step: raw.step, output: raw.output };
      } else throw new Error(`Invalid input or link in step ${index + 1}.`);
    }
    if (
      !exact(
        inputs,
        fieldsFor(def, inputs).map(({ id }) => id),
      )
    ) {
      throw new Error(`Unexpected or missing inputs in step ${index + 1}.`);
    }
    return { slug: def.slug, inputs };
  });
  return checkResults(steps);
}

export const chainExamples = [
  {
    id: 'pump',
    title: 'Stormwater pump',
    hint: 'Run the pump at peak runoff. Battery efficiency includes the motor and drive losses.',
    steps: [
      chainStep('rational-runoff-calculator', { areaHectares: '0.02' }),
      chainStep('pump-power-calculator', { flowM3s: { step: 1, output: 'peakDischarge' }, headM: '6' }),
      chainStep('battery-runtime-calculator', {
        loadWatts: { step: 2, output: 'shaftPower' },
        nominalVoltage: '24',
        capacityAh: '40',
      }),
    ],
  },
  {
    id: 'drive',
    title: 'Two-stage drive',
    hint: 'Feed torque and speed through two gear pairs. Check the output shaft under steady torque.',
    steps: [
      chainStep('gear-train-calculator', { efficiencyPercent: '97' }),
      chainStep('gear-train-calculator', {
        torqueInNm: { step: 1, output: 'outputTorque' },
        rpmIn: { step: 1, output: 'outputSpeed' },
        teeth2: '60',
        efficiencyPercent: '96',
      }),
      chainStep('shaft-torsion-calculator', { torqueNm: { step: 2, output: 'outputTorque' } }),
    ],
  },
  {
    id: 'signal',
    title: 'ADC front end',
    hint: 'Use the unloaded divider resistance for the RC filter and the nominal DC level for the ideal ADC.',
    steps: [
      chainStep('voltage-divider-calculator', { loadEnabled: '0', targetVoltage: '2.5' }),
      chainStep('rc-low-pass-filter-designer', { resistanceKohm: { step: 1, output: 'outputResistance' } }),
      chainStep('adc-resolution-calculator', { inputVoltage: { step: 1, output: 'loadedVoltage' } }),
    ],
  },
];
