import type { RowCapacity, RowPlan, RowRack } from '@/lib/rowCapacity';
import { Badge, Numeric, signed, fmt } from './metrics';

const fields = [
  ['baseKw', 'Base', 'kW'],
  ['upgradeKw', 'Upgrade', 'kW'],
  ['flowKgS', 'Water limit', 'kg/s'],
  ['airKw', 'Air limit', 'kW'],
] as const;

export default function Schedule({
  plan,
  result,
  update,
  csv,
  csvError,
}: {
  plan: RowPlan;
  result: RowCapacity;
  update: (p: RowPlan) => void;
  csv: () => void;
  csvError?: string;
}) {
  function change(index: number, values: Partial<RowRack>) {
    update({ ...plan, racks: plan.racks.map((r, i) => (index === i ? { ...r, ...values } : r)) });
  }
  function add() {
    const ids = new Set(plan.racks.map((r) => r.id.trim()));
    let n = 1;
    while (ids.has('R' + String(n).padStart(2, '0'))) n++;
    update({
      ...plan,
      racks: [
        ...plan.racks,
        { ...plan.racks[plan.racks.length - 1], id: 'R' + String(n).padStart(2, '0'), upgraded: false },
      ],
    });
  }
  return (
    <section className="cap-box cap-schedule" id="rack-schedule">
      <div className="cap-line">
        <div>
          <h2>Rack schedule</h2>
          <p>
            Set each rack’s two loads and local limits. A negative reserve means demand exceeds that limit.
          </p>
        </div>
        <div className="cap-actions">
          <button className="cap-btn" onClick={csv} disabled={result.status === 'invalid'}>
            Download CSV
          </button>
          <button className="cap-btn" disabled={plan.racks.length >= 32} onClick={add}>
            + Add rack
          </button>
        </div>
      </div>
      {csvError && <p role="alert">{csvError}</p>}
      <div className="cap-scroll">
        <table>
          <caption className="sr-only">Rack loads, local limits and worst-case reserves</caption>
          <thead>
            <tr>
              <th>Rack</th>
              <th>Upgraded</th>
              {fields.map(([key, label, unit]) => (
                <th key={key}>
                  {label} ({unit})
                </th>
              ))}
              <th>Water left (kg/s)</th>
              <th>Air left (kW)</th>
              <th>Local check</th>
              <th>
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {plan.racks.map((rack, i) => {
              const check = result.racks[i];
              return (
                <tr key={i}>
                  <th scope="row">
                    <input
                      className="cap-id"
                      aria-label={`Rack ${i + 1} ID`}
                      maxLength={32}
                      value={rack.id}
                      onChange={(e) => change(i, { id: e.target.value })}
                    />
                    <span className="print-row">{rack.id}</span>
                  </th>
                  <td data-label="Upgraded">
                    <input
                      type="checkbox"
                      aria-label={`Select upgrade for ${rack.id}`}
                      checked={rack.upgraded}
                      onChange={(e) => change(i, { upgraded: e.target.checked })}
                    />
                    <span className="print-row">{rack.upgraded ? 'Yes' : 'No'}</span>
                  </td>
                  {fields.map(([key, label, unit]) => (
                    <td key={key} data-label={label + ' (' + unit + ')'}>
                      <Numeric
                        label={rack.id + ' ' + label + ' in ' + unit}
                        value={rack[key]}
                        change={(value) => change(i, { [key]: value })}
                      />
                      <span className="print-row">{fmt(rack[key])}</span>
                    </td>
                  ))}
                  <td data-label="Water left (kg/s)" className={check?.water.status}>
                    {check ? signed(check.water.margin) : '—'}
                  </td>
                  <td data-label="Air left (kW)" className={check?.air.status}>
                    {check ? signed(check.air.margin) : '—'}
                  </td>
                  <td data-label="Local check">
                    <Badge status={check?.status ?? 'invalid'} />
                  </td>
                  <td>
                    <button
                      className="cap-remove"
                      aria-label={'Remove ' + rack.id}
                      disabled={plan.racks.length === 1}
                      onClick={() => update({ ...plan, racks: plan.racks.filter((_, idx) => idx !== i) })}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="cap-muted">
        Add up to 32 racks. New racks copy the final rack’s loads and limits. Use the rack planner to import CSV files in the
        downloaded format. Use 1 to upgrade or 0 to keep the base load.
      </p>
    </section>
  );
}
