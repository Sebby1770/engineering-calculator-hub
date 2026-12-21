import { useMemo } from 'react';
import {
  evaluateSensor,
  fieldKeys,
  sensorFields,
  suggestSensor,
  type SensorPlan,
  type SensorResult,
} from '@/lib/sensorPlan';
import { fmt, frequency, verdict, type ScopeProps } from './Scope';

type Edit = { plan: SensorPlan; update: (plan: SensorPlan) => void };

export function Inputs({ plan, update }: Edit) {
  return (
    <section className="ss-box ss-inputs">
      <h2>Circuit inputs</h2>
      <label>
        Design name
        <input
          type="text"
          maxLength={64}
          value={plan.name}
          onChange={(e) => update({ ...plan, name: e.target.value })}
        />
      </label>
      {[
        {
          label: 'Source & divider',
          keys: ['minV', 'maxV', 'sourceKohm', 'loadKohm', 'topKohm', 'bottomKohm'],
        },
        { label: 'Filter & tolerances', keys: ['capNf', 'bandwidthHz', 'resistorPct', 'capacitorPct'] },
        { label: 'Converter', keys: ['referenceV', 'bits', 'acquisitionUs'] },
      ].map(({ label, keys }) => (
        <fieldset key={label}>
          <legend>{label}</legend>
          <div className="ss-input-grid">
            {fieldKeys
              .filter((key) => keys.includes(key))
              .map((key) => {
                const [name, unit, min, max] = sensorFields[key];
                const value = plan[key];
                const invalid =
                  !Number.isFinite(value) ||
                  value < min ||
                  value > max ||
                  (key === 'bits' && !Number.isInteger(value)) ||
                  (key === 'maxV' && value <= plan.minV) ||
                  (value !== 0 && Math.abs(value) < 1e-9);
                return (
                  <label key={key}>
                    {name}
                    <span>
                      <input
                        aria-label={name}
                        aria-invalid={invalid || undefined}
                        aria-describedby={'ss-' + key}
                        type="number"
                        step={key === 'bits' ? 1 : 'any'}
                        min={min}
                        max={max}
                        value={Number.isFinite(value) ? value : ''}
                        onChange={(e) => update({ ...plan, [key]: e.target.valueAsNumber })}
                      />
                      <small id={'ss-' + key}>{unit}</small>
                    </span>
                  </label>
                );
              })}
          </div>
        </fieldset>
      ))}
      <p>
        Use open-circuit sensor voltages. Acquisition time starts when the sensor steps and ends when the ADC
        reads the node.
      </p>
    </section>
  );
}

export function Margins({ plan, result, update }: ScopeProps & Edit) {
  const fix = useMemo(() => suggestSensor(plan), [plan]);
  const details = [
    `${fmt(result.worstLowV)} to ${fmt(result.worstHighV)} V on a 0–${fmt(plan.referenceV)} V converter`,
    `${fmt(result.settleUs)} µs needed in a ${fmt(plan.acquisitionUs)} µs window`,
    `${frequency(result.minCutoffHz)} minimum cutoff against ${frequency(plan.bandwidthHz)} required`,
    `${fmt(result.minSpanLsb)} LSB minimum span before clipping`,
  ];
  return (
    <section className="ss-box ss-checks" id="sensor-margins">
      <div className="ss-line">
        <h2>Worst-case margins</h2>
        <span className="ss-note">
          R ±{plan.resistorPct}% · C ±{plan.capacitorPct}%
        </span>
      </div>
      <p>Each limit uses its own worst component values. All four margins must be positive.</p>
      {result.checks.map(({ label, margin, unit }, i) => (
        <div className="ss-check" key={label}>
          <div className="ss-line">
            <strong>{label}</strong>
            <b data-state={margin < 0 ? 'fail' : margin === 0 ? 'limit' : 'pass'}>
              {margin > 0 ? '+' : ''}
              {fmt(margin)} {unit}
            </b>
          </div>
          <span>{details[i]}</span>
        </div>
      ))}
      {fix ? (
        <div className="ss-suggestion">
          <strong>Passing E12 option</strong>
          <p>
            {fix.topKohm !== plan.topKohm && `Upper resistor ${plan.topKohm} → ${fix.topKohm} kΩ. `}
            {fix.capNf !== plan.capNf && `Shunt capacitor ${plan.capNf} → ${fix.capNf} nF.`}
          </p>
          <button className="hub-secondary" onClick={() => update(fix)}>
            Apply suggested values
          </button>
        </div>
      ) : (
        result.status !== 'pass' && (
          <p>
            No passing E12 option found by adjusting the upper resistor and reducing the capacitor. Review the
            input range, resolution and timing.
          </p>
        )
      )}
    </section>
  );
}

