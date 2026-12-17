import type { EngineeringToolField } from '@/data/professionalCalculators';
import type { FormulaRun } from '@/lib/workspace';
import CalcInput from '@/components/ui/CalcInput';

interface InputProps {
  fields: EngineeringToolField[];
  values: Record<string, string>;
  update: (changes: Record<string, string>) => void;
}

// Keep the designed pair available when switching to analysis, including after replay.
export function dividerPair(run: FormulaRun) {
  if (!run.inputs.some((field) => field.id === 'mode' && field.numericValue === 0)) return {};
  return Object.fromEntries(run.outputs
    .filter((field) => field.id === 'r1Kohm' || field.id === 'r2Kohm')
    .map((field) => [field.id, String(field.numericValue)]));
}

export function DividerInputs({ fields, values, update }: InputProps) {
  const modes = fields.find((field) => field.id === 'mode')?.options;
  return (
    <>
      <div role="group" aria-label="Voltage divider mode" className="mb-5 inline-flex rounded-xl border border-surface-200 bg-surface-50 p-1 dark:border-surface-700 dark:bg-surface-800">
        {modes?.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => update({ mode: String(value) })}
            aria-pressed={Number(values.mode) === value}
            className="rounded-lg px-4 py-2 text-sm font-semibold text-surface-600 aria-pressed:bg-white aria-pressed:text-brand-700 aria-pressed:shadow-sm dark:text-surface-300 dark:aria-pressed:bg-surface-900 dark:aria-pressed:text-brand-300"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.filter((field) => !field.options).map((field) => (
          <CalcInput key={field.id} label={field.label} unit={field.unit} min={field.min} max={field.max}
            step="any" value={values[field.id]} onChange={(value) => update({ [field.id]: value })} />
        ))}
      </div>
      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-surface-600 dark:text-surface-300">
        <input
          type="checkbox"
          checked={values.loadEnabled === '1'}
          onChange={(event) => update({ loadEnabled: event.target.checked ? '1' : '0' })}
          className="h-4 w-4 rounded border-surface-300 text-brand-600 focus:ring-brand-500"
        />
        Include load resistance in the design
      </label>
      <p className="mt-2 text-xs leading-relaxed text-surface-600 dark:text-surface-300">
        {values.mode === '0'
          ? 'Searches E24 pairs from 10 Ω to 10 MΩ and balances voltage accuracy with the preferred source current.'
          : 'Includes loading, tolerance corners, dissipation and Thevenin output resistance.'}
      </p>
    </>
  );
}

export function ResistorInputs({ fields, values, update }: InputProps) {
  const resistors = fields.filter((field) => field.id !== 'count');
  const count = resistors.length;
  const remove = (index: number) => {
    const changes: Record<string, string> = { count: String(count - 1) };
    for (let i = index; i < count - 1; i++) changes[resistors[i].id] = values[resistors[i + 1].id];
    update(changes);
  };
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {resistors.map(({ id, label, unit }, index) => (
          <div key={id} className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <CalcInput label={label} unit={unit} step="any" min={0} value={values[id]} onChange={(value) => update({ [id]: value })} />
            </div>
            {count > 2 && (
              <button type="button" aria-label={`Remove ${label}`} onClick={() => remove(index)}
                className="rounded-md px-3 py-3 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30">
                ✕
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={count >= 10}
          onClick={() => update({ count: String(count + 1), [`r${count + 1}`]: '' })}
          className="rounded-lg border border-surface-300 px-4 py-2 text-sm font-medium hover:bg-surface-100 disabled:opacity-50 dark:border-surface-700 dark:hover:bg-surface-800">
          + Add Resistor
        </button>
        <span className="text-sm text-surface-600 dark:text-surface-300" role="status">{count} of 10 resistors</span>
      </div>
    </>
  );
}
