import { useMemo, useState } from 'react';
import { chainAxes, chainStudy, chainTargets, type ChainAxis } from '@/lib/chainStudy';
import type { ChainRun, ChainStep } from '@/lib/chain';
import { formatEngineering } from '@/lib/engineeringCalculations';

const key = ({ index, id }: ChainAxis) => [index, id].join('.');
const display = (v: number, unit?: string) => `${formatEngineering(v)} ${unit ?? ''}`;

function Axis({
  name,
  axis,
  options,
  change,
}: {
  name: string;
  axis: ChainAxis;
  options: ChainAxis[];
  change: (key: string) => void;
}) {
  return (
    <label>
      {name}
      <select value={key(axis)} onChange={(e) => change(e.target.value)}>
        {options.map((item) => (
          <option key={key(item)} value={key(item)}>
            {item.index + 1} · {item.label}
            {item.unit ? ` (${item.unit})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

type Props = { steps: ChainStep[]; runs: ChainRun[]; apply: (steps: ChainStep[], index: number) => void };

export default function Study({ steps, runs, apply }: Props) {
  const [source, setSource] = useState('0.intensityMmPerHour');
  const [target, setTarget] = useState('');
  const [snapshot, setSnapshot] = useState(steps);
  const inputs = chainAxes(steps, runs);
  const input = inputs.find((item) => key(item) === source) ?? inputs[0];
  if (!input) return null;
  const outputs = chainTargets(steps, runs, input);
  const output = outputs.find((item) => key(item) === target) ?? outputs[0];
  if (!output) return null;
  return (
    <section className="ch-study" aria-label="Sensitivity study">
      <div className="ch-line">
        <div>
          <h2>Sensitivity study</h2>
          <p>
            Vary one nonzero, continuous input from 80% to 120% of its current value. All other manual inputs
            stay fixed.
          </p>
        </div>
        {steps !== snapshot && (
          <button className="hub-secondary" onClick={() => setSnapshot(steps)}>
            Run 21 samples
          </button>
        )}
      </div>
      <div className="ch-axes">
        <Axis
          name="Vary input"
          axis={input}
          options={inputs}
          change={(value) => {
            setSource(value);
            setTarget('');
          }}
        />
        <Axis name="Measure output" axis={output} options={outputs} change={setTarget} />
      </div>
      {steps === snapshot && (
        <Plot
          key={key(input) + '/' + key(output)}
          steps={steps}
          input={input}
          output={output}
          apply={apply}
        />
      )}
    </section>
  );
}

function Plot({
  steps,
  input,
  output,
  apply,
}: Pick<Props, 'steps' | 'apply'> & { input: ChainAxis; output: ChainAxis }) {
  const [index, setIndex] = useState(10);
  const samples = useMemo(() => chainStudy(steps, input, output), [steps, input, output]);
  const values = samples.flatMap(({ y }) => (y === undefined ? [] : [y]));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const scale = Math.max(Math.abs(min), Math.abs(max), 1);
  const xy = (i: number) => {
    const y = samples[i].y;
    const span = max / scale - min / scale;
    return { x: 5 * i, y: y === undefined || !span ? 50 : 94 - 88 * ((y / scale - min / scale) / span) };
  };
  const point = samples[index];
  return (
    <div className="ch-plot">
      <div>
        <p className="ch-range">
          {min === max
            ? 'Constant at ' + display(min, output.unit)
            : 'Output range · ' + display(min, output.unit) + ' to ' + display(max, output.unit)}{' '}
          · Drag or use arrow keys
        </p>
        <div className="ch-chart">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            {samples.map(({ y }, i) => {
              if (!i || y === undefined || samples[i - 1].y === undefined) return null;
              return (
                <line
                  key={i}
                  x1={xy(i - 1).x}
                  y1={xy(i - 1).y}
                  x2={xy(i).x}
                  y2={xy(i).y}
                  vectorEffect="non-scaling-stroke"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              );
            })}
          </svg>
          {samples.map(({ y }, i) => (
            <i
              key={i}
              aria-hidden="true"
              data-active={i === index}
              data-valid={y !== undefined}
              style={{ left: xy(i).x + '%', top: xy(i).y + '%' }}
            />
          ))}
          <input
            type="range"
            min={0}
            max={20}
            step={1}
            value={index}
            onChange={(e) => setIndex(Number(e.target.value))}
            aria-label="Inspect sample"
            aria-valuetext={`${80 + index * 2}% · ${display(point.x, input.unit)} · ${point.y === undefined ? point.error : display(point.y, output.unit)}`}
          />
        </div>
        <div className="ch-line">
          <span>80%</span>
          <span>100% · Current</span>
          <span>120%</span>
        </div>
      </div>
      <div className="ch-inspect">
        <div className="ch-label">
          {80 + 2 * index}% · {values.length}/21 calculated
        </div>
        <p>
          {input.label} · {display(point.x, input.unit)}
        </p>
        {point.y !== undefined ? (
          <strong>
            {output.label} · {display(point.y, output.unit)}
          </strong>
        ) : (
          <p className="ch-error">{point.error}</p>
        )}
        <p className="ch-note">Review model warnings and limits for any sample you apply.</p>
        <button
          className="ch-action"
          disabled={index === 10 || !!point.error}
          onClick={() => apply(point.steps, input.index)}
        >
          Apply sample
        </button>
      </div>
    </div>
  );
}
