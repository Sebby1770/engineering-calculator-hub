import type { EngineeringOutput } from './engineeringCalculations';

type OutputValue = EngineeringOutput['value'];

export interface ComparedOutput {
  label: string;
  unit?: string;
  baseline?: OutputValue;
  current?: OutputValue;
}

export function compareOutputs(baseline: EngineeringOutput[], current: EngineeringOutput[]) {
  // A solve-for selector can change both the shape and order of the results.
  const rows = new Map<string, ComparedOutput>();
  for (const [column, outputs] of [['baseline', baseline], ['current', current]] as const) {
    for (const output of outputs) {
      const key = JSON.stringify([output.label, output.unit ?? '']);
      const row: ComparedOutput = rows.get(key) ?? { label: output.label, unit: output.unit };
      row[column] = output.value;
      rows.set(key, row);
    }
  }
  return Array.from(rows.values());
}

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function outputChange({ baseline, current }: ComparedOutput): number | 'Changed' | 'Same' | null {
  if (baseline === undefined || current === undefined) return null;
  const before = String(baseline).trim();
  const after = String(current).trim();
  if ([before, after].some((value) => value === '' || value === '—')) return null;

  // Some results are digit strings with special meaning, e.g. an ADC hex code or range.
  if (!DECIMAL.test(before) || !DECIMAL.test(after)) return before === after ? 'Same' : 'Changed';
  const difference = Number(after) - Number(before);
  return Number.isFinite(difference) ? difference : null;
}
