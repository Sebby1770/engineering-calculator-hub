import { useState } from 'react';
import type { BatteryMission, MissionResult } from '@/lib/batteryMission';

const format = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export function fmt(value: number) {
  if (value !== 0 && (Math.abs(value) < 0.01 || Math.abs(value) >= 1e7)) return value.toExponential(2);
  return format.format(value);
}

export function time(minutes: number) {
  if (minutes < 60 || minutes >= 600000) return fmt(minutes) + ' min';
  const whole = Math.round(minutes * 10) / 10;
  const hours = Math.floor(whole / 60);
  return hours + ' h' + (whole % 60 ? ' ' + fmt(whole % 60) + ' min' : '');
}

function axis(value: number) {
  const formatted = fmt(value);
  return formatted.length <= 7 ? formatted : value.toExponential(1);
}

export const verdict = {
  pass: 'Within limits',
  limit: 'At limit',
  fail: 'Over limit',
  invalid: 'Incomplete',
};

type MissionProps = { plan: BatteryMission; result: MissionResult };

// Draw the per-stage curve for typical missions. Very long schedules use cycle
// averages in the overview. The cursor always inspects the actual load sequence.
function Trace({ plan, result }: MissionProps) {
  const [tick, setTick] = useState(1000);
  const { stages, cycles } = plan;
  const { cycleMinutes, totalMinutes, packWh, usableWh, marginWh } = result;
  const fraction = tick / 1000;
  const cycle = Math.min(Math.floor((tick * cycles) / 1000), cycles - 1);
  let offset = cycleMinutes * ((tick * cycles) / 1000 - cycle);
  let spent = (cycle * packWh) / cycles;
  let selected = stages.length - 1;
  for (const [i, stage] of stages.entries()) {
    if (offset < stage.minutes || i === stages.length - 1) {
      spent += (result.stages[i].packWh * offset) / stage.minutes;
      selected = i;
      break;
    }
    offset -= stage.minutes;
    spent += result.stages[i].packWh;
  }
  const remaining = tick === 1000 ? marginWh : usableWh - spent;
  const scale = Math.max(usableWh, packWh);
  const y = (value: number) => Math.min(100, Math.max(0, (value / scale) * 100));
  const floor = y(usableWh);
  const overview = cycles > 48;
  let path = 'M0 0';
  if (!overview) {
    for (let c = 0; c < cycles; c++) {
      let minutes = c * cycleMinutes;
      let energy = (c * packWh) / cycles;
      stages.forEach((s, i) => {
        minutes += s.minutes;
        energy += result.stages[i].packWh;
        path += ` L${((minutes / totalMinutes) * 100).toFixed(5)} ${y(energy).toFixed(5)}`;
      });
    }
  } else path += ' L100 ' + y(packWh);
  const point = result.supply?.stages[selected];
  const input = point ? ' · ' + fmt(point.inputV) + ' V at converter' : '';
  const position =
    `${time(fraction * totalMinutes)}, cycle ${cycle + 1}, ${stages[selected].name}, ${fmt(remaining)} Wh balance` +
    input;
  return (
    <div className="bm-plot">
      <div className="bm-line bm-plot-title">
        <span>Usable energy · Wh</span>
        <span>{overview ? 'Cycle averages' : cycles === 1 ? '1 cycle' : cycles + ' cycles'}</span>
      </div>
      <div className="bm-grid">
        <svg
          role="img"
          aria-label={`Energy balance starts at ${fmt(usableWh)} Wh and ends at ${fmt(marginWh)} Wh after ${time(totalMinutes)}.`}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="bm-fill" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop offset="0%" stopColor="#6ff3d1" stopOpacity=".38" />
              <stop offset="100%" stopColor="#6ff3d1" stopOpacity=".02" />
            </linearGradient>
            <clipPath id="bm-positive">
              <rect width="100" height={floor} />
            </clipPath>
            <clipPath id="bm-negative">
              <rect y={floor} width="100" height={100 - floor} />
            </clipPath>
          </defs>
          <path d={path + ' V' + floor + ' H0 Z'} fill="url(#bm-fill)" clipPath="url(#bm-positive)" />
          <path
            d={path}
            stroke="#6ff3d1"
            strokeWidth="2.7"
            fill="none"
            vectorEffect="non-scaling-stroke"
            clipPath="url(#bm-positive)"
          />
          {marginWh < 0 && (
            <>
              <path d={path + ' V' + floor + ' H0 Z'} fill="#ff99812e" clipPath="url(#bm-negative)" />
              <path
                d={path}
                fill="none"
                stroke="#ff9f89"
                strokeWidth="2.7"
                vectorEffect="non-scaling-stroke"
                clipPath="url(#bm-negative)"
              />
            </>
          )}
          <path
            d={`M0 ${floor} H100`}
            stroke="#d4e0f4"
            strokeDasharray="4 4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="bm-axis top">{axis(usableWh)}</span>
        <span className="bm-axis bottom">{marginWh < 0 ? axis(marginWh) : 0}</span>
        {floor === 100 && (
          <span className="bm-axis" style={{ top: '50%' }}>
            {axis(usableWh / 2)}
          </span>
        )}
        {floor > 15 && floor < 85 && (
          <span className="bm-axis" style={{ top: floor + '%' }}>
            0
          </span>
        )}
        <div className="bm-cursor" style={{ left: fraction * 100 + '%' }}>
          <span style={{ top: y(spent) + '%' }} />
        </div>
        <input
          aria-label="Inspect elapsed time"
          aria-valuetext={position}
          type="range"
          min={0}
          max={1000}
          value={tick}
          onChange={(e) => setTick(e.target.valueAsNumber)}
        />
      </div>
      <div className="bm-line bm-labels">
        <span>0 min</span>
        <span>{time(totalMinutes / 2)}</span>
        <span>{time(totalMinutes)}</span>
      </div>
      <div className="bm-readout no-print">
        <span>
          <span aria-hidden="true" className="bm-move">
            ↔
          </span>{' '}
          {time(fraction * totalMinutes)} · {cycle + 1}/{cycles} · {stages[selected].name} ·{' '}
          {fmt(stages[selected].loadW)} W{input}
        </span>
        <strong>{fmt(remaining)} Wh</strong>
      </div>
    </div>
  );
}

