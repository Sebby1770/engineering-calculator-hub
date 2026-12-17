'use client';

import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import CalcInput from '@/components/ui/CalcInput';
import CalcSelect from '@/components/ui/CalcSelect';
import WorkSteps from '@/components/ui/WorkSteps';
import { DividerInputs, ResistorInputs, dividerPair } from './ElectricalInputs';
import { activeFormulaFields, formulaQueryValues } from '@/lib/formulaInputs';
import ScenarioComparison from './ScenarioComparison';
import type { EngineeringToolDefinition } from '@/data/professionalCalculators';
import { readWorkspace, type CalculatorCapture, type FormulaRun } from '@/lib/workspace';
import { countAction } from '@/lib/pilotCounts';
import { calculateFormulaRun, captureRun, replayEvidence, runValues } from '@/lib/formulaRuns';

export default function EngineeringFormulaTool({
  definition,
  onResult,
}: {
  definition: EngineeringToolDefinition;
  onResult: (result: string | CalculatorCapture) => void;
}) {
  const formId = useId();
  const initialValues = useMemo(
    () => formulaQueryValues(definition.fields, new URLSearchParams()),
    [definition],
  );
  const [ready, setReady] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [scenario, setScenario] = useState<FormulaRun | null>(null);
  const [baseline, setBaseline] = useState<FormulaRun | null>(null);
  const [error, setError] = useState('');
  const [replayMessage, setReplayMessage] = useState('');
  const calculation = scenario;
  const fields = activeFormulaFields(definition.fields, values);
  const divider = definition.inputLayout === 'divider';
  const submitLabel = divider
    ? values.mode === '0' ? 'Find E24 pair' : 'Analyse divider'
    : definition.inputLayout ? 'Calculate' : 'Calculate design';

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setReady(true);
    const evidenceId = params.get('evidence');
    if (evidenceId) {
      try {
        const entry = readWorkspace().projects.flatMap((project) => project.entries)
          .find((item) => item.id === evidenceId && item.calculatorSlug === definition.slug);
        if (!entry) throw new Error('This record is unavailable on this device. Import the project backup first.');
        const { baseline, candidate } = replayEvidence(definition, entry);
        if (baseline) countAction('replays');
        setValues({ ...initialValues, ...runValues(candidate), ...(divider ? dividerPair(candidate) : {}) });
        setScenario(candidate);
        setBaseline(baseline);
        setReplayMessage(baseline ? 'Both runs matched the saved comparison.' : 'The result matched the saved calculation.');
        const capture = captureRun(candidate, baseline);
        if (capture.comparison && entry.comparison) {
          capture.comparison.rationale = entry.comparison.rationale;
          capture.comparison.alternative = entry.comparison.alternative;
        }
        onResult(capture);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'The saved calculation could not be replayed.');
      }
      return;
    }
    setValues(formulaQueryValues(definition.fields, params));
  }, [definition, divider, initialValues, onResult]);

  const editInputs = (changes: Record<string, string>) => {
    setValues((current) => ({ ...current, ...changes }));
    setScenario(null);
    setReplayMessage('');
    setError('');
    if (scenario) onResult('');
  };

  const calculate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      const next = calculateFormulaRun(definition, values);
      if (divider) setValues((current) => ({ ...current, ...dividerPair(next) }));
      setScenario(next);
      setError('');
      setReplayMessage('');
      onResult(captureRun(next, baseline));
    } catch (caught) {
      setScenario(null);
      setError(caught instanceof Error ? caught.message : 'Check the inputs and try again.');
      onResult('');
    }
  };

  const reset = () => {
    setValues(initialValues);
    setScenario(null);
    setBaseline(null);
    setReplayMessage('');
    setError('');
    onResult('');
  };

  return (
    <form noValidate onSubmit={calculate} aria-busy={!ready}>
      {divider ? (
        <DividerInputs fields={fields} values={values} update={editInputs} />
      ) : definition.inputLayout === 'resistors' ? (
        <ResistorInputs fields={fields} values={values} update={editInputs} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.id}>
              {field.options ? (
                <CalcSelect
                  label={field.label}
                  aria-describedby={field.help ? `${formId}-${field.id}-help` : undefined}
                  value={values[field.id] ?? ''}
                  onChange={(value) => editInputs({ [field.id]: value })}
                  options={field.options.map((option) => ({
                    value: String(option.value),
                    label: option.label,
                  }))}
                />
              ) : (
                <CalcInput
                  label={field.label}
                  aria-describedby={field.help ? `${formId}-${field.id}-help` : undefined}
                  unit={field.unit}
                  value={values[field.id] ?? ''}
                  onChange={(value) => editInputs({ [field.id]: value })}
                  min={field.min}
                  max={field.max}
                  step={field.step ?? 'any'}
                />
              )}
              {field.help && <p id={`${formId}-${field.id}-help`} className="mt-1.5 text-xs leading-relaxed text-surface-600 dark:text-surface-400">{field.help}</p>}
            </div>
          ))}
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" disabled={!ready} className="rounded-lg bg-brand-700 px-8 py-3 font-semibold text-white shadow-sm shadow-brand-500/20 transition-colors hover:bg-brand-800">
          {submitLabel}
        </button>
        <button
          type="button"
          disabled={!scenario && !baseline}
          onClick={() => {
            setBaseline(baseline ? null : scenario);
            setReplayMessage('');
            onResult(baseline && scenario ? captureRun(scenario, null) : '');
          }}
          className="rounded-lg border border-surface-300 px-4 py-3 text-sm font-semibold text-surface-700 transition-colors hover:bg-surface-50 disabled:opacity-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800"
        >
          {baseline ? 'Remove baseline' : 'Compare in a project'}
        </button>
        <button type="button" onClick={reset} className="rounded-lg border border-surface-300 px-5 py-3 text-sm font-semibold text-surface-600 transition-colors hover:bg-surface-50 dark:border-surface-700 dark:text-surface-300 dark:hover:bg-surface-800">
          Reset
        </button>
      </div>

      <p role="status" className="sr-only">
        {baseline && 'Baseline set. '}{calculation?.summary}
      </p>

      {error && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300" role="alert">
          {error}
        </div>
      )}

      {replayMessage && <p role="status" className="mt-4 text-sm font-medium text-emerald-700 dark:text-emerald-300">{replayMessage}</p>}
      {baseline && (
        <>
          <ScenarioComparison
            baseline={{ result: baseline, inputs: baseline.inputs }}
            current={scenario && scenario !== baseline ? { result: scenario, inputs: scenario.inputs } : null}
          />
          {baseline.warning && <p className="mt-3 text-sm text-amber-800 dark:text-amber-300"><strong>Baseline warning</strong> {baseline.warning}</p>}
        </>
      )}

      {calculation && (
        <div className="mt-6 animate-fade-in">
          {!baseline && divider && values.mode === '0' && (
            <h3 className="mb-3 font-semibold text-brand-800 dark:text-brand-200">Recommended E24 pair</h3>
          )}
          {!baseline && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {calculation.outputs.map((output, index) => (
                <div
                  key={`${output.label}-${index}`}
                  className={`rounded-xl border p-4 ${
                    output.emphasis
                      ? 'border-brand-300 bg-brand-50 dark:border-brand-800 dark:bg-brand-900/30'
                      : 'border-surface-200 bg-surface-50 dark:border-surface-700 dark:bg-surface-800/50'
                  }`}
                >
                  <p className="text-xs font-semibold uppercase tracking-wider text-surface-400">{output.label}</p>
                  <p className={`mt-2 break-words font-mono text-xl font-bold ${output.emphasis ? 'text-brand-800 dark:text-brand-200' : 'text-surface-900 dark:text-white'}`}>
                    {output.value}{output.unit ? ` ${output.unit}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}

          <WorkSteps title="Calculation trail" steps={calculation.steps} />

          {calculation.warning && scenario !== baseline && (
            <div className="mt-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <span className="mt-0.5 font-bold" aria-hidden="true">!</span>
              <p><strong>Design check:</strong> {calculation.warning}</p>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
