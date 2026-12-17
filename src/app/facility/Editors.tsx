import { useMemo, useState } from 'react';
import RackBank from '@/components/capacity/RackBank';
import {
  type FacilityPlan,
  type FacilityRow,
  type FacilityResult,
  MAX_ROWS,
  MAX_UNITS,
  type Plant,
  type Resource,
} from '@/lib/facility';
import { evaluateRow, type RowPlan } from '@/lib/rowCapacity';
import { exportRackCsv } from '@/lib/rowPlanning';
import { Badge, Numeric, fmt, signed, verdictReason } from '../capacity/metrics';
import Schedule from '../capacity/Schedule';

type EditorProps = { plan: FacilityPlan; update: (plan: FacilityPlan) => void };
const groupTypes = ['water', 'air'] as const;

export function PlantEditor({ plan, update, result }: EditorProps & { result: FacilityResult }) {
  function add(kind: 'water' | 'air') {
    const code = kind === 'water' ? 'W' : 'A';
    let n = 1;
    while (plan[kind].some((g) => g.id === code + n)) n++;
    update({ ...plan, [kind]: [...plan[kind], { ...plan[kind][0], id: code + n }] });
  }
  function edit(kind: Resource, id: string, patch: Partial<Plant>) {
    if (kind === 'power') return update({ ...plan, power: { ...plan.power, ...patch } });
    update({
      ...plan,
      [kind]: plan[kind].map((group) => (group.id === id ? { ...group, ...patch } : group)),
    });
  }
  function group(kind: Resource, id: string, plant: Plant) {
    const unit = kind === 'water' ? 'kg/s' : 'kW';
    const check = result.shared.find((c) => c.id === id);
    const attached = plan.rows.filter((r) => kind === 'power' || r.waterId === id || r.airId === id);
    return (
      <div className="plant-group" key={id}>
        <div className="cap-line">
          <h3>
            {kind === 'power' ? 'Power feed' : kind === 'water' ? 'Water branch ' + id : 'Air zone ' + id}
          </h3>
          {check && <Badge status={check.status} />}
          {kind !== 'power' && !attached.length && (
            <button
              className="cap-link"
              onClick={() => update({ ...plan, [kind]: plan[kind].filter((g) => g.id !== id) })}
            >
              Remove {id}
            </button>
          )}
        </div>
        <div className="cap-inputs">
          <div>
            Modules
            <Numeric
              label={id + ' modules'}
              max={MAX_UNITS}
              positive
              value={plant.units}
              change={(units) => edit(kind, id, { units })}
            />
          </div>
          <div>
            Per module
            <Numeric
              label={id + ' per module in ' + unit}
              positive
              unit={unit}
              value={plant.capacity}
              change={(capacity) => edit(kind, id, { capacity })}
            />
          </div>
        </div>
        <p>{attached.map((r) => r.plan.name).join(' · ') || 'Unused. Assign a row below.'}</p>
        {check && (
          <p>
            {check.online} online · {fmt(check.capacity)} {unit} usable ·{' '}
            <strong>
              {signed(check.margin)} {unit} left
            </strong>
          </p>
        )}
      </div>
    );
  }
  return (
    <section id="plant" className="cap-box cap-assumptions facility-section">
      <div className="cap-line">
        <h2>Power and cooling</h2>
        <div className="cap-actions">
          {groupTypes.map((kind) => (
            <button
              key={kind}
              className="cap-btn"
              disabled={plan[kind].length >= MAX_ROWS}
              onClick={() => add(kind)}
            >
              + Add {kind === 'water' ? 'water branch' : 'air zone'}
            </button>
          ))}
        </div>
      </div>
      <p>
        Reserve holds back a percentage of each group’s online capacity. Reassign all rows before removing a
        branch or zone.
      </p>
      <div className="facility-plants">
        <div className="plant-group">
          <label>
            Facility name
            <input
              value={plan.name}
              maxLength={80}
              onChange={(e) => update({ ...plan, name: e.target.value })}
            />
          </label>
          Reserve{' '}
          <Numeric
            label="Reserve percentage"
            unit="%"
            value={plan.reservePct}
            change={(reservePct) => update({ ...plan, reservePct })}
          />
        </div>
        {group('power', 'Power', plan.power)}
        {groupTypes.flatMap((kind) => plan[kind].map((g) => group(kind, g.id, g)))}
      </div>
    </section>
  );
}

