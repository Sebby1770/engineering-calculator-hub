import { Decimal } from 'decimal.js';
import { calculateGearTrain, calculateShaftTorsion } from './disciplineCalculations.ts';
import { convertDesignValue, convertLinkedValue, designUnits } from './designUnits.ts';
export { convertDesignValue, convertLinkedValue, designUnits };

// Isolate precision from other decimal.js users. Rack limits compare decimal
// quantities before reducing them to JavaScript numbers for charts and exports.
const Precise = Decimal.clone({ precision: 64 });

export type DesignTemplate = 'rack' | 'drive';
export type DesignInputs = Record<string, number>;
export type DesignStatus = 'pass' | 'limit' | 'fail' | 'invalid';
export const DESIGN_ENGINE_VERSION = '1.0.0';

export interface DesignField {
  id: string;
  label: string;
  quantityKind: string;
  unit: string;
  units: string[];
  defaultValue: number;
  min?: number;
  max?: number;
  step: number;
  integer?: boolean;
  exclusiveMin?: boolean;
  source: string;
  help: string;
}

export interface DesignMetric {
  id: string;
  label: string;
  value: number;
  decimalValue?: string;
  unit: string;
  quantityKind: string;
  formula: string;
  sourceIds: string[];
  note: string;
  reference: string;
}

export interface DesignCheck {
  id: string;
  label: string;
  mode: 'nominal' | 'range';
  status: DesignStatus;
  demand: number;
  capacity: number;
  margin: number;
  unit: string;
  demandId: string;
  capacityId: string;
  reason: string;
}

export interface DesignLink {
  fromNode: string;
  outputId: string;
  toNode: string;
  inputId: string;
}

export interface DesignResult {
  template: DesignTemplate;
  version: string;
  equationVersion: string;
  ruleVersion: string;
  inputs: DesignInputs;
  metrics: DesignMetric[];
  checks: DesignCheck[];
  status: DesignStatus;
  nominalStatus: DesignStatus;
  rangeStatus: DesignStatus;
  reasons: string[];
  warnings: string[];
  errors: Record<string, string>;
  links: DesignLink[];
}

export const designLinks: Record<DesignTemplate, DesignLink[]> = {
  rack: [
    { fromNode: 'heatSplit', outputId: 'waterHeat', toNode: 'water', inputId: 'heatKw' },
    { fromNode: 'heatSplit', outputId: 'peakWaterHeat', toNode: 'water', inputId: 'peakHeatKw' },
  ],
  drive: [{ fromNode: 'gear', outputId: 'outputTorque', toNode: 'shaft', inputId: 'torqueNm' }],
};

type Bounds = Pick<DesignField, 'min' | 'max' | 'integer' | 'exclusiveMin'>;
const positive = { min: 0, exclusiveMin: true };
const percentage = { min: 0, max: 100 };
const teeth = { min: 1, integer: true };

function field(
  id: string, label: string, quantityKind: string, unit: string, defaultValue: number,
  step: number, source: string, help: string, bounds: Bounds = { min: 0 },
): DesignField {
  const units = [unit, ...designUnits(quantityKind).filter((symbol) => symbol !== unit)];
  return { id, label, quantityKind, unit, units, defaultValue, step, source, help, ...bounds };
}

