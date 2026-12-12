import type { EngineeringOutput } from './engineeringCalculations';

type OutputValue = EngineeringOutput['value'];
export type ComparableOutput = Pick<EngineeringOutput, 'label' | 'value'> & Partial<EngineeringOutput>;

export interface ComparedOutput {
  id?: string;
  quantityKind?: string;
  label: string;
  unit?: string;
  baseline?: OutputValue;
  current?: OutputValue;
  baselineNumber?: number;
  currentNumber?: number;
}

export function compareOutputs(baseline: ComparableOutput[], current: ComparableOutput[]) {
  const rows = new Map<string, ComparedOutput>();
  for (const [column, outputs] of [['baseline', baseline], ['current', current]] as const) {
    for (const { id, quantityKind, label, unit, value, numericValue } of outputs) {
      // Legacy rows have no stable identity and can only be paired with other legacy rows.
      const key = JSON.stringify([id ?? null, id ? null : label, quantityKind, unit]);
      const row: ComparedOutput = rows.get(key) ?? { id, label, quantityKind, unit };
      row[column] = value;
      if (column === 'current') row.currentNumber = numericValue;
      else row.baselineNumber = numericValue;
      rows.set(key, row);
    }
  }
  return Array.from(rows.values());
}

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export function outputChange(row: ComparedOutput): number | 'Changed' | 'Same' | null {
  const { baseline, current, baselineNumber, currentNumber } = row;
  if (baseline === undefined || current === undefined) return null;
  if (baselineNumber !== undefined || currentNumber !== undefined) {
    if (baselineNumber === undefined || currentNumber === undefined) return null;
    const difference = currentNumber - baselineNumber;
    return Number.isFinite(difference) ? difference : null;
  }

  const before = String(baseline).trim();
  const after = String(current).trim();
  if ([before, after].some((value) => value === '' || value === '—')) return null;
  // Only legacy snapshots need a displayed-value fallback. Current codes and ranges are categorical.
  if (!row.id && DECIMAL.test(before) && DECIMAL.test(after)) {
    const difference = Number(after) - Number(before);
    return Number.isFinite(difference) ? difference : null;
  }
  return before === after ? 'Same' : 'Changed';
}
