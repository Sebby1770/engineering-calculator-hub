import { useState } from 'react';
import type { SensorPlan, SensorResult } from '@/lib/sensorPlan';

const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
export function fmt(n: number) {
  return n !== 0 && (Math.abs(n) < 0.001 || Math.abs(n) >= 1e6) ? n.toExponential(2) : number.format(n);
}
export function frequency(n: number) {
  return n >= 1e6 ? fmt(n / 1e6) + ' MHz' : n >= 1000 ? fmt(n / 1000) + ' kHz' : fmt(n) + ' Hz';
}
export const verdict = { pass: 'Within limits', limit: 'At limit', fail: 'Over limit' };
export type ScopeProps = { plan: SensorPlan; result: SensorResult };

function diagramNumber(n: number) {
  const str = fmt(n);
  return str.length > 6 ? n.toExponential(1) : str;
}

function Schematic({ plan, result }: ScopeProps) {
  return (
    <div className="ss-board">
      <svg
        role="img"
        aria-label={`Source through ${plan.sourceKohm} kΩ and ${plan.topKohm} kΩ to the ADC. Lower resistor, shunt capacitor and ADC input resistance connect the node to ground.`}
        viewBox="0 0 610 184"
      >
        <g fill="none" stroke="#8fa7c1" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
          <path d="M46 124V160H538V132M277 130V160M405 114V160M277 160V170m-15 0h30m-25 6h20m-15 6h10" />
          <path
            stroke="#69e7d3"
            d="M46 80V50H82l5 -10 10 20 10 -20 10 20 10 -20 5 10h44l5 -10 10 20 10 -20 10 20 10 -20 5 10H472M277 50V78M405 50V104"
          />
          <circle cx="46" cy="102" r="22" stroke="#69e7d3" fill="#102b3d" />
          <path
            d="M32 102q7 -20 14 0t14 0M277 78l-10 5 20 10 -20 10 20 10 -20 10 10 7M386 104H424M386 114H424"
            stroke="#69e7d3"
          />
          <path d="M472 33h107l23 49 -23 50H472Z" fill="#173e53" stroke="#7cccf7" />
          <g fill="#69e7d3" stroke="none">
            <circle cx="277" cy="50" r="4" />
            <circle cx="405" cy="50" r="4" />
          </g>
        </g>
        <g fill="#d5e7fa" fontSize="17" textAnchor="middle">
          <text x="107" y="22">
            Rs
          </text>
          <text x="201" y="22">
            R1
          </text>
          <text x="107" y="84">
            {diagramNumber(plan.sourceKohm)}k
          </text>
          <text x="201" y="84">
            {diagramNumber(plan.topKohm)}k
          </text>
          <text x="78" y="147">
            Vin
          </text>
          <text x="343" y="105">
            R2
          </text>
          <text x="343" y="126">
            {diagramNumber(plan.bottomKohm)}k
          </text>
          <text x="362" y="30" fill="#81f6d3">
            Vout
          </text>
          <text x="428" y="87">
            C
          </text>
          <text x="532" y="58" fill="#a0dcff">
            ADC
          </text>
          <text x="532" y="85">
            {plan.bits} bit
          </text>
          <text x="532" y="111">
            {diagramNumber(plan.referenceV)} V
          </text>
        </g>
      </svg>
      <p>
        C = {fmt(plan.capNf)} nF · ADC input = {fmt(plan.loadKohm)} kΩ · Nominal gain = {fmt(result.gain)}
      </p>
    </div>
  );
}