export const designFields: Record<DesignTemplate, DesignField[]> = {
  rack: [
    field('powerKw', 'Rack power', 'power', 'kW', 60, 1, 'Illustrative rack load', 'Steady IT load converted to heat.'),
    field('capturePct', 'Water capture', 'fraction', '%', 80, 1, 'Illustrative heat split', 'Fraction of rack heat carried by water.', percentage),
    field('minCapturePct', 'Minimum capture', 'fraction', '%', 75, 1, 'Illustrative lower bound', 'Air demand peaks here.', percentage),
    field('maxCapturePct', 'Maximum capture', 'fraction', '%', 85, 1, 'Illustrative upper bound', 'Water demand peaks here.', percentage),
    field('flowKgS', 'Water flow allocation', 'massFlow', 'kg/s', 1.6, 0.05, 'Illustrative branch allocation', 'Available simultaneous mass flow at the rack.'),
    field('airKw', 'Air cooling capacity', 'power', 'kW', 20, 1, 'Illustrative room allocation', 'Cooling available for the residual rack load.'),
    field('cpKjKgK', 'Specific heat capacity', 'specificHeat', 'kJ/(kg·K)', 4.18, 0.01, 'Constant water property assumption', 'Use the value for your actual coolant and temperature.', positive),
    field('riseK', 'Water temperature rise', 'temperatureDifference', 'K', 10, 0.5, 'Illustrative operating point', 'Permitted outlet minus inlet temperature.', positive),
  ],
  drive: [
    field('teeth1', 'Driver teeth', 'count', 'teeth', 20, 1, 'Illustrative gear pair', 'Whole number of teeth on the input gear.', teeth),
    field('teeth2', 'Driven teeth', 'count', 'teeth', 40, 1, 'Illustrative gear pair', 'Whole number of teeth on the output gear.', teeth),
    field('torqueInNm', 'Input torque', 'torque', 'N·m', 50, 1, 'Illustrative motor load', 'Steady torque at the driving gear.', positive),
    field('rpmIn', 'Input speed', 'rotationalSpeed', 'rpm', 1000, 10, 'Illustrative motor speed', 'Magnitude of the input rotational speed.'),
    field('efficiencyPercent', 'Mesh efficiency', 'fraction', '%', 100, 1, 'Ideal mesh assumption', 'A positive efficiency is required to load the shaft.', { ...percentage, exclusiveMin: true }),
    field('diameterMm', 'Shaft diameter', 'length', 'mm', 30, 1, 'Illustrative shaft geometry', 'Uniform solid circular section.', positive),
    field('lengthM', 'Shaft length', 'length', 'm', 0.8, 0.05, 'Illustrative shaft geometry', 'Loaded distance between shaft ends.', positive),
    field('shearModulusGpa', 'Shear modulus', 'shearModulus', 'GPa', 80, 1, 'Illustrative elastic material', 'Material shear modulus at operating temperature.', positive),
    field('stressLimitMpa', 'Shear stress limit', 'stress', 'MPa', 25, 1, 'Illustrative review limit', 'Allowable shear stress for this screening case.'),
    field('twistLimitDeg', 'Twist limit', 'angle', '°', 1, 0.1, 'Illustrative review limit', 'Allowable twist between shaft ends.'),
  ],
};

export function defaultDesignInputs(template: DesignTemplate): DesignInputs {
  return Object.fromEntries(designFields[template].map((item) => [item.id, item.defaultValue]));
}

function canonicalInputs(
  fields: DesignField[], supplied: DesignInputs, units: Record<string, string>, errors: Record<string, string>,
) {
  const inputs: DesignInputs = {};
  const unknown = [...Object.keys(supplied), ...Object.keys(units)].find((key) => !fields.some((spec) => spec.id === key));
  if (unknown !== undefined) errors.inputs = `Unknown input “${unknown}”.`;
  for (const spec of fields) {
    const { id, label, min, max, unit } = spec;
    try {
      if (!Object.hasOwn(supplied, id) || !Number.isFinite(supplied[id])) {
        throw new Error(`${label} is unknown. Enter a finite value.`);
      }
      const from = Object.hasOwn(units, id) ? units[id] : unit;
      const value = convertDesignValue(supplied[id], spec.quantityKind, from, unit);
      if (spec.integer && !Number.isSafeInteger(value)) throw new Error(`${label} must be a whole number.`);
      if (min !== undefined && (value < min || (spec.exclusiveMin && value === min))) {
        throw new Error(`${label} must be ${spec.exclusiveMin ? 'greater than' : 'at least'} ${min} ${unit}.`);
      }
      if (max !== undefined && value > max) throw new Error(`${label} must be at most ${max} ${unit}.`);
      inputs[id] = value;
    } catch (error) {
      errors[id] = error instanceof Error ? error.message : `Check ${label}.`;
    }
  }
  if (inputs.minCapturePct > inputs.maxCapturePct) {
    errors.minCapturePct = 'Minimum capture must be at or below maximum capture.';
  } else if (inputs.capturePct < inputs.minCapturePct || inputs.capturePct > inputs.maxCapturePct) {
    errors.capturePct = 'Water capture must lie within the selected capture interval.';
  }
  return inputs;
}

