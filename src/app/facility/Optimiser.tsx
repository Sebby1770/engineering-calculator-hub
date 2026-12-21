import { useMemo, useState } from 'react';
import { evaluateFacility, type FacilityPlan, type FacilityResult } from '@/lib/facility';
import {
  MAX_BRANCHES,
  optimiseFacility,
  phaseLayout,
  upgradeCount,
  type FacilityFit,
} from '@/lib/facilityFit';
import { selectedCount } from '@/lib/rowPlanning';
import { Badge, fmt, signed } from '../capacity/metrics';
import { groupName, modeName, totalRacks, unit } from './Overview';

type Input = { plan: FacilityPlan; result: FacilityResult };
type Search = { source: FacilityPlan; fit: FacilityFit };
type Proposal = Extract<FacilityFit, { status: 'found' }>;

function ScheduleChange({ plan, candidate }: { plan: FacilityPlan; candidate: FacilityPlan }) {
  return (
    <div className="fit-rows">
      {candidate.rows.map(({ plan: row }, i) => {
        const original = plan.rows[i].plan;
        const changes = row.racks.map((r, j) =>
          r.upgraded === original.racks[j].upgraded
            ? r.upgraded
              ? 'kept'
              : 'base'
            : r.upgraded
              ? 'added'
              : 'removed',
        );
        const names = (type: string) =>
          row.racks
            .filter((_, j) => changes[j] === type)
            .map((r) => r.id)
            .join(', ');
        return (
          <div key={i}>
            <div className="cap-line">
              <b>{row.name}</b>
              <span>
                {selectedCount(original)} → {selectedCount(row)} of {row.racks.length}
              </span>
            </div>
            <div className="fit-strip" aria-hidden="true">
              {changes.map((change, j) => (
                <span key={j} className={change} title={row.racks[j].id + ' · ' + change} />
              ))}
            </div>
            {changes.includes('added') && <small>Upgrade {names('added')}</small>}
            {changes.includes('removed') && <small>Return to base · {names('removed')}</small>}
          </div>
        );
      })}
      <div className="fit-legend" aria-hidden="true">
        <span className="kept">Upgraded</span>
        <span className="added">Add</span>
        <span className="removed">Return to base</span>
        <span className="base">Base</span>
      </div>
    </div>
  );
}

