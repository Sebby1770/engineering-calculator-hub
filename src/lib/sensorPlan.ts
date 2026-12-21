import { Decimal } from 'decimal.js';

export const SENSOR_VERSION = '1.0.0';
export const SENSOR_FILE_MAX_BYTES = 32_000;
export type SensorPlan = {
  name: string;
  minV: number;
  maxV: number;
  sourceKohm: number;
  topKohm: number;
  bottomKohm: number;
  loadKohm: number;
  capNf: number;
  resistorPct: number;
  capacitorPct: number;
  referenceV: number;
  bits: number;
  acquisitionUs: number;
  bandwidthHz: number;
};
export type SensorDocument = { plan: SensorPlan; comparison: SensorPlan | null };

export function exampleSensor(): SensorPlan {
  return {
    name: 'Pressure sensor',
    minV: 0.5,
    maxV: 4.5,
    sourceKohm: 1,
    topKohm: 10,
    bottomKohm: 20,
    loadKohm: 1000,
    capNf: 1,
    resistorPct: 1,
    capacitorPct: 10,
    referenceV: 3.3,
    bits: 12,
    acquisitionUs: 80,
    bandwidthHz: 2000,
  };
}

export const sensorExamples: SensorPlan[] = [
  exampleSensor(),
  { ...exampleSensor(), name: 'Clipped input', maxV: 6 },
  { ...exampleSensor(), name: 'Slow filter', capNf: 12 },
];

export const sensorFields = {
  minV: ['Minimum input', 'V', -1000, 1000],
  maxV: ['Maximum input', 'V', -1000, 1000],
  sourceKohm: ['Source resistance', 'kΩ', 0, 1e6],
  topKohm: ['Upper resistor', 'kΩ', 0.001, 1e6],
  bottomKohm: ['Lower resistor', 'kΩ', 0.001, 1e6],
  loadKohm: ['ADC input resistance', 'kΩ', 0.001, 1e6],
  capNf: ['Shunt capacitor', 'nF', 0.001, 1e6],
  resistorPct: ['Resistor tolerance', '%', 0, 50],
  capacitorPct: ['Capacitor tolerance', '%', 0, 50],
  referenceV: ['ADC reference', 'V', 0.001, 1000],
  bits: ['Resolution', 'bits', 2, 24],
  acquisitionUs: ['Acquisition time', 'µs', 0.001, 1e9],
  bandwidthHz: ['Required bandwidth', 'Hz', 0.001, 1e9],
} as const;
export type SensorField = keyof typeof sensorFields;
export const fieldKeys = Object.keys(sensorFields) as SensorField[];

function exact(value: unknown, fields: string[]) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}

function validate(plan: SensorPlan) {
  if (!exact(plan, ['name', ...fieldKeys]))
    throw new Error('Check the sensor plan for missing or unexpected fields.');
  if (
    typeof plan.name !== 'string' ||
    !plan.name.trim() ||
    plan.name.length > 64 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(plan.name)
  )
    throw new Error('Enter a sensor name of 1 to 64 characters.');
  for (const key of fieldKeys) {
    const [label, unit, min, max] = sensorFields[key];
    const value = plan[key];
    if (!Number.isFinite(value) || value < min || value > max || (value !== 0 && Math.abs(value) < 1e-9))
      throw new Error(
        `${label} must be between ${min} and ${max} ${unit}. Use at least 10⁻⁹ for non-zero magnitudes.`,
      );
  }
  if (!Number.isInteger(plan.bits)) throw new Error('Enter a whole number of bits.');
  if (plan.maxV <= plan.minV) throw new Error('Maximum input must exceed minimum input.');
}

// Work with ratios until comparing DC voltages or quantising a code. A recurring
// divider gain must not move an exact rail or code boundary by a digit.
const D = Decimal.clone({ precision: 100 });
function divider(upper: Decimal, lower: Decimal, load: Decimal) {
  const n = lower.mul(load);
  const d = upper.mul(lower.plus(load)).plus(n);
  return { n, d, gain: n.div(d).toNumber(), rth: upper.mul(n).div(d).toNumber() };
}

