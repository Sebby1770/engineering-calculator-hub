import { MAX_DISTRIBUTED_LOADS, MAX_POINT_LOADS, resizeBeam, type BeamPlan } from '@/lib/beamPlan';
import { format } from './display';

type FieldProps = {
  label: string;
  unit: string;
  value: number;
  change: (value: number) => void;
  prefix?: string;
  min?: number;
  max: number;
  invalid?: boolean;
};

function Field({ label, unit, value, change, prefix, min = 0, max, invalid }: FieldProps) {
  const name = prefix ? `${prefix} ${label.toLowerCase()}` : label;
  const unitId = 'beam-' + name.replace(/\W+/g, '-');
  return (
    <label>
      {label}
      <span className="bm-number">
        <input
          type="number"
          aria-label={name}
          aria-invalid={invalid || !Number.isFinite(value) || value < min || value > max || undefined}
          aria-describedby={unitId}
          min={min}
          max={max}
          step="any"
          value={Number.isFinite(value) ? value : ''}
          onChange={(e) => change(e.currentTarget.valueAsNumber)}
        />
        <small id={unitId}>{unit}</small>
      </span>
    </label>
  );
}

function Section({ plan }: { plan: BeamPlan }) {
  const { widthMm, depthMm } = plan;
  if (!(widthMm > 0 && depthMm > 0)) return null;
  const scale = 68 / Math.max(widthMm, depthMm);
  const w = widthMm * scale,
    h = depthMm * scale;
  return (
    <svg className="bm-section" viewBox="-50 -50 100 100" aria-hidden="true">
      <defs>
        <pattern id="bm-hatch" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="currentColor" strokeOpacity=".4" />
        </pattern>
      </defs>
      <rect
        width={w}
        height={h}
        x={-w / 2}
        y={-h / 2}
        fill="url(#bm-hatch)"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M-44 0H44" stroke="currentColor" strokeDasharray="8,3,2,3" />
      <path d={`M${-w / 2} -44v6m0 -3h${w}m0 -3v6M39 ${-h / 2}h6m-3 0v${h}m-3 0h6`} stroke="currentColor" />
    </svg>
  );
}

type Props = {
  plan: BeamPlan;
  lastSpan: number;
  update: (next: BeamPlan, field?: string) => void;
  endField: () => void;
  error?: string;
};

