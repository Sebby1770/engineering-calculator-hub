import { useMemo } from 'react';
import { evaluateRow, type RowPlan } from '@/lib/rowCapacity';
import { selectedCount, withCount } from '@/lib/rowPlanning';
import { fmt, labels, signed } from './metrics';

export default function Forecast({ plan, update }: { plan: RowPlan; update: (p: RowPlan) => void }) {
  const count = selectedCount(plan);
  const series = useMemo(
    () => Array.from({ length: plan.racks.length + 1 }, (_, n) => evaluateRow(withCount(plan, n))),
    [plan],
  );
  const total = plan.racks.length;
  const percentages = series.map((r) => [
    (r.water.demand / plan.waterKgS) * 100,
    (r.air.demand / plan.airKw) * 100,
  ]);
  const plot =
    series.every((r) => r.status !== 'invalid') &&
    percentages.flat().every((v) => Number.isFinite(v) && v < 995);
  const hi = plot ? Math.ceil(Math.max(105, ...percentages.flat()) / 5) * 5 : 110;
  const lo = plot ? Math.floor(Math.min(95, ...percentages.flat()) / 5) * 5 : 80;
  const x = (i: number) => 52 + (480 * i) / total;
  const y = (v: number) => 155 - (134 * (v - lo)) / (hi - lo);
  return (
    <section className="cap-box cap-chart">
      <div className="cap-line">
        <h2>Upgrade forecast</h2>
        <div className="cap-key">
          <span>Water</span>
          <span>Air</span>
        </div>
      </div>
      <p>Share of each cooling budget, adding selected racks first and then the rest in row order.</p>
      {plot ? (
        <svg
          viewBox="0 0 554 193"
          role="img"
          aria-label={`Shared consumption at ${count} upgrades. Water ${fmt(percentages[count][0])} percent and air ${fmt(percentages[count][1])} percent. Values for every step follow in the table.`}
        >
          <rect x={52} width={480} y={21} height={y(100) - 21} fill="var(--cap-alert-bg)" />
          {[hi, 100, lo].map((v) => (
            <g key={v}>
              <path
                d={`M52 ${y(v)}h480`}
                stroke={v === 100 ? 'var(--cap-red)' : 'var(--hub-line)'}
                strokeDasharray={v === 100 ? '5 4' : 'none'}
              />
              {(v === 100 || Math.abs(y(100) - y(v)) >= 16) && (
                <text x="44" y={y(v) + 4} textAnchor="end">
                  {v}%
                </text>
              )}
            </g>
          ))}
          <path d={`M${x(count)} 18V159`} stroke="var(--hub-ink)" strokeDasharray="3 3" />
          {[0, 1].map((axis) => (
            <g key={axis} stroke={axis ? 'var(--cap-green)' : 'var(--hub-blue)'}>
              <polyline
                fill="none"
                strokeWidth="2.4"
                points={percentages.map((v, n) => `${x(n)},${y(v[axis])}`).join(' ')}
              />
              {percentages.map((v, n) =>
                axis ? (
                  <rect
                    key={n}
                    x={x(n) - 3.2}
                    y={y(v[1]) - 3.2}
                    width={6.4}
                    height={6.4}
                    fill={n === count ? 'var(--cap-green)' : 'var(--hub-panel)'}
                    strokeWidth={2}
                  />
                ) : (
                  <circle
                    key={n}
                    cx={x(n)}
                    cy={y(v[0])}
                    r={n === count ? 5 : 3}
                    fill={n === count ? 'var(--hub-blue)' : 'var(--hub-panel)'}
                    strokeWidth={2}
                  />
                ),
              )}
            </g>
          ))}
          {series.map((r, n) => (
            <g key={n}>
              {((n % Math.ceil(total / 12) === 0 && Math.abs(x(n) - x(count)) > 23) || n === count) && (
                <text x={x(n)} y="179" textAnchor="middle" className={n === count ? 'current' : ''}>
                  {n}
                </text>
              )}
              <rect
                x={x(n) - Math.min(20, 240 / total)}
                width={Math.min(40, 480 / total)}
                y="14"
                height="174"
                fill="transparent"
                cursor="pointer"
                onClick={() => update(withCount(plan, n))}
              >
                <title>{[n + ' upgraded', fmt(r.totalKw) + ' kW', labels[r.status]].join(' · ')}</title>
              </rect>
            </g>
          ))}
        </svg>
      ) : (
        <p className="cap-muted">
          The chart needs valid numbers and positive budgets in a plottable range. See the individual cases
          below.
        </p>
      )}
      <div className="cap-scrub">
        <label htmlFor="upgrade-count">Upgraded racks</label>
        <input
          id="upgrade-count"
          type="range"
          min={0}
          max={total}
          value={count}
          onChange={(e) => update(withCount(plan, +e.target.value))}
        />
        <b>
          {count} / {total}
        </b>
      </div>
      <details>
        <summary>View all {total + 1} cases</summary>
        <div className="cap-scroll" tabIndex={0} role="region" aria-label="Forecast values">
          <table>
            <caption className="sr-only">Signed reserve at each upgrade count</caption>
            <thead>
              <tr>
                <th>Upgrades</th>
                <th>Load (kW)</th>
                <th>Water left (kg/s)</th>
                <th>Air left (kW)</th>
                <th>Decision</th>
              </tr>
            </thead>
            <tbody>
              {series.map((r, n) => (
                <tr key={n} aria-current={count === n ? true : undefined}>
                  <th>
                    <button onClick={() => update(withCount(plan, n))} aria-label={`Set ${n} upgrades`}>
                      {n}
                    </button>
                  </th>
                  {r.status === 'invalid' ? (
                    <td colSpan={3}>Incomplete</td>
                  ) : (
                    <>
                      <td>{fmt(r.totalKw)}</td>
                      <td>{signed(r.water.margin)}</td>
                      <td>{signed(r.air.margin)}</td>
                    </>
                  )}
                  <td>{labels[r.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
