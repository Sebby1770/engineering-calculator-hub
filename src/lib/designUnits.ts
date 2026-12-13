import { convertUnits, unitGroups } from './unitConversion.ts';

// Preserve the physical quantity even when two definitions share a scale.
// For example, a pressure-equivalent unit can express stress or shear modulus.
const groups: Record<string, string> = {
  length: 'Length',
  torque: 'Torque',
  power: 'Power',
  energy: 'Energy',
  temperature: 'Temperature',
  temperatureDifference: 'Temperature difference',
  stress: 'Pressure',
  shearModulus: 'Pressure',
};

// Each entry gives the number of base units per displayed unit.
const scales: Record<string, Record<string, number>> = {
  fraction: { '%': 0.01, '1': 1 },
  massFlow: { 'kg/s': 1, 'kg/min': 1 / 60, 'kg/h': 1 / 3600 },
  specificHeat: { 'kJ/(kg·K)': 1000, 'J/(kg·K)': 1 },
  count: { teeth: 1 },
  rotationalSpeed: { rpm: 1, 'rad/s': 60 / (2 * Math.PI) },
  angle: { '°': Math.PI / 180, rad: 1 },
  flowSensitivity: { 'kg/s/pp': 1 },
  powerSensitivity: { 'kW/pp': 1 },
};

export function designUnits(kind: string): string[] {
  if (Object.hasOwn(scales, kind)) return Object.keys(scales[kind]);
  if (!Object.hasOwn(groups, kind)) throw new Error(`Unknown quantity kind “${kind}”.`);
  const symbols = unitGroups[groups[kind]].map((unit) => unit.symbol);
  if (kind === 'stress' || kind === 'shearModulus') return ['Pa', 'kPa', 'MPa', 'GPa', 'psi'];
  if (kind === 'temperatureDifference') return ['K', ...symbols];
  return symbols;
}

export function convertDesignValue(value: number, kind: string, from: string, to: string): number {
  if (!Number.isFinite(value)) throw new Error('Enter a finite number.');
  const allowed = designUnits(kind);
  if (!allowed.includes(from) || !allowed.includes(to)) {
    throw new Error(`Cannot convert ${from} to ${to} for ${kind}.`);
  }
  if (from === to && kind !== 'temperature') return value;
  if (Object.hasOwn(scales, kind)) {
    const factors = scales[kind];
    const result = value * (factors[from] / factors[to]);
    if (!Number.isFinite(result) || (value !== 0 && result === 0)) {
      throw new Error('The converted number is outside the supported range.');
    }
    return result;
  }
  const normalise = (unit: string) => kind === 'temperatureDifference' && unit === 'K' ? 'ΔK' : unit;
  return convertUnits({
    quantity: groups[kind],
    from: normalise(from),
    to: normalise(to),
    value: String(value),
  }).result;
}

interface Quantity {
  quantityKind: string;
  unit: string;
}

export function convertLinkedValue(source: Quantity & { value: number }, target: Quantity) {
  if (source.quantityKind !== target.quantityKind) {
    throw new Error(`Cannot link ${source.quantityKind} to ${target.quantityKind}. The quantity kinds differ.`);
  }
  return convertDesignValue(source.value, target.quantityKind, source.unit, target.unit);
}