function Preview({ plan, result, fit, apply }: Input & { fit: Proposal; apply: (p: FacilityPlan) => void }) {
  const [count, setCount] = useState(fit.maximum);
  const candidate = useMemo(() => phaseLayout(fit, count), [fit, count]);
  const replay = useMemo(() => evaluateFacility(candidate), [candidate]);
  const exact = fit.maximum === fit.upperBound;
  const changes = candidate.rows.reduce(
    (n, row, i) =>
      n + row.plan.racks.filter((r, j) => r.upgraded !== plan.rows[i].plan.racks[j].upgraded).length,
    0,
  );
  return (
    <>
      <div className="fit-grid">
        <div className="fit-phase">
          <div className="cap-line">
            <h3>
              {exact ? 'Maximum' : 'Best found'} · {fit.maximum} of {totalRacks(plan)} upgrades
            </h3>
            <Badge status={replay.status} />
          </div>
          {!exact && (
            <p>
              Search stopped after {fit.examined.toLocaleString('en-US')} branches. The maximum is between{' '}
              {fit.maximum} and {fit.upperBound}.
            </p>
          )}
          <div className="fit-count" role="status">
            <b>{count}</b> upgraded ·{' '}
            {replay.status === 'pass' ? fmt(replay.totalKw) + ' kW' : 'Check inputs'}
          </div>
          {fit.minimum < fit.maximum && (
            <>
              <input
                aria-label="Preview upgrade count"
                type="range"
                value={count}
                min={fit.minimum}
                max={fit.maximum}
                onChange={(e) => setCount(e.target.valueAsNumber)}
              />
              <div className="cap-line fit-ends">
                <span>{fit.minimum} fixed</span>
                <span>{fit.maximum} proposed</span>
              </div>
            </>
          )}
          <ScheduleChange plan={plan} candidate={candidate} />
        </div>
        <div className="fit-margin">
          <h3>Shared headroom · {modeName(plan)}</h3>
          {replay.status === 'pass' ? (
            <>
              <table>
                <caption className="sr-only">Operating margins before and after layout changes</caption>
                <thead>
                  <tr>
                    <th scope="col">Resource</th>
                    <th scope="col">Current</th>
                    <th scope="col">Preview</th>
                  </tr>
                </thead>
                <tbody>
                  {result.shared.map((item, i) => (
                    <tr key={item.id}>
                      <th scope="row">
                        {groupName(item)} <small>{unit(item)}</small>
                      </th>
                      <td className={item.status}>{signed(item.margin)}</td>
                      <td className="pass">
                        <b>{signed(replay.shared[i].margin)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p>Each rack, row and shared group has positive headroom in this preview.</p>
            </>
          ) : (
            <p role="alert">The model could not verify this count. Try another phase or check load ranges.</p>
          )}
        </div>
      </div>
      <div className="cap-line fit-apply">
        <span>
          {changes === 0
            ? 'This layout already matches your plan.'
            : `${changes} rack ${changes === 1 ? 'change' : 'changes'} · ${upgradeCount(plan)} → ${count} upgraded`}
        </span>
        <button
          className="cap-btn primary"
          disabled={replay.status !== 'pass' || changes === 0}
          onClick={() => apply(candidate)}
        >
          Apply layout
        </button>
      </div>
    </>
  );
}

export default function Optimiser({
  plan,
  result,
  update,
  undo,
  previous,
}: Input & { previous?: FacilityPlan; update: (p: FacilityPlan) => void; undo: () => void }) {
  const [retain, setRetain] = useState(false);
  const [search, setSearch] = useState<Search>();
  const [applied, setApplied] = useState<{ source: FacilityPlan; next: FacilityPlan }>();
  const fit = search?.source === plan ? search.fit : null;
  function apply(next: FacilityPlan) {
    setSearch(undefined);
    setApplied({ source: plan, next });
    update(next);
    document.getElementById('layout-search')?.scrollIntoView();
  }
  return (
    <section id="layout-search" aria-labelledby="fit-title" className="cap-box facility-section facility-fit">
      <div className="cap-line">
        <div>
          <h2 id="fit-title">Upgrade optimiser</h2>
          <p>Find the most rack upgrades that fit with the current modules and reserve.</p>
        </div>
        <div className="cap-actions">
          <label>
            <input
              type="checkbox"
              checked={retain}
              onChange={(e) => {
                setRetain(e.target.checked);
                setSearch(undefined);
              }}
            />{' '}
            Keep current upgrades
          </label>
          <button
            className={'cap-btn' + (fit ? '' : ' primary')}
            disabled={result.status === 'invalid'}
            aria-expanded={!!fit}
            onClick={() => setSearch(fit ? undefined : { source: plan, fit: optimiseFacility(plan, retain) })}
          >
            {fit ? 'Close preview' : 'Optimise layout'}
          </button>
        </div>
      </div>
      {applied?.next === plan && applied.source === previous && !fit && (
        <div className="cap-actions fit-success" role="status">
          Layout applied.{' '}
          <button
            className="cap-link"
            onClick={() => {
              setApplied(undefined);
              undo();
            }}
          >
            Undo layout
          </button>
        </div>
      )}
      {fit &&
        (fit.status === 'found' ? (
          <Preview fit={fit} plan={plan} result={result} apply={apply} />
        ) : (
          <p className="fit-message" role="status">
            {fit.message}
          </p>
        ))}
      <details>
        <summary>How layouts are chosen</summary>
        <p>
          The search maximises the number of upgraded racks under all local and shared limits. It keeps
          required upgrades and those that reduce or preserve demand. Select Keep current upgrades to lock in
          every existing upgrade.
        </p>
        <p>
          Within each row, the smallest increases in kW come first. Equal increases favour selected racks. The
          search considers up to {MAX_BRANCHES.toLocaleString('en-US')} branches. If the maximum remains
          uncertain, the preview shows a range.
        </p>
        <p>
          Drag the slider to stage the proposed upgrades in order of increasing additional power. Each phase
          is checked again. Applying a layout changes rack selections only.
        </p>
      </details>
    </section>
  );
}
