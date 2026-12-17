import type { EngineeringResult } from '@/lib/engineeringCalculations';
import { formatEngineering } from '@/lib/engineeringCalculations';
import type { CalculationInput } from '@/lib/workspace';
import { compareOutputs, outputChange, type ComparableOutput, type ComparedOutput } from '@/lib/scenarioComparison';

export interface CalculatedScenario {
  result: Omit<EngineeringResult, 'outputs'> & { outputs: ComparableOutput[] };
  inputs: CalculationInput[];
}

function displayChange(row: ComparedOutput) {
  const change = outputChange(row);
  if (typeof change !== 'number') return change ?? '—';
  const signed = `${change > 0 ? '+' : ''}${formatEngineering(change)}`;
  return row.unit === '%' ? <>{signed} <abbr title="percentage points">pp</abbr></> : signed;
}

export default function ScenarioComparison({
  baseline,
  current,
}: {
  baseline: CalculatedScenario;
  current: CalculatedScenario | null;
}) {
  const inputs = new Map(baseline.inputs.map((field) => [field.id, field]));
  for (const field of current?.inputs ?? []) inputs.set(field.id, field);
  const outputs = compareOutputs(baseline.result.outputs, current?.result.outputs ?? []);
  const hasHistoricalValues = outputs.some((row) => !row.id);
  return (
    <section aria-label="Scenario comparison" className="mt-6 overflow-hidden rounded-xl border border-surface-300 dark:border-surface-700">
      <div className="border-b border-surface-200 bg-surface-50 px-4 py-3 dark:border-surface-700 dark:bg-surface-800/50">
        <h3 className="font-display text-base font-bold text-surface-900 dark:text-white">Scenario comparison</h3>
        <p className="mt-1 text-sm text-surface-600 dark:text-surface-300">
          {current && current !== baseline
            ? 'Change is the current result minus the baseline. Numeric changes use full precision before rounding.'
            : 'Edit an input and calculate again to compare it with this baseline.'}
        </p>
        {hasHistoricalValues && (
          <p className="mt-1 text-sm">Historical results only retain displayed precision. Their changes are approximate.</p>
        )}
      </div>
      <table className="w-full table-fixed text-left text-xs tabular-nums sm:text-sm">
        <caption className="sr-only">Calculated outputs and changes from the baseline</caption>
        <thead className="text-surface-600 dark:text-surface-300">
          <tr>
            <th scope="col" className="w-[34%] px-2 py-2.5 sm:px-4">Output</th>
            <th scope="col" className="px-1 py-2.5">Baseline</th>
            <th scope="col" className="px-1 py-2.5">Current</th>
            <th scope="col" className="px-1 py-2.5">Change</th>
          </tr>
        </thead>
        <tbody>
          {outputs.map((row) => (
            <tr key={JSON.stringify([row.id ?? row.label, row.quantityKind, row.unit])} className="border-t border-surface-200 align-top dark:border-surface-700">
              <th scope="row" className="break-words px-2 py-2 font-medium sm:px-4">
                {row.label}
                {row.unit && <span className="block text-xs text-surface-500 dark:text-surface-400">{row.unit}</span>}
              </th>
              <td className="break-words px-1 py-2 font-mono">{row.baseline ?? '—'}</td>
              <td className="break-words px-1 py-2 font-mono">{row.current ?? '—'}</td>
              <td className="break-words px-1 py-2 font-mono font-semibold">{displayChange(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="border-t border-surface-200 px-3 py-2.5 dark:border-surface-700 sm:px-4">
        <summary className="cursor-pointer text-sm font-medium">Scenario inputs</summary>
        <table className="mt-2 w-full table-fixed text-left text-xs sm:text-sm">
          <caption className="sr-only">Inputs used in each calculation</caption>
          <thead>
            <tr>
              <th scope="col" className="w-2/5 py-2">Input</th>
              <th scope="col" className="px-1 py-2">Baseline</th>
              <th scope="col" className="px-1 py-2">Current</th>
            </tr>
          </thead>
          <tbody>
            {Array.from(inputs.values()).map((input) => (
              <tr key={input.id} className="border-t border-surface-200 align-top dark:border-surface-700">
                <th scope="row" className="break-words py-1.5 pr-2 font-medium">
                  {input.label}{input.unit && ` (${input.unit})`}
                </th>
                <td className="break-words px-1 py-1.5">{baseline.inputs.find((field) => field.id === input.id)?.value || '—'}</td>
                <td className="break-words px-1 py-1.5">
                  {current?.inputs.find((field) => field.id === input.id)?.value || '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