// Both fixed pilots have two stages. Accept only the exact upstream contracts
// for this version, even if a different output happens to use compatible units.
function validateLinks(template: DesignTemplate, links: DesignLink[]) {
  const expected = designLinks[template];
  if (!Array.isArray(links) || links.length > 16) throw new Error('Invalid dependency list.');
  for (const link of links) {
    if (!link || typeof link !== 'object' || Array.isArray(link) ||
        Object.keys(link).length !== 4 || !Object.keys(expected[0]).every((key) =>
          typeof link[key as keyof DesignLink] === 'string' && link[key as keyof DesignLink].length <= 80)) {
      throw new Error('Invalid dependency. Supply both node IDs and both field IDs.');
    }
  }
  const resolved = new Set<string>();
  const resolving = new Set<string>();
  function visit(node: string) {
    if (resolving.has(node)) throw new Error(`Dependency cycle at ${node}. Remove the circular link.`);
    if (resolved.has(node)) return;
    resolving.add(node);
    for (const edge of links) if (edge.toNode === node) visit(edge.fromNode);
    resolving.delete(node);
    resolved.add(node);
  }
  for (const edge of links) visit(edge.toNode);
  for (const target of expected) {
    const matches = links.filter((item) => item.toNode === target.toNode && item.inputId === target.inputId);
    if (matches.length !== 1 || matches[0].fromNode !== target.fromNode || matches[0].outputId !== target.outputId) {
      throw new Error(`Missing or incompatible upstream output. ${target.toNode} requires ${target.fromNode}.${target.outputId}.`);
    }
  }
  if (links.length !== expected.length) throw new Error('Unexpected dependency in this template version.');
}

function linkedInput(links: DesignLink[], outputs: DesignMetric[], inputId: string, quantityKind: string, unit: string) {
  const link = links.find((edge) => edge.inputId === inputId);
  const source = outputs.find((item) => item.id === link?.outputId);
  if (!source) throw new Error(`Missing upstream value for ${inputId}.`);
  const value = convertLinkedValue(source, { quantityKind, unit });
  return new Precise(source.unit === unit ? source.decimalValue ?? value : value);
}

function asNumber(value: Decimal, label: string) {
  const number = value.toNumber();
  if (!Number.isFinite(number) || (number === 0 && !value.isZero())) {
    throw new Error(`${label} is outside the supported numerical range.`);
  }
  return number;
}

function metric(
  id: string, label: string, raw: number | Decimal, unit: string, quantityKind: string,
  formula: string, sourceIds: string[], note: string, reference: string,
): DesignMetric {
  const value = typeof raw === 'number' ? raw : asNumber(raw, label);
  if (!Number.isFinite(value)) throw new Error(`${label} is outside the supported numerical range.`);
  const result: DesignMetric = { id, label, value, unit, quantityKind, formula, sourceIds, note, reference };
  if (typeof raw !== 'number' && !raw.equals(value)) result.decimalValue = raw.toString();
  return result;
}

function check(
  id: string, label: string, mode: DesignCheck['mode'], demand: DesignMetric, capacityId: string, inputs: DesignInputs,
): DesignCheck {
  const capacity = inputs[capacityId];
  const margin = asNumber(new Precise(capacity).minus(demand.decimalValue ?? demand.value), label);
  const status = margin < 0 ? 'fail' : margin === 0 ? 'limit' : 'pass';
  const amount = Number(Math.abs(margin).toPrecision(5));
  const reason = status === 'limit'
    ? `${label} is exactly at capacity with zero headroom.`
    : `${label} ${status === 'fail' ? 'exceeds capacity by' : 'has'} ${amount} ${demand.unit}${status === 'pass' ? ' of headroom' : ''}.`;
  return {
    id, label, mode, status, demand: demand.value, demandId: demand.id, capacity, capacityId,
    margin, unit: demand.unit, reason,
  };
}

function ceiling(water: Decimal, air: number, maxCapture: number, minCapture: number) {
  // A path with zero heat imposes no ceiling. At least one path is active.
  if (maxCapture === 0) return air;
  if (minCapture === 100) return water;
  const waterLimit = water.times(100).div(maxCapture);
  const airLimit = new Precise(air).times(100).div(new Precise(100).minus(minCapture));
  return Precise.min(waterLimit, airLimit);
}

