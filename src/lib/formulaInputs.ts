import type { EngineeringToolField } from '../data/professionalCalculators.ts';

// Share the same input contract across the form, verification links and saved evidence.
// A hidden value may be retained in the editor, but it must never influence a run.
export function activeFormulaFields(fields: EngineeringToolField[], values: Record<string, number | string>) {
  return fields.filter((field) => !field.activeWhen || field.activeWhen(values));
}

export function formulaQueryValues(fields: EngineeringToolField[], params: URLSearchParams) {
  const values: Record<string, string> = {};
  for (const field of fields) {
    const raw = params.get(field.id);
    values[field.id] = String(field.defaultValue);
    if (raw === null || raw.length > 100) continue;
    if (field.options) {
      // Pre-versioned voltage divider records use design/analyse and yes/no.
      const choice = field.options.find((option) => option.alias === raw || String(option.value) === raw);
      if (choice) values[field.id] = String(choice.value);
    } else if (Number.isFinite(Number(raw))) {
      values[field.id] = raw;
    }
  }
  return values;
}
