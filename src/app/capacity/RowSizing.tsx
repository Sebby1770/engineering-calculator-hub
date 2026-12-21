import { useMemo, useState } from 'react';
import { type RowPlan } from '@/lib/rowCapacity';
import { AIR_STEP, WATER_STEP, sizeCooling, type BudgetSize } from '@/lib/rowSizing';
import { fmt } from './metrics';

function Rating({ label, unit, budget }: { label: string; unit: string; budget: BudgetSize }) {
  const used = Math.min(100, 100 * (budget.demand / budget.proposed));
  return (
    <div className="size-rating">
      <div className="cap-line">
        <h3>{label}</h3>
        <b>{budget.increase ? '+' + fmt(budget.increase) + ' ' + unit : 'No increase'}</b>
      </div>
      <div className="size-value">
        {budget.current} → {budget.proposed} <small>{unit}</small>
      </div>
      <div className="size-track" aria-hidden="true">
        <span style={{ width: used + '%' }} />
      </div>
      <div className="cap-line">
        <span>
          Peak {fmt(budget.demand)} {unit}
        </span>
        <span>
          Spare {fmt(budget.headroom)} {unit}
        </span>
      </div>
      <p>
        Minimum stepped rating · {budget.minimum} {unit}
      </p>
    </div>
  );
}

export default function RowSizing({
  plan,
  update,
  undo,
  previous,
}: {
  plan: RowPlan;
  previous?: RowPlan;
  update: (plan: RowPlan) => void;
  undo: () => void;
}) {
  const [target, setTarget] = useState('10');
  const [applied, setApplied] = useState<{ source: RowPlan; next: RowPlan }>();
  const showUndo = applied?.next === plan && applied.source === previous;
  const pct = target.trim() === '' ? NaN : Number(target);
  const result = useMemo(() => sizeCooling(plan, pct), [plan, pct]);
  const ready = result.status === 'ready';
  const needed = ready && (result.water.increase > 0 || result.air.increase > 0);
  return (
    <details className="cap-box row-sizing">
      <summary>
        Size cooling <span>Keep this rack layout and calculate shared budgets</span>
      </summary>
      <div className="size-grid">
        <div>
          <div className="cap-line">
            <label htmlFor="target-headroom">Target headroom</label>
            <div className="cap-number">
              <input
                id="target-headroom"
                type="number"
                min="0"
                step="any"
                value={target}
                onChange={(event) => {
                  setTarget(event.target.value);
                  setApplied(undefined);
                }}
                aria-invalid={!Number.isFinite(pct) || pct < 0 || pct >= 100}
              />
              <span>%</span>
            </div>
          </div>
          <p>
            Leave this share of each shared budget unused at peak demand. Existing capacity never decreases.
          </p>
          <p>
            New ratings round up in {WATER_STEP} kg/s and {AIR_STEP} kW steps. Even a 0% target requires
            positive spare capacity.
          </p>
        </div>
        {ready ? (
          <>
            <Rating label="Row water" unit="kg/s" budget={result.water} />
            <Rating label="Row air" unit="kW" budget={result.air} />
          </>
        ) : (
          <p role="alert">{result.message}</p>
        )}
      </div>
      <div className="cap-line size-footer">
        <div role="status">
          {ready && (
            <>
              <strong>
                {needed
                  ? 'Apply both proposed budgets in one edit.'
                  : showUndo
                    ? 'Shared budgets updated.'
                    : 'Shared budgets already meet this target.'}
              </strong>
              {result.localIssues.length > 0 && (
                <p className="size-local">
                  Individual limits remain at or over capacity for {result.localIssues.join(', ')}. Check the
                  rack schedule.
                </p>
              )}
            </>
          )}
        </div>
        {showUndo ? (
          <button
            className="cap-link"
            onClick={() => {
              setApplied(undefined);
              undo();
            }}
          >
            Undo sizing
          </button>
        ) : (
          <button
            className="cap-btn primary"
            disabled={!needed}
            onClick={() => {
              if (ready && needed) {
                setApplied({ source: plan, next: result.plan });
                update(result.plan);
              }
            }}
          >
            Apply cooling budgets
          </button>
        )}
      </div>
    </details>
  );
}