function splitHeat({ powerKw, capturePct, minCapturePct, maxCapturePct }: DesignInputs) {
  const power = new Precise(powerKw);
  const waterDuty = power.times(capturePct).div(100);
  const waterHeat = metric('waterHeat', 'Heat to water', waterDuty, 'kW', 'power',
    'P × f', ['powerKw', 'capturePct'], 'Rack power captured by the water loop.', '60 kW at 80% gives 48 kW.');
  const airHeat = metric('airHeat', 'Air demand', power.minus(waterDuty), 'kW', 'power',
    'P × (1 − f)', ['powerKw', 'capturePct'], 'Residual heat rejected to air.', '60 kW at 80% gives 12 kW.');
  const peakWaterHeat = metric('peakWaterHeat', 'Peak heat to water', power.times(maxCapturePct).div(100), 'kW', 'power',
    'P × fₘₐₓ', ['powerKw', 'maxCapturePct'], 'Water demand increases with capture.', '90 kW at 85% gives 76.5 kW.');
  const peakAirHeat = metric('peakAirHeat', 'Peak air demand', power.minus(power.times(minCapturePct).div(100)), 'kW', 'power',
    'P × (1 − fₘᵢₙ)', ['powerKw', 'minCapturePct'], 'Air demand peaks at minimum capture.', '90 kW at 75% gives 22.5 kW.');
  return { waterHeat, airHeat, peakWaterHeat, peakAirHeat };
}

function rackRun(inputs: DesignInputs, links: DesignLink[], split: ReturnType<typeof splitHeat>) {
  const { powerKw, flowKgS, cpKjKgK, riseK, airKw, capturePct, minCapturePct, maxCapturePct } = inputs;
  const upstream = Object.values(split);
  const heat = linkedInput(links, upstream, 'heatKw', 'power', 'kW');
  const peakHeat = linkedInput(links, upstream, 'peakHeatKw', 'power', 'kW');
  const { airHeat, peakAirHeat } = split;
  const capacityPerFlow = new Precise(cpKjKgK).times(riseK);
  const capacity = capacityPerFlow.times(flowKgS);
  const hardCeiling = capacity.plus(airKw);
  const waterFlow = metric('waterFlow', 'Water flow required', heat.div(capacityPerFlow), 'kg/s', 'massFlow',
    'Qwater / (cₚ × ΔT)', ['waterHeat', 'cpKjKgK', 'riseK'], 'Steady flow for the selected heat split.', '72 kW at 4.18 kJ/(kg·K) and 10 K needs 1.722488 kg/s.');
  const peakWaterFlow = metric('peakWaterFlow', 'Peak water flow', peakHeat.div(capacityPerFlow), 'kg/s', 'massFlow',
    'P × fₘₐₓ / (cₚ × ΔT)', ['peakWaterHeat', 'cpKjKgK', 'riseK'], 'Maximum flow over the capture interval.', '76.5 kW at 4.18 kJ/(kg·K) and 10 K needs 1.830144 kg/s.');
  const metrics = [
    ...upstream, waterFlow, peakWaterFlow,
    metric('waterCapacity', 'Water cooling capacity', capacity, 'kW', 'power',
      'ṁavailable × cₚ × ΔT', ['flowKgS', 'cpKjKgK', 'riseK'], 'Liquid heat removal at the flow allocation.', '1.60 kg/s at 4.18 kJ/(kg·K) and 10 K carries 66.88 kW.'),
    metric('hardCeiling', 'Combined capacity', hardCeiling, 'kW', 'power',
      'Qwater,max + Qair,max', ['waterCapacity', 'airKw'], 'Upper bound if any heat split is available.', '66.88 + 20 = 86.88 kW.'),
    metric('nominalCeiling', 'Nominal load ceiling', ceiling(capacity, airKw, capturePct, capturePct), 'kW', 'power',
      'min(Qwater,max / f, Qair,max / (1 − f))', ['waterCapacity', 'airKw', 'capturePct'], 'Active paths only, with zero reserve.', 'At 80% capture, 66.88 kW water and 20 kW air permit 83.60 kW.'),
    metric('rangeCeiling', 'Load ceiling across range', ceiling(capacity, airKw, maxCapturePct, minCapturePct), 'kW', 'power',
      'min(Qwater,max / fₘₐₓ, Qair,max / (1 − fₘᵢₙ))', ['waterCapacity', 'airKw', 'minCapturePct', 'maxCapturePct'],
      'Lower of the two endpoint ceilings, excluding inactive paths. Zero reserve.', '66.88 kW water and 20 kW air over 75–85% permit 78.682353 kW.'),
    metric('flowSensitivity', 'Flow per capture point', new Precise(powerKw).div(capacityPerFlow.times(100)), 'kg/s/pp', 'flowSensitivity',
      'P / (100 × cₚ × ΔT)', ['powerKw', 'cpKjKgK', 'riseK'], 'Flow change for one percentage point more capture.', 'At 90 kW and 41.8 kJ/kg the slope is +0.021531 kg/s per point.'),
    metric('airSensitivity', 'Air duty per capture point', new Precise(powerKw).div(-100), 'kW/pp', 'powerSensitivity',
      '−P / 100', ['powerKw'], 'Air duty change for one percentage point more capture.', 'At 90 kW the slope is −0.9 kW per point.'),
  ];
  const checks = [
    check('water', 'Water flow', 'nominal', waterFlow, 'flowKgS', inputs),
    check('air', 'Air cooling', 'nominal', airHeat, 'airKw', inputs),
    check('rangeWater', 'Water at maximum capture', 'range', peakWaterFlow, 'flowKgS', inputs),
    check('rangeAir', 'Air at minimum capture', 'range', peakAirHeat, 'airKw', inputs),
  ];
  const warnings = [
    'Steady state with all rack power converted to heat, constant coolant properties and fixed simultaneous allocations. No operating reserve is included.',
    'Verify available flow at pressure drop, coolant and temperature limits, transient loads and redundancy with Facilities.',
  ];
  if (minCapturePct !== maxCapturePct) warnings.push('The two peak duties occur at opposite ends of the capture interval.');
  if (hardCeiling.lt(powerKw)) warnings.push('The rack load exceeds the combined cooling capacity at every heat split.');
  return { metrics, checks, warnings };
}

