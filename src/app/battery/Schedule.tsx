import { MAX_STAGES, type BatteryMission, type LoadStage, type MissionResult } from '@/lib/batteryMission';
import { fmt, time } from './Discharge';

const tones = [
  '#2963d6',
  '#007768',
  '#ac5416',
  '#8656ba',
  '#b13f57',
  '#456d86',
  '#796521',
  '#326bb0',
  '#9f476a',
  '#266648',
  '#7250a4',
  '#a15320',
];
export function Quantity({
  label,
  unit,
  value,
  change,
  integer = false,
  nonnegative = false,
}: {
  label: string;
  unit: string;
  value: number;
  change: (value: number) => void;
  integer?: boolean;
  nonnegative?: boolean;
}) {
  const min = integer ? 1 : nonnegative ? 0 : 0.000001;
  const max = unit === '%' ? 100 : 1_000_000;
  const invalid =
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value)) ||
    (nonnegative && value > 0 && value < 0.000001);
  return (
    <label className="bm-quantity">
      <input
        type="number"
        min={min}
        max={max}
        step={integer ? 1 : 'any'}
        aria-label={label + (unit ? ' in ' + unit : '')}
        aria-invalid={invalid}
        inputMode={integer ? 'numeric' : 'decimal'}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
      <span>{unit}</span>
    </label>
  );
}

type EditorProps = {
  plan: BatteryMission;
  result: MissionResult | null;
  update: (plan: BatteryMission) => void;
};

const packFields = [
  ['voltageV', 'Nominal voltage', 'V'],
  ['capacityAh', 'Rated capacity', 'Ah'],
  ['usablePct', 'Usable capacity', '%'],
  ['efficiencyPct', 'Converter efficiency', '%'],
  ['currentLimitA', 'Pack current limit', 'A'],
  ['cycles', 'Repeat cycles', ''],
] as const;

export function Pack({ plan, result, update }: EditorProps) {
  return (
    <section className="bm-box bm-pack no-print">
      <div className="bm-line">
        <h2>Battery pack</h2>
        <span>{result ? fmt(result.usableWh) + ' Wh usable' : 'Check inputs'}</span>
      </div>
      <label className="bm-name">
        Mission name
        <input
          maxLength={64}
          value={plan.name}
          aria-invalid={!plan.name.trim()}
          onChange={(e) => update({ ...plan, name: e.target.value })}
        />
      </label>
      <div className="bm-fields">
        {packFields.map(([key, title, unit]) => (
          <div key={key}>
            {title}
            <Quantity
              label={title}
              unit={unit}
              value={plan[key]}
              integer={key === 'cycles'}
              change={(v) => update({ ...plan, [key]: v })}
            />
          </div>
        ))}
      </div>
      <p>
        Set usable capacity after allowing for the charge you want to keep in reserve. Enter conversion losses
        separately through efficiency.
      </p>
    </section>
  );
}

