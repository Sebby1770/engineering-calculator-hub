import { useId, useMemo } from 'react';
import {
  type FacilityPlan,
  type FacilityResult,
  type SharedCheck,
  expandPlant,
  findDeferral,
  evaluateFacility,
} from '@/lib/facility';
import { type RowPlan } from '@/lib/rowCapacity';
import { selectedCount } from '@/lib/rowPlanning';
import { Badge, fmt, labels, signed } from '../capacity/metrics';

export const modeName = (p: FacilityPlan) => (p.contingency ? 'N−1' : 'Normal');
export const unit = (c: SharedCheck) => (c.kind === 'water' ? 'kg/s' : 'kW');
export const groupName = (c: SharedCheck) =>
  c.kind === 'power' ? 'Power feed' : (c.kind === 'water' ? 'Water ' : 'Air ') + c.id;
export const totalRacks = (plan: FacilityPlan) => plan.rows.reduce((n, row) => n + row.plan.racks.length, 0);

function MiniBank({ row }: { row: RowPlan }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const across = Math.min(16, row.racks.length);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${across * 26 + 4} ${Math.ceil(row.racks.length / across) * 52}`}>
      <defs>
        <linearGradient id={id + 'case'} x1="0" y1="0" x2=".8" y2="1">
          <stop stopColor="#a6c3de" />
          <stop offset=".45" stopColor="#45678c" />
          <stop offset="1" stopColor="#18344f" />
        </linearGradient>
        <g id={id + 'unit'}>
          <path fill={`url(#${id}case)`} d="M1 7 7 2H26L20 7Z" />
          <path fill="#24486d" stroke="#6688a9" strokeWidth=".7" d="M20 7 26 2V42L20 47Z" />
          <rect x="1" y="7" width="19" height="40" rx="1" fill="#0a1c31" stroke="currentColor" />
          <path d="M3 10H18" stroke="currentColor" strokeWidth="2.1" />
          {Array.from({ length: 6 }, (_, j) => (
            <g key={j} transform={`translate(3 ${14 + j * 5})`}>
              <rect width="15" height="4" fill="#28435c" />
              <path stroke="currentColor" d="M1 2H9" />
              <circle cx="13" cy="2" r=".9" fill={j === 2 ? '#ffc45a' : '#42e9bb'} />
            </g>
          ))}
          <path fill="currentColor" opacity=".13" d="M2 8H19V46H2zM21 8 25 4V41L21 45Z" />
        </g>
      </defs>
      {row.racks.map((rack, i) => (
        <use
          key={i}
          href={'#' + id + 'unit'}
          x={(i % across) * 26}
          y={Math.floor(i / across) * 52}
          color={rack.upgraded ? '#63f7cb' : '#8ca9c9'}
        />
      ))}
    </svg>
  );
}