export default function Controls({ plan, lastSpan, update, endField, error }: Props) {
  const { points, distributed, support } = plan;
  const addPoint = () => {
    // Bisect the widest clear part of the span to keep each new handle reachable.
    const bounds = [0, ...points.map((p) => p.atM).filter(Number.isFinite), lastSpan].sort((a, b) => a - b);
    let gap = 0,
      atM = lastSpan / 2;
    bounds.slice(1).forEach((end, i) => {
      if (bounds[i] >= 0 && end <= lastSpan && end - bounds[i] > gap) {
        gap = end - bounds[i];
        atM = (bounds[i] + end) / 2;
      }
    });
    update({ ...plan, points: [...points, { loadKn: 5, atM }] });
  };
  return (
    <section className="bm-card bm-controls" aria-label="Beam inputs" onBlur={endField}>
      <fieldset>
        <legend>Beam &amp; supports</legend>
        <div className="bm-fields bm-name">
          <label>
            Design name
            <input
              type="text"
              value={plan.name}
              maxLength={80}
              aria-invalid={!plan.name.trim() || undefined}
              onChange={(e) => update({ ...plan, name: e.target.value }, 'name')}
            />
          </label>
          <Field
            label="Span"
            unit="m"
            min={0.05}
            max={100}
            value={plan.spanM}
            change={(spanM) =>
              update(
                spanM >= 0.05 && spanM <= 100
                  ? resizeBeam({ ...plan, spanM: lastSpan }, spanM)
                  : { ...plan, spanM },
                'span',
              )
            }
          />
        </div>
        <div className="bm-switch">
          <button aria-pressed={support === 'simple'} onClick={() => update({ ...plan, support: 'simple' })}>
            <svg aria-hidden="true" viewBox="0 0 38 20">
              <path d="M2 5H36M7 6L2 14H12ZM31 6L26 14H36ZM26 17H36" />
            </svg>
            Simply supported
          </button>
          <button
            aria-label="Cantilever support"
            aria-pressed={support === 'cantilever'}
            onClick={() => update({ ...plan, support: 'cantilever' })}
          >
            <svg aria-hidden="true" viewBox="0 0 38 20">
              <path d="M7 9H37M7 1V19M1 8L7 2M1 14L7 8M1 20L7 14" />
            </svg>
            Cantilever
          </button>
        </div>
        <p>Positions start at the left end and scale with the span.</p>
      </fieldset>
      <fieldset>
        <legend>Applied loads</legend>
        {points.map((point, i) => {
          const prefix = `Point ${i + 1}`;
          return (
            <div key={i} className="bm-load">
              <span className="bm-tag">P{i + 1}</span>
              <Field
                label="Force"
                prefix={prefix}
                unit="kN"
                max={1e6}
                value={point.loadKn}
                change={(loadKn) =>
                  update(
                    { ...plan, points: points.map((p, j) => (i === j ? { ...p, loadKn } : p)) },
                    prefix + '-force',
                  )
                }
              />
              <Field
                label="Position"
                prefix={prefix}
                unit="m"
                max={lastSpan}
                value={point.atM}
                change={(atM) =>
                  update(
                    { ...plan, points: points.map((p, j) => (i === j ? { ...p, atM } : p)) },
                    prefix + '-position',
                  )
                }
              />
              <button
                aria-label={`Remove point ${i + 1}`}
                onClick={() => update({ ...plan, points: points.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          );
        })}
        {distributed.map((load, i) => {
          const prefix = `Load ${i + 1}`;
          const invalid = load.startM >= load.endM;
          return (
            <div key={i} className="bm-load bm-uniform">
              <span className="bm-tag">W{i + 1}</span>
              <Field
                label="Intensity"
                prefix={prefix}
                unit="kN/m"
                max={1e6}
                value={load.knPerM}
                change={(knPerM) =>
                  update(
                    { ...plan, distributed: distributed.map((q, j) => (i === j ? { ...q, knPerM } : q)) },
                    prefix + '-intensity',
                  )
                }
              />
              <Field
                label="Start"
                prefix={prefix}
                unit="m"
                max={lastSpan}
                invalid={invalid}
                value={load.startM}
                change={(startM) =>
                  update(
                    { ...plan, distributed: distributed.map((q, j) => (i === j ? { ...q, startM } : q)) },
                    prefix + '-start',
                  )
                }
              />
              <Field
                label="End"
                prefix={prefix}
                unit="m"
                max={lastSpan}
                invalid={invalid}
                value={load.endM}
                change={(endM) =>
                  update(
                    { ...plan, distributed: distributed.map((q, j) => (i === j ? { ...q, endM } : q)) },
                    prefix + '-end',
                  )
                }
              />
              <button
                aria-label={`Remove distributed load ${i + 1}`}
                onClick={() => update({ ...plan, distributed: distributed.filter((_, j) => j !== i) })}
              >
                ×
              </button>
            </div>
          );
        })}
        <div className="bm-actions">
          <button className="bm-link" disabled={points.length >= MAX_POINT_LOADS} onClick={addPoint}>
            + Point load
          </button>
          <button
            className="bm-link"
            disabled={distributed.length >= MAX_DISTRIBUTED_LOADS}
            onClick={() =>
              update({ ...plan, distributed: [...distributed, { startM: 0, endM: lastSpan, knPerM: 1 }] })
            }
          >
            + Distributed load
          </button>
        </div>
        <p>Downward loads only. Include self-weight as a distributed load if needed.</p>
      </fieldset>
      <fieldset>
        <legend>Solid rectangle</legend>
        <div className="bm-fields bm-dims">
          <Section plan={plan} />
          <Field
            label="Width"
            unit="mm"
            value={plan.widthMm}
            min={1}
            max={5000}
            change={(widthMm) => update({ ...plan, widthMm }, 'width')}
          />
          <Field
            label="Depth"
            unit="mm"
            value={plan.depthMm}
            min={1}
            max={5000}
            change={(depthMm) => update({ ...plan, depthMm }, 'depth')}
          />
        </div>
        <div className="bm-fields">
          <Field
            label="Elastic modulus"
            unit="GPa"
            value={plan.modulusGpa}
            min={0.001}
            max={1000}
            change={(modulusGpa) => update({ ...plan, modulusGpa }, 'E')}
          />
          <div className="bm-inertia">
            Second moment of area
            <strong>
              {plan.widthMm > 0 && plan.depthMm > 0
                ? format((plan.widthMm * plan.depthMm ** 3) / 12, 6) + ' mm⁴'
                : '—'}
            </strong>
          </div>
        </div>
      </fieldset>
      <fieldset>
        <legend>Design limits</legend>
        <div className="bm-fields">
          <Field
            label="Allowable stress"
            unit="MPa"
            value={plan.allowableMpa}
            min={0.001}
            max={1e4}
            change={(allowableMpa) => update({ ...plan, allowableMpa }, 'stress')}
          />
          <Field
            label="Deflection divisor"
            unit="L / n"
            value={plan.deflectionRatio}
            min={1}
            max={1e4}
            change={(deflectionRatio) => update({ ...plan, deflectionRatio }, 'ratio')}
          />
        </div>
      </fieldset>
      {error && <div className="bm-error">{error}</div>}
    </section>
  );
}