export default function Schedule({ plan, result, update }: EditorProps) {
  const { stages } = plan;
  function edit(i: number, patch: Partial<LoadStage>) {
    update({ ...plan, stages: stages.map((s, index) => (index === i ? { ...s, ...patch } : s)) });
  }
  function move(i: number, offset: number) {
    const next = [...stages];
    next.splice(i + offset, 0, ...next.splice(i, 1));
    update({ ...plan, stages: next });
    requestAnimationFrame(() => document.getElementById('bm-stage-' + (i + offset))?.focus());
  }
  return (
    <section className="bm-box bm-schedule no-print">
      <div className="bm-line">
        <h2>Load schedule</h2>
        {result && (
          <strong>
            {time(result.cycleMinutes)} × {plan.cycles} = {time(result.totalMinutes)}
          </strong>
        )}
      </div>
      <p>List each stage in order. Use the total power delivered to all devices active during that stage.</p>
      {result && (
        <div className="bm-timeline" aria-label="Stage durations in one cycle">
          {stages.map((s, i) => (
            <button
              key={i}
              style={{ backgroundColor: tones[i], width: (s.minutes / result.cycleMinutes) * 100 + '%' }}
              aria-label={`Edit stage ${i + 1}, ${s.name}, ${time(s.minutes)}`}
              title={s.name + ' · ' + time(s.minutes)}
              onClick={() => document.getElementById('bm-stage-' + i)?.focus()}
            >
              {s.minutes / result.cycleMinutes > 0.08 ? (
                <>
                  {i + 1}
                  <span> · {s.name}</span>
                </>
              ) : (
                ''
              )}
            </button>
          ))}
        </div>
      )}
      <div className="bm-row bm-column-titles" aria-hidden="true">
        <span>Stage</span>
        <span>Duration</span>
        <span>Load</span>
        <span>Pack energy</span>
        <span>Current</span>
      </div>
      {stages.map((stage, i) => {
        const check = result?.stages[i];
        const path = result?.supply?.stages[i];
        return (
          <div className="bm-row" key={i}>
            <div className="bm-stage">
              <span style={{ backgroundColor: tones[i] }}>{i + 1}</span>
              <input
                id={'bm-stage-' + i}
                maxLength={32}
                aria-label={`Stage ${i + 1} name`}
                aria-invalid={!stage.name.trim()}
                value={stage.name}
                onChange={(e) => edit(i, { name: e.target.value })}
              />
            </div>
            <div>
              <span className="bm-mini">Duration</span>
              <Quantity
                label={`Stage ${i + 1} duration`}
                unit="min"
                value={stage.minutes}
                change={(minutes) => edit(i, { minutes })}
              />
            </div>
            <div>
              <span className="bm-mini">Load</span>
              <Quantity
                label={`Stage ${i + 1} load`}
                unit="W"
                value={stage.loadW}
                nonnegative
                change={(loadW) => edit(i, { loadW })}
              />
            </div>
            <div className="bm-value">
              <span className="bm-mini">Pack energy</span>
              {check ? fmt(check.packWh) + ' Wh' : '—'}
            </div>
            <div className="bm-value" data-over={check?.exceedsLimit}>
              <span className="bm-mini">Current</span>
              {check ? fmt(check.amps) + ' A' : '—'}
              {check?.exceedsLimit && ' · Over'}
            </div>
            {path && (
              <div className="bm-stage-path" data-over={path.marginV <= 0 || path.atTransferLimit}>
                <span>{fmt(path.dropV)} V drop</span>
                <span>
                  {fmt(path.inputV)} V at converter
                  {path.marginV < 0 ? ' · Low' : path.marginV === 0 ? ' · At limit' : ''}
                </span>
                <span>{fmt(path.lossW)} W path loss</span>
                {path.atTransferLimit && <strong>At transfer limit</strong>}
              </div>
            )}
            <div className="bm-edits">
              <button
                disabled={i === 0}
                aria-label={`Move stage ${i + 1} up`}
                title="Move up"
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                disabled={i === stages.length - 1}
                aria-label={`Move stage ${i + 1} down`}
                title="Move down"
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                disabled={stages.length === 1}
                aria-label={`Remove stage ${i + 1}`}
                title="Remove"
                onClick={() => update({ ...plan, stages: stages.filter((_, index) => i !== index) })}
              >
                ×
              </button>
            </div>
          </div>
        );
      })}
      <div className="bm-line bm-tail">
        <button
          className="hub-secondary"
          disabled={stages.length >= MAX_STAGES}
          onClick={() => {
            update({
              ...plan,
              stages: [...stages, { name: 'Stage ' + (stages.length + 1), minutes: 5, loadW: 0 }],
            });
            requestAnimationFrame(() => document.getElementById('bm-stage-' + stages.length)?.focus());
          }}
        >
          + Add stage
        </button>
        <span>
          Per cycle · {stages.length} of {MAX_STAGES} stages
        </span>
      </div>
    </section>
  );
}
