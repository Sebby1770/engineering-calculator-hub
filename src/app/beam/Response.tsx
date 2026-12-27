import { useState, type PointerEvent } from 'react';
import type { BeamPlan, BeamResult, BeamStation } from '@/lib/beamPlan';
import Diagram from './Diagram';
import { download, format, verdict, type Design } from './display';

const traces = [
  { label: 'Shear', field: 'shearKn', peak: 'peakShear', unit: 'kN', color: '#ffc372' },
  { label: 'Moment', field: 'momentKnm', peak: 'peakMoment', unit: 'kN·m', color: '#85bcff' },
  { label: 'Deflection', field: 'deflectionMm', peak: 'peakDeflection', unit: 'mm', color: '#6de6ce' },
] as const;

function exportStations(result: BeamResult) {
  const data = result.stations.map((s) =>
    [s.atM, s.shearKn, s.momentKnm, s.deflectionMm, s.slopeRad].join(','),
  );
  download(
    'beam-stations.csv',
    'text/csv',
    'station_m,shear_kN,moment_kNm,deflection_mm,slope_rad\r\n' + data.join('\r\n'),
  );
}

type Props = Design & {
  preview: (next: BeamPlan | null) => void;
  commit: (next: BeamPlan) => void;
  baseline?: BeamResult;
};

export default function Response({ plan, result, baseline, preview, commit }: Props) {
  const { spanM } = plan;
  const [cursor, setCursor] = useState<{ x: number; span: number } | null>(null);
  const atM = cursor?.span === spanM ? cursor.x : spanM / 2;
  const station = result.at(atM);
  const jump = atM > 0 && atM < spanM && plan.points.some((p) => p.atM === atM && p.loadKn > 0);
  const left = jump ? result.at(atM, 'left') : null;
  const shear = (left ? format(left.shearKn) + ' → ' : '') + format(station.shearKn);
  const inspect = (x: number) => setCursor({ x, span: spanM });
  function scrub(e: PointerEvent<SVGSVGElement>) {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - left) / width)) * spanM;
    const nearest = plan.points.find((p) => Math.abs(p.atM - x) * width <= spanM * 4);
    inspect(nearest?.atM ?? x);
  }

  return (
    <section className="bm-response" aria-label="Beam response">
      <div className="bm-strip">
        <div>
          <h2>{plan.name}</h2>
          <span>
            {plan.support === 'simple' ? 'Simply supported' : 'Cantilever'} · {format(result.totalKn)} kN
            applied
          </span>
        </div>
        <b role="status" className={`bm-badge bm-${result.status}`}>
          {verdict(result)}
        </b>
      </div>
      <div className="bm-blueprint">
        <Diagram plan={plan} result={result} preview={preview} commit={commit} inspect={inspect} />
        <p>
          {plan.points.length > 0 && (
            <span className="bm-screen">Drag amber loads or use the arrow keys. </span>
          )}
          Dashed deflection is exaggerated.
        </p>
      </div>
      <div className="bm-plots">
        <div className="bm-strip">
          <label htmlFor="bm-cursor">
            Station <b>{format(atM, 6)} m</b>
          </label>
          <span>Slope {format(station.slopeRad * 1000)} mrad</span>
        </div>
        <div className="bm-span bm-ruler">
          <input
            id="bm-cursor"
            type="range"
            min={0}
            max={1000}
            value={Math.round((atM / spanM) * 1000)}
            aria-label="Station cursor"
            aria-valuetext={`${format(atM, 6)} m. Shear ${shear} kN, moment ${format(station.momentKnm)} kN·m, deflection ${format(station.deflectionMm)} mm.`}
            onChange={(e) => inspect(spanM * (Number(e.target.value) / 1000))}
          />
          <div>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <span key={t} style={{ left: `${100 * t}%` }}>
                {format(t * spanM)}
              </span>
            ))}
          </div>
        </div>
        {traces.map(({ label, field, peak, unit, color }) => {
          const max = result[peak];
          const down = field === 'deflectionMm';
          const limit = Math.max(Math.abs(max.value), Math.abs(baseline?.[peak].value ?? 0)) || 1;
          const zero = field === 'shearKn' ? 50 : down || plan.support === 'cantilever' ? 8 : 92;
          const scale = zero === 50 ? 42 : 84;
          const y = (n: number) => zero + (down ? 1 : -1) * scale * (n / limit);
          const path = (stations: BeamStation[]) =>
            stations
              .map(
                (s, i) =>
                  `${i === 0 ? 'M' : 'L'}${((100 * s.atM) / spanM).toFixed(4)},${y(s[field]).toFixed(4)}`,
              )
              .join(' ');
          const curve = path(result.stations);
          const position = { left: `${(atM / spanM) * 100}%`, background: color };
          return (
            <div className="bm-track" key={field}>
              <div className="bm-strip">
                <h3 style={{ color }}>{label}</h3>
                <button title={`Inspect peak ${label.toLowerCase()}`} onClick={() => inspect(max.atM)}>
                  Peak {format(max.value)} {unit} at {format(max.atM)} m
                </button>
                <b>
                  {field === 'shearKn' ? shear : format(station[field])} {unit}
                </b>
              </div>
              <div className="bm-span bm-graph">
                <svg
                  viewBox="0 0 100 100"
                  aria-hidden="true"
                  preserveAspectRatio="none"
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    scrub(e);
                  }}
                  onPointerMove={scrub}
                >
                  <path d={`M0 ${zero}H100`} stroke="#678299" vectorEffect="non-scaling-stroke" />
                  <path d={curve + `V${zero}H0Z`} fill={color} fillOpacity=".18" />
                  <path
                    d={curve}
                    stroke={color}
                    strokeWidth="2"
                    fill="none"
                    vectorEffect="non-scaling-stroke"
                  />
                  {baseline && (
                    <path
                      d={path(baseline.stations)}
                      stroke="white"
                      strokeDasharray="5 4"
                      strokeWidth="1.5"
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <path
                    d={`M${(atM / spanM) * 100} 0V100`}
                    stroke="#f5faff"
                    vectorEffect="non-scaling-stroke"
                    strokeDasharray="3 2"
                  />
                </svg>
                <i style={{ ...position, top: `${y(station[field])}%` }} />
                {left && field === 'shearKn' && <i style={{ ...position, top: `${y(left.shearKn)}%` }} />}
              </div>
            </div>
          );
        })}
        <div className="bm-strip bm-hint">
          <span>
            {baseline && 'White dashes show the baseline. '}
            {jump ? 'Shear shows left → right at the load.' : 'Positive deflection is downward.'}
          </span>
          <button className="bm-screen" onClick={() => exportStations(result)}>
            Station CSV ↓
          </button>
        </div>
      </div>
    </section>
  );
}
