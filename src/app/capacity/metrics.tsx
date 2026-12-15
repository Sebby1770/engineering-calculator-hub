import type { CapacityStatus, CapacityCheck, RowCapacity, RowPlan } from '@/lib/rowCapacity';
import { selectedCount } from '@/lib/rowPlanning';

export const labels = { pass: 'Within limits', limit: 'At limit', fail: 'Over limit', invalid: 'Incomplete' };

export function fmt(value: number) {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1e6)) return value.toExponential(3);
  return String(Number(value.toFixed(3)));
}
export function signed(value: number) {
  return (value > 0 ? '+' : '') + fmt(value);
}

export function verdictReason(result: RowCapacity) {
  if (result.status === 'invalid') return result.errors.join(' ');
  const local = result.racks.filter((r) => r.status !== 'pass');
  const paths = [
    result.water.status !== 'pass' ? 'water' : null,
    result.air.status !== 'pass' ? 'air' : null,
  ].filter(Boolean);
  const shared = paths.length ? 'Shared ' + paths.join(' and ') : '';
  const localIds = local
    .slice(0, 3)
    .map((r) => r.id)
    .join(', ');
  const racks = local.length > 3 ? localIds + ' and ' + (local.length - 3) + ' more racks' : localIds;
  const subject = [shared, racks].filter(Boolean).join(' and ');
  if (!subject) return 'Every rack and both shared paths have reserve.';
  return subject + (result.status === 'limit' ? ' at capacity.' : ' at or over capacity.');
}

export function fitChanges(plan: RowPlan, fit: RowPlan) {
  const changed = fit.racks.filter((r, i) => r.upgraded !== plan.racks[i].upgraded);
  return [true, false]
    .map((upgrade) => {
      const ids = changed.filter((r) => r.upgraded === upgrade).map((r) => r.id);
      if (!ids.length) return '';
      const names = ids.length <= 3 ? ids.join(', ') : ids.length + ' racks';
      return upgrade ? 'Upgrade ' + names : 'Use base load for ' + names;
    })
    .filter(Boolean)
    .join('. ');
}

export function Badge({ status }: { status: CapacityStatus }) {
  return <span className={'cap-badge ' + status}>{labels[status]}</span>;
}

type NumericProps = {
  label: string;
  value: number;
  change: (v: number) => void;
  unit?: string;
  max?: number;
  positive?: boolean;
};
export function Numeric({ label, value, change, unit, max, positive }: NumericProps) {
  const invalid =
    !Number.isFinite(value) || value < 0 || (max !== undefined && value > max) || (positive && value === 0);
  return (
    <div className="cap-number">
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        min={0}
        max={max}
        step="any"
        type="number"
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      {unit && <span>{unit}</span>}
    </div>
  );
}

export function Budget({
  title,
  unit,
  check,
  value,
  change,
}: {
  title: string;
  unit: string;
  check: CapacityCheck;
  value: number;
  change: (n: number) => void;
}) {
  const valid = check.status !== 'invalid';
  const pct = check.capacity > 0 ? (check.demand / check.capacity) * 100 : check.demand > 0 ? Infinity : 0;
  return (
    <div className={'cap-budget ' + check.status}>
      <div className="cap-line">
        <h3>{title}</h3>
        <Numeric label={title + ' capacity in ' + unit} unit={unit} value={value} change={change} />
      </div>
      <div className="cap-track" aria-hidden="true">
        <div style={{ width: (valid ? Math.min(100, pct) : 0) + '%' }} />
      </div>
      <div className="cap-line">
        <span>{valid ? fmt(check.demand) + ' ' + unit + ' peak' : 'Peak unavailable'}</span>
        <strong>
          {valid
            ? fmt(Math.abs(check.margin)) + ' ' + unit + (check.margin < 0 ? ' short' : ' left')
            : 'Incomplete'}
        </strong>
      </div>
    </div>
  );
}

export function Summary({ plan, result }: { plan: RowPlan; result: RowCapacity }) {
  const valid = result.status !== 'invalid';
  return (
    <div className="cap-summary">
      <div>
        <b>{plan.name || 'Unnamed plan'}</b> <Badge status={result.status} />
      </div>
      <span>
        {selectedCount(plan)} of {plan.racks.length} upgraded ·{' '}
        {valid ? fmt(result.totalKw) + ' kW' : 'Incomplete'}
      </span>
      <dl>
        <dt>Water reserve</dt>
        <dd>{valid ? signed(result.water.margin) + ' kg/s' : '—'}</dd>
        <dt>Air reserve</dt>
        <dd>{valid ? signed(result.air.margin) + ' kW' : '—'}</dd>
      </dl>
      <span>
        Budget · {fmt(plan.waterKgS)} kg/s / {fmt(plan.airKw)} kW
      </span>
      <span>
        Upgrades ·{' '}
        {plan.racks
          .filter((r) => r.upgraded)
          .map((r) => r.id)
          .join(', ') || 'None'}
      </span>
      <span>
        Capture · {fmt(plan.minCapturePct)}–{fmt(plan.maxCapturePct)}% · {fmt(plan.riseK)} K ·{' '}
        {fmt(plan.cpKjKgK)} kJ/(kg·K)
      </span>
      {valid && result.status !== 'pass' && <span>{verdictReason(result)}</span>}
    </div>
  );
}
