import { useMemo } from 'react';
import { BEAM_VERSION, evaluateBeam, minimumDepth, type BeamPlan } from '@/lib/beamPlan';
import { describe, format, verdict, type Design } from './display';

export function Sizing({ plan, result, apply }: Design & { apply: (p: BeamPlan) => void }) {
  const depthMm = useMemo(() => minimumDepth(plan), [plan]);
  const proposal = depthMm ? { ...plan, depthMm } : null;
  const preview = proposal && evaluateBeam(proposal);
  return (
    <section className="bm-card bm-check">
      <div className="bm-strip">
        <h2>Stress &amp; deflection</h2>
        <span className={`bm-${result.status}`}>{verdict(result)}</span>
      </div>
      <div className="bm-columns">
        {result.checks.map(({ label, unit, margin }) => {
          const demand = unit === 'MPa' ? result.stressMpa : result.peakDeflection.value;
          const limit = unit === 'MPa' ? plan.allowableMpa : result.limitMm;
          const pct = (100 * demand) / limit;
          return (
            <div key={label} className={margin > 0 ? 'bm-pass' : margin < 0 ? 'bm-fail' : 'bm-limit'}>
              <h3>{label}</h3>
              <strong>
                {format(demand)}{' '}
                <small>
                  / {format(limit)} {unit}
                </small>
              </strong>
              <div className="bm-bar">
                <i style={{ width: `${Math.min(100, pct)}%` }} />
              </div>
              <div className="bm-strip">
                <b>{format(pct)}% used</b>
                <span>
                  {format(Math.abs(margin))} {unit} {margin < 0 ? 'over' : 'left'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="bm-suggestion">
        {preview?.status === 'pass' && proposal ? (
          <>
            <div>
              <h3>{depthMm} mm minimum whole depth</h3>
              <p>
                At {plan.widthMm} mm wide, this gives {format(preview.stressMpa)} MPa and{' '}
                {format(preview.peakDeflection.value)} mm. Both checks have positive margin under the same
                loads.
              </p>
            </div>
            {depthMm !== plan.depthMm && (
              <button className="hub-primary bm-screen" onClick={() => apply(proposal)}>
                Apply {depthMm} mm
              </button>
            )}
          </>
        ) : (
          <p>No depth up to 5,000 mm clears both limits. Review the width, span and applied loads.</p>
        )}
      </div>
    </section>
  );
}

export function Comparison({
  plan,
  result,
  baseline,
  pin,
  swap,
  clear,
}: Design & {
  baseline: Design | null;
  pin: () => void;
  swap: () => void;
  clear: () => void;
}) {
  const rows =
    baseline &&
    ([
      ['Depth', 'mm', baseline.plan.depthMm, plan.depthMm],
      ['Peak moment', 'kN·m', baseline.result.peakMoment.value, result.peakMoment.value],
      ['Bending stress', 'MPa', baseline.result.stressMpa, result.stressMpa],
      ['Deflection', 'mm', baseline.result.peakDeflection.value, result.peakDeflection.value],
    ] as const);
  return (
    <section className={`bm-card bm-compare ${baseline ? '' : 'bm-screen'}`} id="beam-comparison">
      <div className="bm-strip">
        <h2>Compare designs</h2>
        {baseline ? (
          <div className="bm-actions bm-screen">
            <button className="bm-link" onClick={clear}>
              Clear baseline
            </button>
            <button className="hub-secondary" onClick={swap}>
              Swap designs
            </button>
          </div>
        ) : null}
      </div>
      {baseline ? (
        <>
          <p>
            <b>{baseline.plan.name}</b> · {describe(baseline.plan)} · {verdict(baseline.result)}
          </p>
          {(plan.spanM !== baseline.plan.spanM || plan.support !== baseline.plan.support) && (
            <p>Match the baseline span and support type to overlay its curves.</p>
          )}
          <table>
            <thead>
              <tr>
                <th>Measure</th>
                <th>Baseline</th>
                <th>Current</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              {rows?.map(([name, unit, before, now]) => (
                <tr key={name}>
                  <th scope="row">
                    {name} <small>{unit}</small>
                  </th>
                  <td>{format(before)}</td>
                  <td>{format(now)}</td>
                  <td>
                    {now > before ? '+' : ''}
                    {format(now - before)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <>
          <p>
            Pin this beam, then change a load or section. Compare peak values and see the original curves
            overlaid in white.
          </p>
          <button className="hub-secondary" onClick={pin}>
            Pin current design
          </button>
        </>
      )}
    </section>
  );
}

export function PrintInputs({ plan }: { plan: BeamPlan }) {
  return (
    <section className="bm-print bm-card">
      <h2>EngCalc Hub · Beam planner v{BEAM_VERSION}</h2>
      <p>
        {describe(plan)} · E = {plan.modulusGpa} GPa · Allowable {plan.allowableMpa} MPa · L/
        {plan.deflectionRatio}
      </p>
      {plan.points.map((p, i) => (
        <p key={i}>
          P{i + 1} · {p.loadKn} kN at {p.atM} m
        </p>
      ))}
      {plan.distributed.map((q, i) => (
        <p key={i}>
          W{i + 1} · {q.knPerM} kN/m from {q.startM} to {q.endM} m
        </p>
      ))}
      <p>
        Static, small-deflection bending. Only listed loads are applied. Check shear, stability, connections
        and code combinations independently.
      </p>
    </section>
  );
}