// x = Rs + Rtop, y = Rbottom || Rin. The longest settling time increases
// with y and C. At fixed y it is proportional to (1-g) ln(Kg), g=y/(x+y).
// This concave function can peak *between* resistor corners. Its stationary
// point has x/y = ln(K/(1+x/y)). Search the allowed interval monotonically.
function worstSettling(xMin: number, xMax: number, y: number, c: number, k: number) {
  let lo = xMin,
    hi = xMax;
  for (let i = 0; i < 64; i++) {
    const x = (lo + hi) / 2;
    if (x / y < Math.log(k / (1 + x / y))) lo = x;
    else hi = x;
  }
  const x = (lo + hi) / 2;
  return c * ((x * y) / (x + y)) * Math.max(0, Math.log(k / (1 + x / y)));
}

// Logarithms and π use binary floating point. Treat values within rounding
// uncertainty of the boundary as at limit rather than a positive reserve.
function dynamicMargin(available: number, required: number) {
  return Math.abs(available - required) <= 32 * Number.EPSILON * Math.max(available, required)
    ? 0
    : available - required;
}

function calculate(p: SensorPlan) {
  validate(p);
  const {
    sourceKohm,
    topKohm,
    bottomKohm,
    loadKohm,
    capNf,
    resistorPct,
    capacitorPct,
    referenceV,
    bits,
    acquisitionUs,
    bandwidthHz,
  } = p;
  const rt = new D(resistorPct).div(100);
  const top = new D(topKohm);
  const bottom = new D(bottomKohm);
  const load = new D(loadKohm);
  const x = top.plus(sourceKohm);
  const xMin = x.minus(top.mul(rt)),
    xMax = x.plus(top.mul(rt));
  const bottomMin = bottom.minus(bottom.mul(rt)),
    bottomMax = bottom.plus(bottom.mul(rt));
  const nominal = divider(x, bottom, load);
  const low = divider(xMax, bottomMin, load);
  const high = divider(xMin, bottomMax, load);
  const slow = divider(xMax, bottomMax, load);
  const capMax = capNf * (1 + capacitorPct / 100);
  const levels = 2 ** bits,
    lsb = new D(referenceV).div(levels);
  const span = new D(p.maxV).minus(p.minV);
  const value = (v: number, d = nominal) => d.n.mul(v).div(d.d).toNumber();
  const code = (v: number) =>
    Math.min(levels - 1, Math.max(0, nominal.n.mul(v).divToInt(nominal.d.mul(lsb)).toNumber()));
  const worstLow = value(p.minV, p.minV < 0 ? high : low);
  const topRail = p.maxV > 0 ? high : low;
  const highMargin = topRail.d.mul(referenceV).minus(topRail.n.mul(p.maxV)).div(topRail.d).toNumber();
  const railMarginV = Math.min(worstLow, highMargin);
  const minSpanLsb = span.mul(low.n).div(low.d.mul(lsb)).toNumber();
  const resolutionMarginLsb = span.mul(low.n).minus(low.d.mul(lsb)).div(low.d.mul(lsb)).toNumber();
  const tauUs = nominal.rth * capNf;
  const cutoffHz = 1e6 / (2 * Math.PI * tauUs);
  const minCutoffHz = 1e6 / (2 * Math.PI * slow.rth * capMax);
  const k = span.times(2).div(lsb).toNumber();
  const y = bottomMax.mul(load).div(bottomMax.plus(load)).toNumber();
  const settleUs = worstSettling(xMin.toNumber(), xMax.toNumber(), y, capMax, k);
  const settlingMarginUs = dynamicMargin(acquisitionUs, settleUs);
  const bandwidthMarginHz = dynamicMargin(minCutoffHz, bandwidthHz);
  const checks = [
    {
      label: 'ADC rails',
      margin: railMarginV,
      unit: 'V',
      issue: worstLow <= highMargin ? 'Lower rail' : 'Upper rail',
    },
    { label: 'Step settling', margin: settlingMarginUs, unit: 'µs', issue: 'Acquisition time' },
    { label: 'Filter bandwidth', margin: bandwidthMarginHz, unit: 'Hz', issue: 'Bandwidth' },
    { label: 'Span above 1 LSB', margin: resolutionMarginLsb, unit: 'LSB', issue: 'Resolution' },
  ];
  const status = checks.some((c) => c.margin < 0)
    ? 'fail'
    : checks.some((c) => c.margin === 0)
      ? 'limit'
      : 'pass';
  return {
    status,
    checks,
    issues: checks.filter((c) => c.margin <= 0).map((c) => c.issue),
    lowV: value(p.minV),
    highV: value(p.maxV),
    lowCode: code(p.minV),
    highCode: code(p.maxV),
    worstLowV: worstLow,
    worstHighV: value(p.maxV, topRail),
    railMarginV,
    settlingMarginUs,
    bandwidthMarginHz,
    cutoffHz,
    minCutoffHz,
    settleUs,
    tauUs,
    minSpanLsb,
    lsbMv: lsb.times(1000).toNumber(),
    inputStepMv: lsb.mul(1000).mul(nominal.d).div(nominal.n).toNumber(),
    utilisationPct: span.mul(nominal.n).mul(100).div(nominal.d.mul(referenceV)).toNumber(),
    gain: nominal.gain,
    rthKohm: nominal.rth,
  } as const;
}