type StageResult = ReturnType<typeof calculateGearTrain>;

function rawMetric(stage: StageResult, id: string, formula: string, sources: string[], note: string, reference: string) {
  const output = stage.outputs.find((row) => row.id === id);
  if (!output || output.numericValue === undefined || !output.unit) throw new Error(`Missing numeric output “${id}”.`);
  return metric(id, output.label, output.numericValue, output.unit, output.quantityKind, formula, sources, note, reference);
}

function gearStage({ teeth1, teeth2, torqueInNm, rpmIn, efficiencyPercent }: DesignInputs) {
  const gear = calculateGearTrain({ teeth1, teeth2, torqueInNm, rpmIn, efficiencyPercent });
  const outputTorque = rawMetric(gear, 'outputTorque', 'Tᵢₙ × N₂ / N₁ × η',
    ['torqueInNm', 'teeth1', 'teeth2', 'efficiencyPercent'], 'This value drives the shaft calculation.',
    'A 20-tooth driver, 40-tooth gear and 50 N·m at 100% efficiency deliver 100 N·m.');
  const outputSpeed = rawMetric(gear, 'outputSpeed', 'nᵢₙ × N₁ / N₂', ['rpmIn', 'teeth1', 'teeth2'],
    'Speed magnitude of the driven gear.', 'A 2:1 reduction at 1000 rpm gives 500 rpm.');
  return { metrics: [outputTorque, outputSpeed], warning: gear.warning };
}

function shaftStage({ torqueNm, diameterMm, lengthM, shearModulusGpa }: DesignInputs) {
  const shaft = calculateShaftTorsion({ torqueNm, diameterMm, lengthM, shearModulusGpa });
  const stress = rawMetric(shaft, 'shearStress', '16 T / (π d³)', ['outputTorque', 'diameterMm'],
    'Surface shear stress for a uniform solid circular shaft.', '100 N·m on a 30 mm shaft gives 18.862808 MPa.');
  const twist = rawMetric(shaft, 'twistDeg', '32 T L / (π G d⁴) × 180 / π',
    ['outputTorque', 'diameterMm', 'lengthM', 'shearModulusGpa'], 'Elastic twist over the loaded length.',
    '100 N·m on a 30 mm shaft of length 0.8 m with G = 80 GPa gives 0.720506°.');
  return { stress, twist, warning: shaft.warning };
}