const inputs = [
  ['waterKgS', 'Row water limit', 'kg/s'],
  ['airKw', 'Row air limit', 'kW'],
  ['minCapturePct', 'Minimum capture', '%'],
  ['maxCapturePct', 'Maximum capture', '%'],
  ['riseK', 'Temperature rise', 'K'],
  ['cpKjKgK', 'Specific heat', 'kJ/(kg·K)'],
] as const;
export function RowEditor({
  plan,
  update,
  selected,
  select,
  addRow,
  download,
}: EditorProps & {
  selected: number;
  select: (index: number) => void;
  addRow: (p: RowPlan) => void;
  download: (text: string, filename: string) => void;
}) {
  const [csvIssue, setCsvIssue] = useState<{ row: RowPlan; message: string }>();
  const row = plan.rows[selected];
  const item = row.plan;
  const result = useMemo(() => evaluateRow(item), [item]);
  function edit(patch: Partial<FacilityRow>) {
    update({ ...plan, rows: plan.rows.map((r, i) => (i === selected ? { ...r, ...patch } : r)) });
  }
  function change(patch: Partial<RowPlan>) {
    edit({ plan: { ...item, ...patch } });
  }
  return (
    <div id="row-editor" className="facility-section">
      <section className="cap-box cap-assumptions">
        <div className="cap-line">
          <h2>Row editor</h2>
          <div className="cap-actions">
            <button className="cap-btn" disabled={plan.rows.length === MAX_ROWS} onClick={() => addRow(item)}>
              Duplicate row
            </button>
            <button
              className="cap-btn"
              disabled={plan.rows.length === 1}
              onClick={() => {
                update({ ...plan, rows: plan.rows.filter((_, i) => i !== selected) });
                select(Math.max(0, selected - 1));
              }}
            >
              Remove row
            </button>
          </div>
        </div>
        <div className="cap-actions facility-tabs" role="group" aria-label="Row selection">
          {plan.rows.map((r, i) => (
            <button key={i} className="cap-btn" aria-pressed={selected === i} onClick={() => select(i)}>
              {r.plan.name || 'Untitled'}
            </button>
          ))}
        </div>
        <div className="facility-editor-grid">
          <div className="cap-model rack-stage">
            <div className="cap-line">
              <strong>{result.status === 'invalid' ? '—' : fmt(result.totalKw)} kW</strong>
              <Badge status={result.status} />
            </div>
            <RackBank
              compact
              racks={item.racks}
              statuses={result.racks.map((r) => r.status)}
              onToggle={(index) =>
                change({
                  racks: item.racks.map((r, i) => (i === index ? { ...r, upgraded: !r.upgraded } : r)),
                })
              }
            />
            <div>Select a rack to switch its load. Green marks upgrades.</div>
            <div>{verdictReason(result)}</div>
            {result.status !== 'invalid' && (
              <div>
                Row margins · {signed(result.water.margin)} kg/s water · {signed(result.air.margin)} kW air
              </div>
            )}
          </div>
          <div>
            <div className="facility-assign">
              <label>
                Row name
                <input maxLength={80} value={item.name} onChange={(e) => change({ name: e.target.value })} />
              </label>
              {groupTypes.map((kind) => (
                <label key={kind}>
                  {kind === 'water' ? 'Water branch' : 'Air zone'}
                  <select
                    value={row[kind === 'water' ? 'waterId' : 'airId']}
                    onChange={(e) =>
                      edit(kind === 'water' ? { waterId: e.target.value } : { airId: e.target.value })
                    }
                  >
                    {plan[kind].map((g) => (
                      <option key={g.id}>{g.id}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            <div className="cap-inputs">
              {inputs.map(([key, label, unit]) => (
                <div key={key}>
                  {label}
                  <Numeric
                    label={label}
                    unit={unit}
                    value={item[key]}
                    change={(v) => change({ [key]: v })}
                    positive={key === 'riseK' || key === 'cpKjKgK'}
                    max={unit === '%' ? 100 : undefined}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
      <details className="facility-section">
        <summary>
          Edit rack loads and local limits · {item.name} ({item.racks.length})
        </summary>
        <Schedule
          plan={item}
          update={change}
          result={result}
          csvError={csvIssue?.row === item ? csvIssue.message : undefined}
          csv={() => {
            try {
              download(exportRackCsv(item), 'rack-schedule.csv');
              setCsvIssue(undefined);
            } catch (error) {
              setCsvIssue({ row: item, message: error instanceof Error ? error.message : 'Could not export CSV.' });
            }
          }}
        />
      </details>
    </div>
  );
}
