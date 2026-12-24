import { useEffect, useMemo, useState } from 'react';
import type { EngineeringToolDefinition } from '@/data/professionalCalculators';
import type { FormulaRun } from '@/lib/workspace';
import {
  studyEvaluator,
  studyGrid,
  studyLabel,
  studySetup,
  studyResults,
  studyCsv,
  type StudyGoal,
  type StudyInput,
  type StudySample,
} from '@/lib/formulaStudy';
import StudyPlot from './StudyPlot';
import './formulaStudy.css';

type Props = {
  definition: EngineeringToolDefinition;
  run: FormulaRun;
  hasBaseline: boolean;
  apply: (id: string, x: number, compare: boolean) => void;
};

function numberValue(s: string) {
  return s.trim() === '' ? NaN : Number(s);
}

// E24 divider sizing can search thousands of candidate pairs per input.
// Yield between batches, discard superseded work, and reuse each run across outputs.
function useSamples(
  definition: EngineeringToolDefinition,
  run: FormulaRun,
  input: StudyInput,
  start: string,
  end: string,
  count: number,
) {
  const request = useMemo(() => {
    try {
      const grid = studyGrid(numberValue(start), numberValue(end), count, input.integer);
      return { grid, runPoint: studyEvaluator(definition, run, input) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Check the study settings.' };
    }
  }, [definition, run, input, start, end, count]);
  const [result, setResult] = useState<{ request: typeof request; samples: StudySample[] }>();
  useEffect(() => {
    const { grid, runPoint } = request;
    if (!grid || !runPoint) return;
    const samples: StudySample[] = [];
    const advance = () => {
      const stop = performance.now() + 12;
      do {
        samples.push(runPoint(grid[samples.length]));
      } while (samples.length < grid.length && performance.now() < stop);
      if (samples.length === grid.length) setResult({ request, samples });
      else timer = window.setTimeout(advance, 0);
    };
    let timer = window.setTimeout(advance, 60);
    return () => window.clearTimeout(timer);
  }, [request]);
  return { samples: result?.request === request ? result.samples : undefined, error: request.error };
}

function download(name: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export default function FormulaStudy({ definition, run, hasBaseline, apply }: Props) {
  const config = useMemo(() => studySetup(definition, run), [definition, run]);
  const [input, setInput] = useState(config.input);
  const [output, setOutput] = useState(config.output);
  const [start, setStart] = useState(String(input.start));
  const [end, setEnd] = useState(String(input.end));
  const [count, setCount] = useState(definition.inputLayout === 'divider' ? 11 : 21);
  const [mode, setMode] = useState<'none' | StudyGoal['mode']>('none');
  const [threshold, setThreshold] = useState(String(Number(output.numericValue.toPrecision(12))));
  const [selected, setSelected] = useState<number>();
  const { samples, error } = useSamples(definition, run, input, start, end, count);
  const goal = mode === 'none' ? undefined : { mode, value: numberValue(threshold) };
  const issue = error || (goal && !Number.isFinite(goal.value) ? 'Enter a finite goal value.' : '');
  const result = samples && !issue ? studyResults(samples, output, goal) : undefined;
  function vary(next: StudyInput) {
    setInput(next);
    setStart(String(next.start));
    setEnd(String(next.end));
    setSelected(undefined);
  }
  const index =
    selected ??
    result?.points.reduce(
      (best, p, i, points) =>
        Math.abs(p.x - input.current) < Math.abs(points[best].x - input.current) ? i : best,
      0,
    ) ??
    0;
  const point = result?.points[index];
  const invalid = result ? result.points.length - result.valid : 0;
  const status = point?.error ?? point?.warning;
  const jumps = result
    ? [
        { label: 'Minimum', index: result.min },
        { label: 'Maximum', index: result.max },
        { label: 'Closest within goal', index: result.closest },
      ].filter((j) => j.index >= 0)
    : [];

  return (
    <section aria-label="Parameter study" className="formula-study">
      <div className="fs-heading">
        <h3>Parameter study</h3>
        <button
          type="button"
          className="no-print"
          disabled={!result}
          onClick={() =>
            result &&
            download(run.calculatorSlug + '-study.csv', studyCsv(run, input, output, result.points, goal))
          }
        >
          Study CSV ↓
        </button>
      </div>
      <p>Vary one input and keep the other calculator values fixed. Each dot is a separate calculation.</p>
      <div className="fs-fields fs-axes no-print">
        <label>
          Vary input
          <select
            value={input.id}
            onChange={(e) => vary(config.inputs.find((i) => i.id === e.target.value)!)}
          >
            {config.inputs.map((field) => (
              <option key={field.id} value={field.id}>
                {studyLabel(field)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Track output
          <select
            value={output.id}
            onChange={(e) => {
              const next = config.outputs.find((o) => o.id === e.target.value)!;
              setOutput(next);
              setMode('none');
              setThreshold(String(Number(next.numericValue.toPrecision(12))));
            }}
          >
            {config.outputs.map((field) => (
              <option key={field.id} value={field.id}>
                {studyLabel(field)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="fs-fields fs-samples no-print">
        <label>
          Start{input.unit ? ' · ' + input.unit : ''}
          <input
            aria-label="Range start"
            type="number"
            step={input.integer ? 1 : 'any'}
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setSelected(undefined);
            }}
          />
        </label>
        <label>
          End{input.unit ? ' · ' + input.unit : ''}
          <input
            aria-label="Range end"
            type="number"
            step={input.integer ? 1 : 'any'}
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setSelected(undefined);
            }}
          />
        </label>
        <label>
          Samples
          <select
            value={count}
            onChange={(e) => {
              setCount(Number(e.target.value));
              setSelected(undefined);
            }}
          >
            {[11, 21, 41, 81].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="fs-fields fs-goals no-print">
        <label>
          Output goal
          <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <option value="none">No goal</option>
            <option value="ceiling">At most ≤</option>
            <option value="floor">At least ≥</option>
          </select>
        </label>
        {mode !== 'none' ? (
          <label>
            Goal value{output.unit ? ' · ' + output.unit : ''}
            <input
              aria-label="Goal value"
              type="number"
              step="any"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
            />
          </label>
        ) : (
          <button className="fs-restore" type="button" onClick={() => vary(input)}>
            Restore range
          </button>
        )}
      </div>

      {issue ? (
        <p className="fs-error" role="alert">
          {issue}
        </p>
      ) : !result || !point ? (
        <p role="status">Calculating samples…</p>
      ) : (
        <>
          <StudyPlot
            input={input}
            output={output}
            points={result.points}
            goal={goal}
            index={index}
            onSelect={setSelected}
          />
          <p role="status" className="fs-summary">
            {goal
              ? `${result.matching} of ${result.points.length} meet your goal`
              : `${result.valid} of ${result.points.length} calculated`}
            {invalid > 0 && <span className="fs-error"> · {invalid} invalid (×)</span>}
          </p>
          {input.integer && <p>Only distinct whole-number inputs are tested.</p>}
          <div className="fs-jumps no-print">
            {jumps.map((j) => (
              <button type="button" key={j.label} onClick={() => setSelected(j.index)}>
                {j.label}{' '}
                <b>
                  {Number(result.points[j.index].y!.toPrecision(5))} {output.unit}
                </b>
              </button>
            ))}
          </div>
          {status && <p className={point.error ? 'fs-error' : 'fs-warning'}>{status}</p>}
          <p>
            Values between samples are untested. Goals use unrounded outputs. Check other design limits
            separately.
          </p>
          <div className="fs-actions no-print">
            <button
              type="button"
              className="fs-primary"
              disabled={point.y === undefined}
              onClick={() => apply(input.id, point.x, false)}
            >
              Use sample
            </button>
            {!hasBaseline && (
              <button
                type="button"
                disabled={point.y === undefined}
                onClick={() => apply(input.id, point.x, true)}
              >
                Compare with current
              </button>
            )}
          </div>
          {hasBaseline && <p className="no-print">Using a sample keeps the pinned baseline.</p>}
          <details className="fs-table">
            <summary>All {result.points.length} samples</summary>
            <table>
              <caption className="sr-only">Parameter study results</caption>
              <thead>
                <tr>
                  <th>{studyLabel(input)}</th>
                  <th>{studyLabel(output)}</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {result.points.map((p, i) => (
                  <tr key={i} aria-current={i === index ? 'true' : undefined}>
                    <td>
                      <button
                        type="button"
                        onClick={() => setSelected(i)}
                        aria-label={`Inspect sample ${i + 1}`}
                      >
                        {p.x}
                      </button>
                    </td>
                    <td>{p.y ?? '—'}</td>
                    <td>
                      {p.error ??
                        (p.meets === undefined ? 'Calculated' : p.meets ? 'Meets goal' : 'Outside goal')}
                      {p.warning && (
                        <details>
                          <summary>Warning</summary>
                          {p.warning}
                        </details>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
