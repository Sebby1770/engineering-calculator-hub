import Link from 'next/link';
import LaunchLab from '@/components/lab/LaunchLab';
import { useState } from 'react';
import ToolIcon from '@/components/ui/ToolIcon';
import {
  changedInputs,
  statusNames,
  scenarioLabel,
  signedValue,
  type selectedCases,
} from '@/lib/projectReport';
import { planners } from '@/lib/savedPlans';
import { createReopenUrl } from '@/lib/workspace';
import type { LoadedReport } from './Report';

type Selection = ReturnType<typeof selectedCases>;

export function Summary({ selection, attention }: { selection: Selection; attention: Selection }) {
  const total = selection.length;
  const passed = total - attention.length;
  const failed = attention.filter((s) => s.scenario.status === 'fail').length;
  const atLimit = attention.filter((s) => s.scenario.status === 'limit').length;
  const counts = [passed, atLimit, failed, attention.length - failed - atLimit];
  const colours = ['#67ecc7', '#ffcf78', '#ff9789', '#b8c5e8'];
  const labels = ['Within limits', 'At limit', 'Over limit', 'Incomplete'];
  const problems = attention
    .filter((s) => s.scenario.status !== 'limit')
    .concat(attention.filter((s) => s.scenario.status === 'limit'));
  return (
    <section className="report-summary">
      <div className="report-gauge">
        <svg aria-hidden="true" viewBox="0 0 120 120">
          {counts.map((number, index) => {
            if (!number) return null;
            const fraction = (number / total) * 100;
            const start = (counts.slice(0, index).reduce((sum, n) => sum + n, 0) / total) * 100;
            return (
              <circle
                key={index}
                fill="none"
                stroke={colours[index]}
                strokeWidth="10"
                cx="60"
                cy="60"
                r="53"
                pathLength="100"
                transform="rotate(-90 60 60)"
                strokeDasharray={
                  Math.max(0.1, fraction - (fraction === 100 ? 0 : Math.min(1, fraction * 0.1))) + ' 100'
                }
                strokeDashoffset={-start}
              />
            );
          })}
          <text textAnchor="middle" x="60" y="62" fill="white" fontSize="26" fontWeight="600">
            {passed}/{total}
          </text>
          <text textAnchor="middle" x="60" y="78" fill="#c5def3" fontSize="10">
            within limits
          </text>
        </svg>
        <div>
          <div className="report-kicker">Selected cases</div>
          {counts.map((n, i) =>
            i === 3 && !n ? null : (
              <div className="report-legend" key={i}>
                <i style={{ background: colours[i] }} />
                {labels[i]}
                <b>{n}</b>
              </div>
            ),
          )}
        </div>
      </div>
      <div className="report-findings">
        <h2 role="status">
          {attention.length
            ? `${attention.length} ${attention.length === 1 ? 'case needs' : 'cases need'} attention`
            : 'All selected cases have headroom'}
        </h2>
        {!attention.length && (
          <p>
            Every active constraint has a positive margin. Switching to a pinned case updates these results.
          </p>
        )}
        {problems.slice(0, 3).map(({ item, scenario, checks }) => {
          const index = selection.findIndex((s) => s.item === item);
          return (
            <div className="report-finding" key={index}>
              <div>
                <strong>{item.title}</strong>
                <span>{scenario.error || checks[0]?.label}</span>
              </div>
              <b data-status={scenario.status}>
                {checks.length ? signedValue(checks[0].margin) + ' ' + checks[0].unit : 'Check inputs'}
              </b>
            </div>
          );
        })}
        {attention.length > 3 && <p>Plus {attention.length - 3} more below</p>}
      </div>
    </section>
  );
}