export type SensorResult = ReturnType<typeof calculate>;
export function evaluateSensor(plan: SensorPlan): SensorResult | { status: 'invalid'; error: string } {
  try {
    return calculate(plan);
  } catch (e) {
    return { status: 'invalid', error: e instanceof Error ? e.message : 'Check the sensor inputs.' };
  }
}

function checkSize(text: string) {
  if (
    typeof text !== 'string' ||
    text.length > SENSOR_FILE_MAX_BYTES ||
    new TextEncoder().encode(text).length > SENSOR_FILE_MAX_BYTES
  )
    throw new Error('Choose a sensor JSON file up to 32 KB.');
}
export function encodeSensor(plan: SensorPlan, comparison: SensorPlan | null = null): string {
  validate(plan);
  if (comparison !== null) validate(comparison);
  const text = JSON.stringify({ schema: 'sensor-chain', version: SENSOR_VERSION, plan, comparison }, null, 2);
  checkSize(text);
  return text;
}
export function decodeSensor(text: string): SensorDocument {
  checkSize(text);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid sensor JSON file.');
  }
  if (
    !exact(data, ['schema', 'version', 'plan', 'comparison']) ||
    data.schema !== 'sensor-chain' ||
    data.version !== SENSOR_VERSION
  )
    throw new Error('Unsupported sensor file or model version.');
  validate(data.plan);
  if (data.comparison !== null) validate(data.comparison);
  return { plan: data.plan, comparison: data.comparison };
}

// Try the current upper resistor first, then E12 substitutes ordered by
// multiplicative change. Reducing C monotonically improves both timing
// checks. Keep the largest lower E12 value that clears both constraints.
const standardValues = Array.from({ length: 9 }, (_, i) =>
  [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82].map((n) => Number(`${n}e${i - 4}`)),
)
  .flat()
  .concat(1e6);

export function suggestSensor(plan: SensorPlan) {
  const original = evaluateSensor(plan);
  if (original.status === 'invalid' || original.status === 'pass' || plan.minV <= 0) return null;
  const distance = (v: number) => Math.abs(Math.log(v / plan.topKohm));
  const options = [
    plan.topKohm,
    ...standardValues.filter((v) => v !== plan.topKohm).sort((a, b) => distance(a) - distance(b)),
  ];
  for (const topKohm of options) {
    const trial = { ...plan, topKohm };
    const check = calculate(trial);
    if (check.status === 'pass') return trial;
    if (check.railMarginV <= 0 || check.minSpanLsb <= 1) continue;
    const limit =
      plan.capNf * Math.min(1, check.minCutoffHz / plan.bandwidthHz, plan.acquisitionUs / check.settleUs);
    const capNf = standardValues.findLast((v) => v < limit * (1 - 64 * Number.EPSILON));
    if (capNf === undefined) continue;
    const next = { ...trial, capNf };
    if (calculate(next).status === 'pass') return next;
  }
  return null;
}
