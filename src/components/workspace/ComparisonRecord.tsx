import ScenarioComparison from '@/components/calculators/ScenarioComparison';
import type { SavedComparison } from '@/lib/workspace';

export default function ComparisonRecord({ comparison }: { comparison: SavedComparison }) {
  const { baseline, candidate } = comparison;
  return (
    <section className="mt-4 min-w-0 space-y-3 [overflow-wrap:anywhere]" aria-label="Saved comparison">
      <h3 className="font-display text-lg font-bold">Design rationale</h3>
      <p className="whitespace-pre-wrap text-sm">{comparison.rationale}</p>
      {comparison.alternative && <p className="whitespace-pre-wrap text-sm"><strong>Alternative considered</strong> {comparison.alternative}</p>}
      <ScenarioComparison baseline={{ result: baseline, inputs: baseline.inputs }} current={{ result: candidate, inputs: candidate.inputs }} />
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        {[baseline, candidate].map((run, index) => (
          <div key={run.id} className="min-w-0 rounded-lg border border-surface-200 bg-white p-3 dark:border-surface-700 dark:bg-surface-900">
            <h4 className="font-semibold">{index === 0 ? 'Baseline' : 'Candidate'}</h4>
            <p className="mt-1 text-xs text-surface-600 dark:text-surface-300">Equation {run.calculatorVersion} · Rules {run.ruleVersion}</p>
            <p className="mt-1 font-mono text-xs text-surface-600 dark:text-surface-400">{run.id}</p>
            <time className="text-xs text-surface-600 dark:text-surface-400" dateTime={run.createdAt}>{run.createdAt}</time>
            {run.warning && <p className="mt-3 rounded-md bg-amber-50 p-3 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"><strong>Warning</strong> {run.warning}</p>}
            <dl className="mt-3 hidden print:block">
              {run.inputs.map((input) => <div key={input.id}><dt className="inline">{input.label} </dt><dd className="inline">{input.value} {input.unit}</dd></div>)}
            </dl>
            <ol className="mt-3 space-y-2">
              {run.steps.map((step, i) => <li key={i}><strong>{step.label}</strong><code className="block whitespace-pre-wrap text-xs">{step.value}</code></li>)}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
