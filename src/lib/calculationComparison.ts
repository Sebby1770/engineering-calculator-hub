import type { WorkspaceEntry } from './workspace';

export type ComparisonGroup = 'Calculation' | 'Input' | 'Output' | 'Step';
export type ChangeStatus = 'added' | 'removed' | 'changed' | 'unchanged';

export interface ComparisonRow {
  group: ComparisonGroup;
  label: string;
  before: string | null;
  after: string | null;
  status: ChangeStatus;
}

export function comparableCalculators(entries: WorkspaceEntry[]) {
  const groups = new Map<string, WorkspaceEntry[]>();
  for (const entry of entries) {
    const group = groups.get(entry.calculatorSlug);
    if (group) group.push(entry);
    else groups.set(entry.calculatorSlug, [entry]);
  }
  for (const [slug, group] of groups) {
    const ids = new Set(group.map(entry => entry.id));
    if (group.length < 2 || ids.size !== group.length) groups.delete(slug);
    else group.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }
  return groups;
}

interface Field {
  label: string;
  value: string;
  id?: string;
  unit?: string;
  reopenValue?: string;
}

// Outputs and worked steps have labels but no persistent IDs. Preserve repeated
// labels by matching their occurrences in capture order.
function indexFields(fields: Field[]) {
  const indexed = new Map<string, Field>();
  const counts = new Map<string, number>();
  for (const field of fields) {
    const key = field.id ?? field.label;
    const occurrence = counts.get(key) ?? 0;
    counts.set(key, occurrence + 1);
    indexed.set(JSON.stringify([key, occurrence]), field);
  }
  return indexed;
}

function displayValue(field: Field | undefined): string | null {
  if (!field) return null;
  const unit = field.unit ? ' ' + field.unit : '';
  const raw = field.reopenValue !== undefined && field.reopenValue !== field.value ? ' (' + field.reopenValue + ')' : '';
  return field.value + unit + raw;
}

export function compareCalculations(baseline: WorkspaceEntry, candidate: WorkspaceEntry) {
  if (baseline.id === candidate.id || baseline.calculatorSlug !== candidate.calculatorSlug) return null;

  const rows: ComparisonRow[] = [];
  const unavailable: string[] = [];

  function compareFields(group: ComparisonGroup, left?: Field[], right?: Field[]) {
    if (!left || !right) {
      unavailable.push(group === 'Step' ? 'worked steps' : group.toLowerCase() + 's');
      return;
    }
    const beforeFields = indexFields(left);
    const afterFields = indexFields(right);
    for (const key of new Set([...beforeFields.keys(), ...afterFields.keys()])) {
      const previous = beforeFields.get(key);
      const current = afterFields.get(key);
      const before = displayValue(previous);
      const after = displayValue(current);
      let status: ChangeStatus = 'unchanged';
      if (!previous) status = 'added';
      else if (!current) status = 'removed';
      else if (
        before !== after || previous.label !== current.label ||
        previous.value !== current.value || (previous.unit || '') !== (current.unit || '')
      ) status = 'changed';
      const label = previous && current && previous.label !== current.label
        ? previous.label + ' → ' + current.label
        : (current ?? previous)!.label;
      rows.push({ group, label, before, after, status });
    }
  }

  const summaryFields = (entry: WorkspaceEntry) => {
    const fields = [
      { label: 'Result', value: entry.result },
      { label: 'Formula', value: entry.formula },
    ];
    const details: [string, string | undefined][] = [
      ['Calculator version', entry.calculatorVersion], ['Mode', entry.mode],
      ['Design warning', entry.warning], ['Assumptions and notes', entry.note],
    ];
    for (const [label, value] of details) {
      if (value) fields.push({ label, value });
    }
    return fields;
  };
  compareFields('Calculation', summaryFields(baseline), summaryFields(candidate));
  compareFields('Input', baseline.inputs, candidate.inputs);
  compareFields('Output', baseline.outputs, candidate.outputs);
  compareFields('Step', baseline.steps, candidate.steps);
  return { rows, unavailable };
}