function CheckList({ row }: { row: Selection[number] }) {
  const [all, setAll] = useState(false);
  const { item, scenario, index } = row;
  const compareIndex = index ? 0 : 1;
  const comparison = item.scenarios[compareIndex];
  const basis = comparison?.checks ?? [];
  const key = (c: (typeof basis)[number]) => JSON.stringify([c.label, c.unit]);
  const lookup = new Map(basis.map((c) => [key(c), c]));
  const match = (c: (typeof basis)[number]) => lookup.get(key(c));
  const checks = [...scenario.checks];
  const present = new Set(checks.map(key));
  const other = basis.filter((b) => !present.has(key(b)));
  const changes = comparison ? changedInputs(comparison, scenario) : [];
  const isProblem = (c: (typeof basis)[number]) =>
    c.status !== 'pass' || (match(c)?.status ?? 'pass') !== 'pass';
  checks.sort((a, b) => Number(isProblem(b)) - Number(isProblem(a)));
  const visible = Math.max(5, checks.filter(isProblem).length);
  const excess = checks.length - visible;
  return (
    <div className="report-checks">
      <p>{scenario.description}</p>
      {changes.length > 0 && (
        <table>
          <caption className="sr-only">{item.title} input changes</caption>
          <thead>
            <tr>
              <th>Changed inputs</th>
              <th>{scenarioLabel(item, compareIndex)}</th>
              <th>{scenarioLabel(item, index)}</th>
            </tr>
          </thead>
          <tbody>
            {changes.slice(0, all ? undefined : 5).map(({ label, from, to }) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{from ?? '—'}</td>
                <td>{to ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {scenario.error && <p role="alert">{scenario.error}</p>}
      {checks.length > 0 && (
        <table>
          <caption className="sr-only">{item.title} constraint margins</caption>
          <thead>
            <tr>
              <th>Margin</th>
              {comparison && <th>{scenarioLabel(item, compareIndex)}</th>}
              <th>{scenarioLabel(item, index)}</th>
              {comparison && <th>Change</th>}
            </tr>
          </thead>
          <tbody>
            {checks.slice(0, all ? undefined : visible).map((c, i) => {
              const before = match(c);
              const change = before ? c.margin - before.margin : NaN;
              return (
                <tr key={i}>
                  <th scope="row">
                    {c.label} <small>{c.unit}</small>
                  </th>
                  {comparison && (
                    <td data-status={before?.status}>{before ? signedValue(before.margin) : '—'}</td>
                  )}
                  <td data-status={c.status}>
                    <b>{signedValue(c.margin)}</b>
                  </td>
                  {comparison && <td>{Number.isFinite(change) ? signedValue(change) : '—'}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {(excess > 0 || changes.length > 5) && (
        <>
          <button className="report-action no-print" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show key changes and margins' : 'Show all changes and margins'}
          </button>
          {!all && excess > 0 && <span className="report-print">+ {excess} other checks within limits</span>}
          {!all && changes.length > 5 && (
            <span className="report-print">+ {changes.length - 5} other input changes</span>
          )}
        </>
      )}
      {other.length > 0 && <p>{other.length} checks unique to the other case. Select it to inspect them.</p>}
      {comparison && (
        <p>Change is the selected margin minus the other margin. A dash means there is no matching value.</p>
      )}
    </div>
  );
}

export function Records({
  data,
  selection,
  filter,
  select,
}: {
  data: LoadedReport;
  selection: Selection;
  filter: boolean;
  select: (row: number, index: number) => void;
}) {
  const [open, setOpen] = useState<boolean[]>([]);
  return (
    <div className="report-records">
      {filter && selection.every((r) => r.scenario.status === 'pass') && (
        <p className="no-print">No selected cases need attention. Clear the filter to see every record.</p>
      )}
      {selection.map((row, i) => {
        const { item, scenario, index, checks } = row;
        const review = item.kind === 'review';
        const href =
          item.kind === 'review'
            ? {
                pathname: '/workbench',
                query: { review: data.reviewKeys[i] },
              }
            : {
                pathname: planners[item.kind].pathname,
                query: { project: data.project.id, savedPlan: item.id },
              };
        const issues = checks.filter((c) => c.status !== 'pass');
        const focus = issues[0] ?? checks[0];
        const expanded = open[i] ?? false;
        return (
          <article
            key={i}
            className={'report-item' + (filter && scenario.status === 'pass' ? ' report-hidden' : '')}
          >
            <div className="report-overview">
              <div className="report-source">
                <div className="report-kicker">{item.type}</div>
                <h3>{item.title}</h3>
                <span>{scenario.description}</span>
              </div>
              <div className="report-picker">
                <span className="report-print">{scenarioLabel(item, index)}</span>
                {item.scenarios.length > 1 ? (
                  <div role="group" aria-label={'Compare ' + item.title} className="no-print">
                    {item.scenarios.map((_, j) => (
                      <button key={j} aria-pressed={index === j} onClick={() => select(i, j)}>
                        {scenarioLabel(item, j)}
                      </button>
                    ))}
                  </div>
                ) : (
                  <span className="no-print">No pinned case</span>
                )}
              </div>
              <div className="report-outcome">
                <span data-status={scenario.status}>{statusNames[scenario.status]}</span>
                <div>
                  {focus
                    ? focus.label + ' · ' + signedValue(focus.margin) + ' ' + focus.unit
                    : scenario.error}
                </div>
                {issues.length > 1 && <small>+ {issues.length - 1} more at or over limit</small>}
              </div>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={'details-' + i}
                aria-label={'Inspect ' + item.title}
                className="report-detail no-print"
                onClick={() => {
                  const next = [...open];
                  next[i] = !expanded;
                  setOpen(next);
                }}
              >
                {expanded ? 'Hide' : 'Details'} <span aria-hidden="true">{expanded ? '−' : '+'}</span>
              </button>
            </div>
            <div id={'details-' + i} className={'report-detail-body' + (!expanded ? ' closed' : '')}>
              <CheckList row={row} />
              <div className="report-line">
                <span className="report-id">
                  {item.createdAt.slice(0, 10)} · SHA-256 {item.sha256.slice(0, 12)}…
                </span>
                <div className="report-actions no-print">
                  {item.kind !== 'review' && (
                    <LaunchLab kind={item.kind} encode={() => data.planTexts[i]} caseIndex={index} />
                  )}
                  {data.source === 'Local project' && (
                    <Link href={href} className="report-action no-print">
                      {review ? 'Open original review' : 'Open saved plan'}{' '}
                      <ToolIcon name="diagonal" size={14} />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function Evidence({ data }: { data: LoadedReport }) {
  if (!data.project.entries.length) return null;
  return (
    <section className="report-formulas">
      <h2>Calculation evidence</h2>
      <p className="report-hint">
        Replay compares the stored calculation with the current equations. The result is separate from the
        design limits above.
      </p>
      {data.project.entries.map((entry, i) => {
        const evidence = data.evidence[i];
        return (
          <article key={entry.id} className="report-item">
            <div className="report-line">
              <h3>{entry.calculatorTitle}</h3>
              <b data-status={evidence.state === 'Replayed' ? 'pass' : 'limit'}>{evidence.state}</b>
            </div>
            {evidence.baseline && <p>Baseline · {evidence.baseline}</p>}
            <p>
              {evidence.baseline ? 'Candidate · ' : ''}
              {evidence.summary}
            </p>
            {evidence.warning && <p className="report-hint">{evidence.warning}</p>}
            {data.source === 'Local project' && evidence.state === 'Replayed' && (
              <Link href={createReopenUrl(entry)} className="report-action no-print">
                Reopen calculation <ToolIcon name="diagonal" size={14} />
              </Link>
            )}
          </article>
        );
      })}
    </section>
  );
}
