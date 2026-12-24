'use client';

import { useState } from 'react';
import type { ReplayCheck, runReplayChecks } from '@/lib/replayChecks';

type Run = ReturnType<typeof runReplayChecks>;
const status = { pass: 'Within limits', fail: 'Over limit', limit: 'At limit', invalid: 'Incomplete' };

function ReplayRow({ check }: { check: ReplayCheck }) {
  return (
    <details className="replay-case">
      <summary>
        <span>{check.name}</span>
        <span>
          {check.sample}
          {check.expectedStatus && <small>Expected design · {status[check.expectedStatus]}</small>}
        </span>
        <b className={check.matched ? 'verification-pass' : 'replay-error'}>
          {check.matched ? 'Matched' : 'Mismatch'}
        </b>
      </summary>
      <div className="replay-reading">
        {check.issue && <p className="replay-error">{check.issue}</p>}
        <p>
          {check.measuredVersion}
          {check.measuredVersion !== check.expectedVersion && ' · Expected ' + check.expectedVersion}
        </p>
        <table>
          <caption className="sr-only">{check.sample} measurements</caption>
          <thead>
            <tr>
              <th>Output</th>
              <th>Expected</th>
              <th>Measured</th>
            </tr>
          </thead>
          <tbody>
            {check.expectedStatus && (
              <tr>
                <th scope="row">Design outcome</th>
                <td>{status[check.expectedStatus]}</td>
                <td>{check.measuredStatus ? status[check.measuredStatus] : '—'}</td>
              </tr>
            )}
            {check.readings.map((r) => (
              <tr key={r.id}>
                <th scope="row">{r.label}</th>
                <td>
                  {r.expected ?? '—'} {r.unit}
                </td>
                <td>
                  {r.measured ?? '—'} {r.measuredUnit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>Relative tolerance {check.relativeTolerance}. Expected zero and text must match exactly.</p>
        <details>
          <summary>Input values</summary>
          <pre>{JSON.stringify(check.inputs, null, 2)}</pre>
        </details>
      </div>
    </details>
  );
}

function Measurements({ run }: { run: Run }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState(run.matched === run.checks.length ? 'all' : 'mismatch');
  const [limit, setLimit] = useState(10);
  const term = query.trim().toLowerCase();
  const results = run.checks.filter(
    (c) =>
      (filter === 'all' ||
        filter === c.kind ||
        (filter === 'mismatch' && !c.matched) ||
        (filter === 'shortfall' && c.expectedStatus === 'fail')) &&
      [c.name, c.sample, c.slug, ...c.readings.map((r) => r.label)].some((text) =>
        text.toLowerCase().includes(term),
      ),
  );
  return (
    <div className="replay-measurements">
      <div className="replay-controls">
        <input
          type="search"
          aria-label="Find a check"
          placeholder="Search cases and outputs"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setLimit(10);
          }}
        />
        <select
          aria-label="Filter checks"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setLimit(10);
          }}
        >
          <option value="all">All checks</option>
          <option value="formula">Formula cases</option>
          <option value="planner">Planner cases</option>
          <option value="shortfall">Expected shortfalls</option>
          <option value="mismatch">Mismatches</option>
        </select>
        <span role="status">
          {results.length} {results.length === 1 ? 'check' : 'checks'}
        </span>
      </div>
      {results.slice(0, limit).map((c) => (
        <ReplayRow key={c.slug + '-' + c.sample} check={c} />
      ))}
      {!results.length && (
        <p>
          {filter === 'mismatch' && run.matched === run.checks.length
            ? 'All replayed cases matched.'
            : 'No cases match this filter.'}
        </p>
      )}
      {results.length > limit && (
        <button className="hub-secondary" onClick={() => setLimit(limit + 10)}>
          Show {Math.min(10, results.length - limit)} more checks
        </button>
      )}
    </div>
  );
}

export default function ReplayPanel({ titles }: { titles: Record<string, string> }) {
  const [run, setRun] = useState<Run>();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function evaluate() {
    setBusy(true);
    setError('');
    try {
      const { runReplayChecks } = await import('@/lib/replayChecks');
      const next = runReplayChecks(titles);
      setRun(next);
      setOpen(next.matched !== next.checks.length);
    } catch {
      setRun(undefined);
      setError('Could not complete the checks. Reconnect if needed, reload and try again.');
    } finally {
      setBusy(false);
    }
  }
  function download() {
    if (!run) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' }));
    link.download = 'reference-checks.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }
  return (
    <section aria-label="On-device checks" className="replay-panel">
      <div className="replay-head">
        <div>
          <span className="replay-kicker">On this device</span>
          <h2 role="status">
            {busy
              ? 'Running checks…'
              : run
                ? run.matched + ' of ' + run.checks.length + ' cases matched'
                : 'Reproduce the reference results'}
          </h2>
          <p>
            {run
              ? run.formulaCount +
                ' formula cases · ' +
                run.plannerCount +
                ' planner cases · ' +
                run.createdAt.slice(11, 19) +
                ' UTC'
              : 'Run the current equations against fixed examples, including all four planners. Your projects stay private.'}
          </p>
        </div>
        <button disabled={busy} className="hub-secondary" onClick={evaluate}>
          <svg viewBox="0 0 16 16" aria-hidden="true" width="16" height="16">
            <path d="M4 2l10 6-10 6V2Z" fill="currentColor" />
          </svg>
          {run ? 'Run again' : 'Run checks'}
        </button>
      </div>
      {error && (
        <p className="replay-error" role="alert">
          {error}
        </p>
      )}
      {run && (
        <div className="replay-result">
          <p>
            Some designs exceed a limit on purpose. A match means the calculations agree with the expected
            values, including those shortfalls. These examples cover part of the library and do not certify a
            design.
          </p>
          <div className="replay-tools">
            <button
              className="hub-secondary"
              aria-expanded={open}
              aria-controls="replay-details"
              onClick={() => setOpen(!open)}
            >
              {open ? 'Hide measurements' : 'Inspect measurements'}
            </button>
            <button className="hub-secondary" onClick={download}>
              Download results (JSON) ↓
            </button>
          </div>
          <div id="replay-details" hidden={!open}>
            {open && <Measurements key={run.createdAt} run={run} />}
          </div>
        </div>
      )}
    </section>
  );
}