const metrics = [
  ['highV', 'Peak ADC input', 'V'],
  ['railMarginV', 'Rail margin', 'V'],
  ['settlingMarginUs', 'Settling margin', 'µs'],
  ['bandwidthMarginHz', 'Bandwidth margin', 'Hz'],
  ['inputStepMv', 'Input per LSB', 'mV'],
] as const;

export function Comparison({
  plan,
  result,
  comparison,
  pin,
  swap,
}: {
  plan: SensorPlan;
  result: SensorResult | null;
  comparison: SensorPlan | null;
  pin: (p: SensorPlan | null) => void;
  swap: () => void;
}) {
  const baseline = useMemo(() => (comparison ? evaluateSensor(comparison) : null), [comparison]);
  return (
    <section className="ss-box ss-compare">
      <div className="ss-line">
        <h2>Compare circuits</h2>
        <button className="hub-secondary" disabled={!result} onClick={() => pin(plan)}>
          {comparison ? 'Replace baseline' : 'Pin baseline'}
        </button>
      </div>
      {!comparison || !baseline || baseline.status === 'invalid' ? (
        <p>
          Pin this design before changing values or loading another example. The exported file keeps both
          circuits.
        </p>
      ) : (
        <>
          <p>
            Pinned · {comparison.name} · {verdict[baseline.status]}
          </p>
          <table>
            <caption className="sr-only">Circuit comparison</caption>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Pinned</th>
                <th>Current</th>
              </tr>
            </thead>
            <tbody>
              {metrics.map(([key, label, unit]) => (
                <tr key={key}>
                  <th scope="row">
                    {label} ({unit})
                  </th>
                  <td>{fmt(baseline[key])}</td>
                  <td>{result ? fmt(result[key]) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="ss-tools">
            <button className="hub-secondary" disabled={!result} onClick={swap}>
              Swap designs
            </button>
            <button className="ss-link" onClick={() => pin(null)}>
              Unpin
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function Trace({ plan, result }: ScopeProps) {
  return (
    <details className="ss-box ss-trace">
      <summary>Trace the calculation</summary>
      <p>
        The upper path X equals source resistance plus the upper resistor. The lower path Y is the lower
        resistor in parallel with the ADC input resistance.
      </p>
      <dl>
        <dt>Loaded gain g = Y / (X + Y)</dt>
        <dd>{fmt(result.gain)} V/V</dd>
        <dt>Thévenin resistance = X ∥ Y</dt>
        <dd>{fmt(result.rthKohm)} kΩ</dd>
        <dt>Time constant τ = (X ∥ Y) × C</dt>
        <dd>{fmt(result.tauUs)} µs</dd>
        <dt>Cutoff = 1 / (2π × τ)</dt>
        <dd>{frequency(result.cutoffHz)}</dd>
        <dt>
          Ideal step = {fmt(plan.referenceV)} V / 2<sup>{plan.bits}</sup>
        </dt>
        <dd>{fmt(result.lsbMv)} mV</dd>
        <dt>Input per step = ideal step / g</dt>
        <dd>{fmt(result.inputStepMv)} mV</dd>
        <dt>Span / reference before clipping</dt>
        <dd>{fmt(result.utilisationPct)}%</dd>
      </dl>
      <p>
        For the full input step, settle for τ × ln(2 × ADC voltage change / ideal step), with a minimum of
        zero. The longest time can occur between resistor tolerance endpoints. The planner also checks that
        interior peak.
      </p>
      <p>
        The nominal graph shows the unclipped pin voltage and the filter response relative to DC. Frequency
        uses a logarithmic scale. The ADC code floors the voltage divided by its ideal step and clamps to 0
        through {2 ** plan.bits - 1}.
      </p>
    </details>
  );
}

export function PrintInputs({ plan, comparison }: { plan: SensorPlan; comparison: SensorPlan | null }) {
  return (
    <div className="ss-print">
      <h2>{plan.name}</h2>
      <table>
        <caption>Design inputs</caption>
        <thead>
          <tr>
            <th>Setting</th>
            {comparison && <th>Pinned</th>}
            <th>Current</th>
          </tr>
        </thead>
        <tbody>
          {fieldKeys.map((key) => (
            <tr key={key}>
              <th scope="row">
                {sensorFields[key][0]} ({sensorFields[key][1]})
              </th>
              {comparison && <td>{comparison[key]}</td>}
              <td>{plan[key]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
