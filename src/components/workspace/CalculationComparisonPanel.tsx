'use client';

import { useMemo, useState } from 'react';
import type { WorkspaceEntry, WorkspaceProject } from '@/lib/workspace';
import { comparableCalculators, compareCalculations, type ChangeStatus } from '@/lib/calculationComparison';
import CalculationComparisonReport from './CalculationComparisonReport';

const selectStyle = 'mt-1.5 block w-full min-w-0 rounded-lg border border-surface-300 bg-white px-2 py-2 text-sm text-surface-900 focus:border-brand-500 dark:border-surface-700 dark:bg-surface-900 dark:text-white';
const statusStyle: Record<ChangeStatus, string> = {
  changed: 'text-amber-700 dark:text-amber-300',
  added: 'text-emerald-700 dark:text-emerald-300',
  removed: 'text-rose-700 dark:text-rose-300',
  unchanged: 'text-surface-500 dark:text-surface-400',
};

function CompareRuns({ projectName, entries }: { projectName: string; entries: WorkspaceEntry[] }) {
  const [baselineId, setBaselineId] = useState(entries[1].id);
  const [candidateId, setCandidateId] = useState(entries[0].id);
  const [showUnchanged, setShowUnchanged] = useState(false);
  const baseline = entries.find(entry => entry.id === baselineId);
  const candidate = entries.find(entry => entry.id === candidateId);
  const comparison = useMemo(
    () => baseline && candidate ? compareCalculations(baseline, candidate) : null,
    [baseline, candidate],
  );
  const rows = comparison?.rows ?? [];
  const changed = rows.filter(row => row.status !== 'unchanged');
  const visible = showUnchanged ? rows : changed;
  const selections = [
    { label: 'Baseline run', entry: baseline, other: candidate, select: setBaselineId },
    { label: 'Candidate run', entry: candidate, other: baseline, select: setCandidateId },
  ];
  return (
    <>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {selections.map(({ label, entry, other, select }) => (
          <label key={label} className="min-w-0 text-sm font-semibold text-surface-700 dark:text-surface-200">
            {label}
            <select className={selectStyle} value={entry?.id ?? ''} onChange={event => select(event.target.value)}>
              {!entry && <option value="">Choose a saved run</option>}
              {entries.map((item, index) => (
                <option key={item.id} value={item.id} disabled={item.id === other?.id}>
                  Run {entries.length - index} · {new Date(item.createdAt).toLocaleString()} · {item.result.slice(0, 60)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {comparison && baseline && candidate ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
            <p role="status" className="mr-auto text-sm font-semibold text-surface-800 dark:text-surface-100">
              {changed.length} {changed.length === 1 ? 'difference' : 'differences'} across {rows.length} compared fields
            </p>
            <button type="button" onClick={() => { setBaselineId(candidate.id); setCandidateId(baseline.id); }} className="rounded-lg border border-surface-300 px-3 py-1.5 text-xs font-semibold dark:border-surface-700">
              Swap runs
            </button>
            <CalculationComparisonReport projectName={projectName} baseline={baseline} candidate={candidate} rows={rows} unavailable={comparison.unavailable} />
          </div>
          {comparison.unavailable.length > 0 && (
            <p className="mt-3 text-sm text-surface-600 dark:text-surface-300">
              One or both runs lack saved evidence for {comparison.unavailable.join(', ')}. These fields are excluded from the comparison.
            </p>
          )}
          {changed.length < rows.length && (
            <label className="mt-3 inline-flex items-center gap-2 text-sm text-surface-600 dark:text-surface-300">
              <input type="checkbox" checked={showUnchanged} onChange={event => setShowUnchanged(event.target.checked)} />
              Show {rows.length - changed.length} unchanged fields
            </label>
          )}
          {visible.length > 0 && (
            <div className="mt-4 overflow-x-auto rounded-lg border border-surface-200 dark:border-surface-700">
              <table className="w-full table-fixed text-left text-sm">
                <caption className="sr-only">Saved calculation evidence, baseline compared with candidate</caption>
                <thead className="bg-surface-100 text-surface-600 dark:bg-surface-800 dark:text-surface-300">
                  <tr>{['Field', 'Baseline', 'Candidate'].map(label => <th key={label} scope="col" className="px-3 py-2 font-semibold">{label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-surface-200 dark:divide-surface-700">
                  {visible.map((row, index) => (
                    <tr key={index} className="align-top">
                      <th scope="row" className="break-words px-3 py-2 font-medium">
                        <span className="block text-xs text-surface-500 dark:text-surface-400">{row.group}</span>
                        {row.label}
                        <span className={'block text-xs font-semibold capitalize ' + statusStyle[row.status]}>{row.status}</span>
                      </th>
                      {[row.before, row.after].map((value, side) => (
                        <td key={side} className="whitespace-pre-wrap break-words px-3 py-2 font-mono text-xs leading-relaxed">
                          {value === null ? '—' : value || '(empty)'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : <p role="status" className="mt-4 text-sm">Choose two available runs to compare them.</p>}
    </>
  );
}

export default function CalculationComparisonPanel({ project }: { project: WorkspaceProject }) {
  const groups = useMemo(() => comparableCalculators(project.entries), [project.entries]);
  const [selected, setSelected] = useState('');
  if (!project.entries.length) return null;
  const slug = selected || groups.keys().next().value || '';
  const entries = groups.get(slug);
  return (
    <section aria-labelledby="compare-runs-heading" className="no-print mt-6 rounded-2xl border border-surface-200 p-4 dark:border-surface-700 sm:p-5">
      <h2 id="compare-runs-heading" className="font-display text-lg font-bold">Compare saved runs</h2>
      {groups.size === 0 ? (
        <p className="mt-2 text-sm text-surface-600 dark:text-surface-300">Save a second run of the same calculator to this project to compare inputs and results.</p>
      ) : (
        <>
          <label className="mt-3 block max-w-md text-sm font-semibold text-surface-700 dark:text-surface-200">
            Calculator to compare
            <select className={selectStyle} value={entries ? slug : ''} onChange={event => setSelected(event.target.value)}>
              {!entries && <option value="">Choose a calculator</option>}
              {Array.from(groups, ([key, runs]) => (
                <option key={key} value={key}>{runs[0].calculatorTitle} ({runs.length} runs)</option>
              ))}
            </select>
          </label>
          {entries && <CompareRuns key={slug} projectName={project.name} entries={entries} />}
        </>
      )}
    </section>
  );
}