function Response({ result }: ScopeProps) {
  const [isStep, setStep] = useState(true);
  const [cursor, setCursor] = useState(50);
  const axis = (v: number) => (isStep ? v * 10 * result.tauUs : result.cutoffHz * 10 ** (4 * v - 2));
  const sample = (v: number) => (isStep ? 1 - Math.exp(-10 * v) : 1 / Math.sqrt(1 + 10 ** (8 * v - 4)));
  const y = (v: number) => 100 * (1 - sample(v));
  const line = Array.from(
    { length: 161 },
    (_, i) => `${i === 0 ? 'M' : 'L'}${(i / 160) * 100},${y(i / 160).toFixed(5)}`,
  ).join(' ');
  const frac = cursor / 100;
  const voltage = result.lowV + (result.highV - result.lowV) * sample(frac);
  const residual = ((result.highV - result.lowV) * Math.exp(-10 * frac) * 1000) / result.lsbMv;
  const value = isStep
    ? `${fmt(axis(frac))} µs · ${fmt(voltage)} V · ${fmt(residual)} LSB remaining`
    : `${frequency(axis(frac))} · ${fmt(20 * Math.log10(sample(frac)))} dB · ${fmt(sample(frac) * 100)}% of DC gain`;
  const label = isStep ? 'Step response' : 'Filter response';
  return (
    <div className="ss-response">
      <div className="ss-line">
        <div className="ss-tabs" role="group" aria-label="Nominal plot">
          <button aria-pressed={isStep} onClick={() => setStep(true)}>
            Step
          </button>
          <button aria-pressed={!isStep} onClick={() => setStep(false)}>
            Frequency
          </button>
        </div>
        <span>{isStep ? 'Nominal step · V' : 'Relative gain · %'}</span>
      </div>
      <div className="ss-chart">
        <svg
          viewBox="0 0 100 100"
          role="img"
          preserveAspectRatio="none"
          aria-label={
            isStep
              ? `Input step from ${fmt(result.lowV)} to ${fmt(result.highV)} volts at the ADC, time constant ${fmt(result.tauUs)} microseconds.`
              : `Low-pass filter, corner frequency ${frequency(result.cutoffHz)}.`
          }
        >
          <defs>
            <linearGradient id="ss-shade" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#5cedd3" stopOpacity=".34" />
              <stop offset="1" stopColor="#5cedd3" stopOpacity=".04" />
            </linearGradient>
          </defs>
          <path d={line + ' V100 H0Z'} fill="url(#ss-shade)" />
          <path d={line} fill="none" stroke="#68edcf" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          <path
            d={`M${cursor} 0v100`}
            stroke="#b0dcff"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i style={{ left: cursor + '%', top: y(frac).toFixed(5) + '%' }} />
        <span className="ss-high">{isStep ? diagramNumber(result.highV) : '100'}</span>
        <span className="ss-low">{isStep ? diagramNumber(result.lowV) : '0'}</span>
        <input
          aria-label={label + ' cursor'}
          aria-valuetext={value}
          type="range"
          min={0}
          max={100}
          step={1}
          value={cursor}
          onChange={(e) => setCursor(Number(e.target.value))}
        />
      </div>
      <div className="ss-labels">
        {[0, 0.5, 1].map((x) => (
          <span key={x}>{isStep ? fmt(axis(x)) + ' µs' : frequency(axis(x))}</span>
        ))}
      </div>
      <div className="ss-cursor">
        <span aria-hidden="true">↔ </span>
        {value}
      </div>
    </div>
  );
}

export default function Scope({ plan, result }: ScopeProps) {
  return (
    <section className="ss-scope">
      <div className="ss-line">
        <h2>Sensor to ADC</h2>
        <span role="status" data-state={result.status}>
          {verdict[result.status]}
        </span>
      </div>
      {result.issues.length > 0 && (
        <a className="ss-fault" href="#sensor-margins">
          Check {result.issues.join(' · ')} ↓
        </a>
      )}
      <div className="ss-stats">
        <div>
          Nominal pin range
          <strong>
            {fmt(result.lowV)} – {fmt(result.highV)} V
          </strong>
        </div>
        <div>
          Ideal codes
          <strong>
            {result.lowCode} – {result.highCode}
          </strong>
        </div>
        <div>
          Input per LSB<strong>{fmt(result.inputStepMv)} mV</strong>
        </div>
      </div>
      <Schematic plan={plan} result={result} />
      <Response plan={plan} result={result} />
    </section>
  );
}