export default function Discharge({ plan, result }: MissionProps) {
  return (
    <section className="bm-scope">
      <div className="bm-line">
        <h2>Mission balance</h2>
        <span className="bm-verdict" data-status={result.status}>
          {verdict[result.status]}
        </span>
      </div>
      <div className="bm-stats">
        <div>
          <span>{result.marginWh < 0 ? 'Energy shortfall' : 'Energy reserve'}</span>
          <strong data-low={result.marginWh <= 0}>{fmt(Math.abs(result.marginWh))} Wh</strong>
        </div>
        <div>
          <span>Peak current</span>
          <strong data-low={result.marginA <= 0}>{fmt(result.peakA)} A</strong>
        </div>
        <div>
          <span>Energy endurance</span>
          <strong>{time(result.enduranceMinutes)}</strong>
        </div>
      </div>
      <Trace plan={plan} result={result} />
      <div className="bm-decision" aria-live="polite" aria-atomic="true">
        <span className="sr-only">{verdict[result.status]}. </span>
        {result.supply && (
          <span
            className="bm-supply-verdict"
            data-issue={result.supply.marginV <= 0 || result.supply.atTransferLimit}
          >
            {plan.stages[result.peakAt].name} · {fmt(result.supply.minInputV)} V at converter
            {result.supply.marginV < 0
              ? ' · ' + fmt(-result.supply.marginV) + ' V below minimum'
              : result.supply.marginV === 0
                ? ' · At minimum input'
                : ' · ' + fmt(result.supply.marginV) + ' V above minimum'}
            {result.supply.atTransferLimit && ' · At peak transfer power'}
          </span>
        )}
        {result.marginWh < 0
          ? `Energy runs out in ${plan.stages[result.depletedAt].name} after ${time(result.enduranceMinutes)}. `
          : result.marginWh === 0
            ? 'The schedule uses all available energy. '
            : `${fmt(result.marginWh)} Wh left after ${time(result.totalMinutes)}. `}
        {result.marginA < 0
          ? `${plan.stages[result.peakAt].name} exceeds the current limit by ${fmt(-result.marginA)} A. `
          : result.marginA === 0
            ? `${plan.stages[result.peakAt].name} reaches the current limit. `
            : `${fmt(result.marginA)} A of headroom at peak load.`}
      </div>
    </section>
  );
}