type Props = {
  plan: FacilityPlan;
  result: FacilityResult;
  selected: number;
  select: (index: number) => void;
  update: (plan: FacilityPlan) => void;
};
export function Overview({ plan, result, selected, select, update }: Props) {
  const valid = result.status !== 'invalid';
  const suggestion = expandPlant(plan, result);
  const preview = suggestion && evaluateFacility(suggestion);
  const deferral = useMemo(() => findDeferral(plan, result), [plan, result]);
  const issues = result.shared.filter((c) => c.status !== 'pass');
  const local = result.rows.flatMap((r, i) => (r.status !== 'pass' ? [plan.rows[i].plan.name] : []));
  const count = plan.rows.reduce((n, row) => n + selectedCount(row.plan), 0);
  return (
    <div className="cap-grid facility-overview">
      <section className="rack-stage hall">
        <div className="cap-line">
          <div>
            <div className="cap-eyebrow">IT load · {plan.name}</div>
            <div className="cap-load">
              {valid ? fmt(result.totalKw) : '—'} <small>kW</small>
            </div>
          </div>
          <div className="hall-stats">
            {plan.rows.length} {plan.rows.length === 1 ? 'row' : 'rows'} · {totalRacks(plan)} racks
            <br />
            <i />
            {count} upgraded
          </div>
        </div>
        <div className="hall-bus">
          {plan.rows.map((row, i) => {
            const r = result.rows[i];
            return (
              <button key={i} aria-pressed={i === selected} onClick={() => select(i)} className="hall-row">
                <span>
                  <strong>{row.plan.name || 'Untitled'}</strong>
                  <small>
                    {row.waterId} · {row.airId}
                  </small>
                </span>
                <MiniBank row={row.plan} />
                <span>
                  <strong>{r ? fmt(r.totalKw) : '—'} kW</strong>
                  <small className={'hall-' + (r?.status ?? 'invalid')}>
                    {labels[r?.status ?? 'invalid']}
                  </small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="cap-line hall-hint">
          <span>Row checks include individual racks.</span>
          <a href="#row-editor">Edit {plan.rows[selected].plan.name} ↓</a>
        </div>
      </section>
      <section className="cap-box facility-limits">
        <div className="cap-line">
          <h2>Shared limits</h2>
          <div className="facility-switch" role="group" aria-label="Operating mode">
            {[false, true].map((contingency) => (
              <button
                key={String(contingency)}
                aria-pressed={contingency === plan.contingency}
                onClick={() => update({ ...plan, contingency })}
              >
                {contingency ? 'N−1' : 'Normal'}
              </button>
            ))}
          </div>
        </div>
        <p>
          {plan.contingency
            ? 'Test one module offline in each group independently.'
            : 'All modules available.'}{' '}
          {valid && fmt(plan.reservePct) + '% held in reserve.'}
        </p>
        <div className="facility-verdict" role="status">
          <Badge status={result.status} />{' '}
          {valid
            ? issues.length
              ? issues
                  .map(
                    (c) =>
                      groupName(c) +
                      (c.status === 'limit' ? ' at capacity' : ' short by ' + fmt(-c.margin) + ' ' + unit(c)),
                  )
                  .join(' · ')
              : 'All shared groups have headroom.'
            : result.errors.join(' ')}
          {local.length > 0 && <div>Check local limits in {local.join(', ')}.</div>}
        </div>
        {result.shared.map((c) => (
          <div key={c.id} className={'facility-meter ' + c.status}>
            <div className="cap-line">
              <strong>{groupName(c)}</strong>
              <span>
                {fmt(c.demand)} / {fmt(c.capacity)} {unit(c)}
              </span>
            </div>
            <div className="cap-track" aria-hidden="true">
              <div
                style={{ width: (c.capacity ? Math.min(100, (c.demand / c.capacity) * 100) : 100) + '%' }}
              />
            </div>
          </div>
        ))}
        {suggestion && preview && preview.status !== 'invalid' && (
          <div className="facility-fix">
            <strong>Restore shared headroom</strong>
            {issues.map((c) => (
              <div key={c.id}>
                {groupName(c)} +{c.add} {c.add === 1 ? 'module' : 'modules'} →{' '}
                {signed(preview.shared.find((p) => p.id === c.id)!.margin)} {unit(c)} left
              </div>
            ))}
            <button className="cap-btn" onClick={() => update(suggestion)}>
              Apply module changes
            </button>
            {local.length > 0 && <p>Row and rack issues will remain.</p>}
          </div>
        )}
        {issues.length > 0 && (!preview || preview.status === 'invalid') && (
          <p>
            Change the module capacity or reduce demand. Module counts alone cannot restore headroom within
            this model.
          </p>
        )}
        {deferral && (
          <div className="facility-defer">
            <strong>Keep existing modules</strong>
            <span>
              Defer {plan.rows[deferral.row].plan.name} · {deferral.rack} for {fmt(deferral.margin)} kW of
              power headroom. All checks pass.
            </span>
            <button
              className="cap-link"
              onClick={() => {
                update(deferral.plan);
                select(deferral.row);
              }}
            >
              Defer one upgrade →
            </button>
          </div>
        )}
        <div className="cap-line">
          <a href="#layout-search">Optimise upgrades ↓</a>
          <a href="#plant">Configure power and cooling ↓</a>
        </div>
      </section>
    </div>
  );
}

export function Summary({ plan, result }: { plan: FacilityPlan; result: FacilityResult }) {
  return (
    <div className="cap-summary">
      <div>
        <b>{plan.name}</b> <Badge status={result.status} />
      </div>
      <span>
        {modeName(plan)} · {fmt(plan.reservePct)}% reserve · {plan.rows.length} rows · {totalRacks(plan)}{' '}
        racks
      </span>
      {result.status !== 'invalid' && (
        <>
          <div>
            IT load <b>{fmt(result.totalKw)} kW</b>
          </div>
          {result.shared.map((c) => (
            <div key={c.id}>
              {groupName(c)} margin{' '}
              <b>
                {signed(c.margin)} {unit(c)}
              </b>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
