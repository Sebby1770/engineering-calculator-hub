import { useState } from 'react';
import { marginOf, nearest, type MapPoint, type Study, type Target } from '@/lib/designLab';
import { signedValue, statusNames } from '@/lib/planChecks';
import { dominates, type Goal, type Preferences, type tradeoffs } from '@/lib/labTradeoffs';

export type Trade = ReturnType<typeof tradeoffs>;
export type GoalControls = { preferences: Preferences; update: (p: Preferences) => void };

export function Priorities({ study, preferences, update }: GoalControls & { study: Study }) {
  return (
    <div className="trade-goals">
      {(['x', 'y'] as const).map((key) => {
        const axis = study[key];
        return (
          <label key={key}>
            {axis.label}
            <select
              aria-label={axis.label + ' goal'}
              value={preferences[key]}
              onChange={(e) => update({ ...preferences, [key]: e.target.value as Goal })}
            >
              <option value="min">Minimise</option>
              <option value="max">Maximise</option>
              <option value="hold" disabled={preferences[key === 'x' ? 'y' : 'x'] === 'hold'}>
                Hold at {axis.value} {axis.unit}
              </option>
            </select>
          </label>
        );
      })}
    </div>
  );
}

export function FrontierGuide({
  trade,
  study,
  current,
  preferences,
  select,
}: {
  trade: Trade;
  study: Study;
  current: MapPoint;
  preferences: Preferences;
  select: (i: number) => void;
}) {
  const { frontier, missing, eligible } = trade;
  const index = frontier.indexOf(current);
  const better = frontier.filter((p) => dominates(p, current, preferences));
  const match = nearest(study, better.length ? better : frontier, current);
  return (
    <>
      <p className="map-caption" id="map-help">
        A frontier point clears every limit. No other fit in the chosen range improves one goal without giving
        up the other. Only the dots were tested.
      </p>
      <div className="trade-guide" role="status">
        {missing
          ? 'The held value is outside the samples. Edit the range to include it.'
          : !frontier.length
            ? 'No samples meet these requirements. Check the ranges, goals and reserve.'
            : index >= 0
              ? `Frontier point ${index + 1} of ${frontier.length} · ${current.x} ${study.x.unit} / ${current.y} ${study.y.unit}`
              : !eligible(current)
                ? 'This sample is outside the held value.'
                : current.verdict !== 'pass'
                  ? 'This sample does not clear every limit.'
                  : 'Another fit improves at least one goal with no penalty to the other.'}
      </div>
      {!!frontier.length && (
        <div className="lab-choices no-print">
          {index < 0 && match ? (
            <button onClick={() => select(match.index)}>
              {better.length ? 'Show a better fit' : 'Nearest frontier point'}
            </button>
          ) : (
            <>
              <button disabled={index <= 0} onClick={() => select(frontier[index - 1].index)}>
                ← Previous
              </button>
              <button
                disabled={index >= frontier.length - 1}
                onClick={() => select(frontier[index + 1].index)}
              >
                Next →
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function Shortlist({
  study,
  cells,
  trade,
  preferences,
  update,
  current,
  target,
  select,
  download,
}: GoalControls & {
  study: Study;
  cells: MapPoint[];
  trade: Trade;
  current: MapPoint;
  target: Target;
  select: (i: number) => void;
  download: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { pins } = preferences;
  const options = pins.map((i) => cells[i]);
  const { x, y } = study;
  const checks = new Map<string, MapPoint['checks'][number]>();
  for (const option of options) {
    for (const check of option.checks) {
      const key = JSON.stringify([check.label, check.unit]);
      if (!checks.has(key) || check.status !== 'pass') checks.set(key, check);
    }
  }
  const rank = (m: MapPoint['checks'][number]) =>
    m.label === target.metric.label ? 0 : m.status !== 'pass' ? 1 : 2;
  const metrics = [...checks.values()].sort((a, b) => rank(a) - rank(b));
  const count = Math.max(5, metrics.filter((m) => rank(m) < 2).length);
  return (
    <section id="lab-shortlist" className="lab-box lab-shortlist" aria-label="Shortlist">
      <div className="lab-line">
        <h2>Compare {options.length === 1 ? 'a sample' : options.length + ' samples'}</h2>
        <div className="lab-actions no-print">
          <button className="hub-secondary" onClick={download}>
            Comparison CSV ↓
          </button>
          <button className="lab-link" onClick={() => update({ ...preferences, pins: [] })}>
            Clear shortlist
          </button>
        </div>
      </div>
      <p>
        Margins include all model checks. The study also requires {target.metric.label} above {target.minimum}{' '}
        {target.metric.unit}. The passing radius counts steps in each direction around the sample.
      </p>
      <div className="trade-table" tabIndex={0} role="region" aria-label="Sample comparison">
        <table>
          <caption className="sr-only">Shortlisted inputs and constraint margins</caption>
          <thead>
            <tr>
              <th scope="col">Design</th>
              {options.map((c, i) => (
                <th scope="col" key={c.index}>
                  <button className="lab-link" aria-pressed={c === current} onClick={() => select(c.index)}>
                    Option {'ABCD'[i]}
                    <span className="no-print"> ↑</span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[x, y].map((axis, i) => (
              <tr key={axis.key}>
                <th scope="row">
                  {axis.label} <span>{axis.unit}</span>
                </th>
                {options.map((c) => (
                  <td key={c.index}>{i ? c.y : c.x}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Study result</th>
              {options.map((c) => (
                <td key={c.index} data-status={c.verdict}>
                  {statusNames[c.verdict]}
                </td>
              ))}
            </tr>
            {preferences.view === 'trade' && (
              <tr>
                <th scope="row">On frontier</th>
                {options.map((c) => (
                  <td key={c.index}>
                    {trade.frontier.includes(c) ? 'Yes' : trade.eligible(c) ? 'No' : 'Outside hold'}
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <th scope="row">
                Passing radius <span>steps</span>
              </th>
              {options.map((c) => (
                <td key={c.index}>{c.verdict === 'pass' ? c.buffer : '—'}</td>
              ))}
            </tr>
            {metrics.slice(0, expanded ? undefined : count).map((m, i) => (
              <tr key={i}>
                <th scope="row">
                  {m.label} <span>{m.unit}</span>
                </th>
                {options.map((c) => {
                  const n = marginOf(c, m);
                  return (
                    <td
                      key={c.index}
                      data-status={n === undefined ? undefined : n < 0 ? 'fail' : n === 0 ? 'limit' : 'pass'}
                    >
                      {n === undefined ? '—' : signedValue(n)}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr className="no-print">
              <td />
              {options.map((c, i) => (
                <td key={c.index}>
                  <button
                    className="lab-link"
                    aria-label={'Remove option ' + 'ABCD'[i]}
                    onClick={() => update({ ...preferences, pins: pins.filter((k) => k !== c.index) })}
                  >
                    Remove
                  </button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {metrics.length > count && (
        <button className="lab-link no-print" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show key checks' : 'Show all ' + metrics.length + ' checks'}
        </button>
      )}
      <p className="no-print">
        Select an option above to inspect it or open it in the planner. Study JSON keeps this list. Changing
        ranges or examples starts a new list.
      </p>
    </section>
  );
}