// A caller can retain an evaluator for an interactive session. Cache only the
// last successful set of arguments per stage, never a user's project or review.
function stage<T>(calculate: (args: DesignInputs) => T, keys: string[]) {
  let previous: { args: number[]; result: T } | undefined;
  return (inputs: DesignInputs) => {
    const args = keys.map((key) => inputs[key]);
    if (previous && args.every((value, index) => value === previous?.args[index])) return previous.result;
    const result = calculate(inputs);
    previous = { args, result };
    return result;
  };
}

function verdict(checks: DesignCheck[]): DesignStatus {
  if (checks.some((item) => item.status === 'fail')) return 'fail';
  return checks.some((item) => item.status === 'limit') ? 'limit' : 'pass';
}

export function createDesignEvaluator() {
  const split = stage(splitHeat, ['powerKw', 'capturePct', 'minCapturePct', 'maxCapturePct']);
  const gear = stage(gearStage, ['teeth1', 'teeth2', 'torqueInNm', 'rpmIn', 'efficiencyPercent']);
  const shaft = stage(shaftStage, ['torqueNm', 'diameterMm', 'lengthM', 'shearModulusGpa']);

  function driveRun(inputs: DesignInputs, links: DesignLink[]) {
    const upstream = gear(inputs);
    const torqueNm = linkedInput(links, upstream.metrics, 'torqueNm', 'torque', 'N·m').toNumber();
    const downstream = shaft({ ...inputs, torqueNm });
    const checks = [
      check('stress', 'Shear stress', 'nominal', downstream.stress, 'stressLimitMpa', inputs),
      check('twist', 'Shaft twist', 'nominal', downstream.twist, 'twistLimitDeg', inputs),
    ];
    const warnings = [upstream.warning, downstream.warning].filter((warning): warning is string => Boolean(warning));
    return { metrics: [...upstream.metrics, downstream.stress, downstream.twist], checks, warnings };
  }

  return function evaluate(
    template: DesignTemplate, supplied: DesignInputs, units: Record<string, string> = {},
    links: DesignLink[] = designLinks[template],
  ): DesignResult {
    const errors: Record<string, string> = {};
    const result: DesignResult = {
      template, inputs: {}, version: DESIGN_ENGINE_VERSION, equationVersion: '1.0.0', ruleVersion: '1.0.0',
      status: 'invalid', nominalStatus: 'invalid', rangeStatus: 'invalid',
      checks: [], metrics: [], errors, reasons: [], warnings: [], links: [],
    };
    try {
      if (!Object.hasOwn(designFields, template)) throw new Error('Unknown design template.');
      if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied) ||
          !units || typeof units !== 'object' || Array.isArray(units)) {
        throw new Error('Provide an input object and a unit map.');
      }
      result.inputs = canonicalInputs(designFields[template], supplied, units, errors);
      validateLinks(template, links);
      result.links = links.map((link) => ({ ...link }));
      if (!Object.keys(errors).length) {
        const run = template === 'rack'
          ? rackRun(result.inputs, links, split(result.inputs))
          : driveRun(result.inputs, links);
        result.metrics = run.metrics.map((item) => ({ ...item, sourceIds: [...item.sourceIds] }));
        result.checks = run.checks;
        result.warnings = run.warnings;
        result.nominalStatus = verdict(run.checks.filter((item) => item.mode === 'nominal'));
        result.rangeStatus = template === 'drive' ? result.nominalStatus : verdict(run.checks.filter((item) => item.mode === 'range'));
        result.status = verdict(run.checks);
        result.reasons = run.checks.filter((item) => item.status !== 'pass').map((item) => item.reason);
        if (!result.reasons.length) result.reasons.push('All checked demands are below their stated limits.');
        return result;
      }
    } catch (error) {
      errors.model = error instanceof Error ? error.message : 'The linked calculation could not be completed.';
    }
    result.reasons = Object.values(errors);
    return result;
  };
}

export function evaluateDesign(
  template: DesignTemplate, inputs: DesignInputs, units?: Record<string, string>, links?: DesignLink[],
): DesignResult {
  return createDesignEvaluator()(template, inputs, units, links);
}
