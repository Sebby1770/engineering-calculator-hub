import { useRef, type KeyboardEvent } from 'react';
import { nearest, type Study, type Target, type MapPoint } from '@/lib/designLab';
import { formatValue, signedValue, statusNames } from '@/lib/planChecks';
import type { Axis } from '@/lib/labModels';
import { FrontierGuide, Priorities, type GoalControls, type Trade } from './Tradeoffs';
import ToolIcon from '@/components/ui/ToolIcon';

type Display = {
  study: Study;
  target: Target;
  cells: MapPoint[];
  current: MapPoint;
  select: (i: number) => void;
};
export function measure(a: Axis, v: number) {
  return v + (a.unit ? ' ' + a.unit : '');
}
function compact(n: number) {
  if (!n) return '0';
  return String(Number(n.toPrecision(3)));
}
function tint(c: MapPoint, scale: number, minimum: number) {
  if (c.verdict === 'invalid') return '#aab6c7';
  if (c.verdict === 'limit') return '#ffe193';
  const amount = Math.sqrt(Math.min(1, Math.abs((c.margin ?? minimum) - minimum) / scale));
  const start = c.verdict === 'pass' ? [167, 236, 232] : [255, 207, 181];
  const end = c.verdict === 'pass' ? [57, 199, 172] : [248, 130, 120];
  return 'rgb(' + start.map((v, i) => Math.round(v + amount * (end[i] - v))).join(',') + ')';
}
const glyph = { pass: '✓', fail: '×', limit: '=', invalid: '?' };

export function OperatingMap({
  study,
  target,
  cells,
  current,
  select,
  configure,
  preferences,
  update,
  trade,
}: Display & GoalControls & { configure: () => void; trade: Trade }) {
  const compare = preferences.view === 'trade';
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const { xs, ys, x, y } = study;
  const width = xs.length;
  const height = ys.length;
  const i = current.index % width,
    j = Math.floor(current.index / width);
  const matches = cells.filter((c) => c.verdict === 'pass');
  const closest = nearest(study, matches);
  const best = nearest(study, matches, undefined, true);
  const original = cells.find((p) => p.x === x.value && p.y === y.value);
  const scale = Math.max(...cells.map((p) => Math.abs((p.margin ?? target.minimum) - target.minimum))) || 1;
  function key(event: KeyboardEvent, idx: number) {
    const col = idx % width;
    const next = (
      {
        ArrowDown: idx - width,
        ArrowUp: idx + width,
        ArrowLeft: col ? idx - 1 : idx,
        ArrowRight: col < width - 1 ? idx + 1 : idx,
        Home: idx - col,
        End: idx - col + width - 1,
      } as Record<string, number>
    )[event.key];
    if (next === undefined) return;
    event.preventDefault();
    if (cells[next]) {
      select(next);
      refs.current[next]?.focus({ preventScroll: true });
    }
  }
  return (
    <section className="lab-map" aria-label={compare ? 'Trade-offs' : 'Operating map'}>
      <div className="lab-line">
        <div>
          <p className="lab-tag">{compare ? 'Pareto frontier' : 'Operating map'}</p>
          {compare ? (
            <h2>
              {trade.frontier.length} <span>on frontier · {trade.fits.length} fit</span>
            </h2>
          ) : (
            <h2>
              {matches.length} <span>of {cells.length} combinations fit</span>
            </h2>
          )}
        </div>
        <button className="map-config no-print" onClick={configure}>
          <svg
            viewBox="0 0 20 20"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
          >
            <path d="M1 5h3m4 0h11M1 15h11m4 0h3" />
            <circle cx="6" cy="5" r="2" />
            <circle cx="14" cy="15" r="2" />
          </svg>
          Edit ranges
        </button>
      </div>
      {compare && <Priorities {...{ study, preferences, update }} />}
      {compare ? (
        <div className="map-legend trade-legend">
          <span>
            <i>◆</i> Frontier
          </span>
          <span>
            <i>●</i> Other fit
          </span>
          <span>
            <i>×</i> Outside
          </span>
          <span>
            <i>◎</i> Selected
          </span>
        </div>
      ) : (
        <div className="map-legend">
          {(['pass', 'fail', 'limit', 'invalid'] as const).map((s) => {
            const n = cells.filter((c) => c.verdict === s).length;
            return n || s === 'pass' || s === 'fail' ? (
              <span key={s}>
                <i data-state={s}>{glyph[s]}</i>
                {s === 'pass' ? 'Fit' : s === 'fail' ? 'Outside' : statusNames[s]} · {n}
              </span>
            ) : null;
          })}
          {original && (
            <span className="map-base">
              <b>◆</b> Original
            </span>
          )}
        </div>
      )}
      <div className="map-compact" role="status">
        <strong>
          {measure(x, current.x)} · {measure(y, current.y)}
        </strong>
        <span data-state={current.verdict}>
          {statusNames[current.verdict]}{' '}
          {current.margin !== undefined && ' · ' + signedValue(current.margin) + ' ' + target.metric.unit}
        </span>
      </div>
      <div className="map-axis">
        {y.label} {y.unit && '(' + y.unit + ')'} ↑
      </div>
      <div
        className={'lab-tiles' + (width > 11 ? ' dense' : '') + (compare ? ' trade-plot' : '')}
        role="group"
        aria-label="Sample combinations"
        aria-describedby="map-help"
      >
        {compare && trade.frontier.length > 1 && (
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
            <polyline
              points={trade.frontier
                .map((p) => `${(p.index % width) + 0.5},${height - Math.floor(p.index / width) - 0.5}`)
                .join(' ')}
              fill="none"
              stroke="#70efd7"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
        {[...ys].reverse().map((value, k) => {
          const row = height - k - 1;
          return (
            <div className="map-row" key={row}>
              <span className="map-tick" data-active={j === row} title={String(value)}>
                {compact(value)}
              </span>
              {xs.map((v, col) => {
                const c = cells[row * width + col];
                const onFrontier = compare && trade.frontier.includes(c);
                const label =
                  x.label +
                  ' ' +
                  measure(x, v) +
                  ', ' +
                  y.label +
                  ' ' +
                  measure(y, value) +
                  ', ' +
                  statusNames[c.verdict] +
                  (onFrontier ? ', on frontier' : compare && !trade.eligible(c) ? ', outside hold' : '') +
                  (c.margin === undefined
                    ? ''
                    : ', ' + target.metric.label + ' ' + signedValue(c.margin) + ' ' + target.metric.unit);
                const valueText = c.margin === undefined ? '—' : compact(c.margin);
                const dx = col - i,
                  dy = row - j;
                const r = current.buffer;
                const inside = r > 0 && Math.max(Math.abs(dx), Math.abs(dy)) === r;
                const sides = inside
                  ? [
                      dx === -r ? 'left' : '',
                      dx === r ? 'right' : '',
                      dy === -r ? 'bottom' : '',
                      dy === r ? 'top' : '',
                    ].join(' ')
                  : '';
                return (
                  <button
                    data-buffer={compare ? '' : sides}
                    data-frontier={onFrontier}
                    data-excluded={compare && !trade.eligible(c)}
                    key={col}
                    type="button"
                    ref={(el) => {
                      refs.current[c.index] = el;
                    }}
                    aria-label={label}
                    title={label}
                    aria-pressed={current === c}
                    tabIndex={current === c ? 0 : -1}
                    data-state={c.verdict}
                    style={compare ? undefined : { backgroundColor: tint(c, scale, target.minimum) }}
                    onClick={() => select(c.index)}
                    onKeyDown={(e) => key(e, c.index)}
                  >
                    {compare ? (
                      <span className="trade-dot" aria-hidden="true">
                        {onFrontier ? '◆' : c.verdict === 'pass' ? '●' : glyph[c.verdict]}
                      </span>
                    ) : (
                      <>
                        {original === c && <b aria-hidden="true">◆</b>}
                        {c.verdict === 'fail' && c.margin !== undefined && c.margin >= 0 && (
                          <i aria-hidden="true">×</i>
                        )}
                        <span className="map-symbol" aria-hidden="true">
                          {glyph[c.verdict]}
                        </span>
                        <span className="map-num" aria-hidden="true">
                          {valueText.length > 7 ? glyph[c.verdict] : valueText}
                        </span>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
        <div className="map-row map-bottom" aria-hidden="true">
          <span className="map-tick" />
          {xs.map((v, n) => (
            <span key={n} className="map-tick-x" data-active={i === n} title={String(v)}>
              {compact(v)}
            </span>
          ))}
        </div>
      </div>
      <div className="map-axis map-horizontal">
        {x.label} {x.unit && '(' + x.unit + ')'} →
      </div>
      {compare ? (
        <FrontierGuide {...{ trade, study, current, preferences, select }} />
      ) : (
        <>
          <p className="map-caption" id="map-help">
            <span className="map-number-note">
              Values show {target.metric.label} margin {target.metric.unit && '(' + target.metric.unit + ')'}
              .{' '}
            </span>
            Colour reflects all checks. <span className="no-print">Select a tile or use arrow keys.</span>
          </p>
          <div className="lab-choices no-print">
            <button onClick={() => original && select(original.index)} disabled={!original}>
              Original
            </button>
            <button onClick={() => closest && select(closest.index)} disabled={!closest}>
              Nearest fit
            </button>
            <button onClick={() => best && select(best.index)} disabled={!best}>
              Widest buffer
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function MarginProfile({ study, target, cells, current, select }: Display) {
  const { xs, x, ys, y } = study;
  const row = ys.indexOf(current.y);
  const points = cells.slice(row * xs.length, (row + 1) * xs.length);
  const vals = points.flatMap((p) => (p.margin === undefined ? [] : [p.margin]));
  if (!vals.length) return null;
  const low = Math.min(0, ...vals),
    high = Math.max(target.minimum, 0, ...vals);
  const col = (n: number) => 12 + (536 * n) / (xs.length - 1);
  const line = (value: number) => 12 + 112 * (1 - (value - low) / (high - low || 1));
  const { metric, minimum } = target;
  return (
    <section className="lab-box lab-profile">
      <div className="lab-line">
        <h2>Across this row</h2>
        <b>
          {y.label} · {measure(y, current.y)}
        </b>
      </div>
      <p>
        {metric.label} margin ({metric.unit}) as {x.label.toLowerCase()} changes. The dashed line marks{' '}
        {formatValue(minimum)} {metric.unit}. Gaps have no valid result.
      </p>
      <div className="profile-chart">
        <svg viewBox="0 0 560 140" aria-hidden="true" preserveAspectRatio="none">
          {[12, 40, 68, 96, 124].map((n) => (
            <path key={n} d={'M12 ' + n + 'H548'} stroke="var(--hub-line)" />
          ))}
          <path d={'M12 ' + line(minimum) + 'H548'} stroke="var(--hub-muted)" strokeDasharray="5 5" />
          {points.map((p, i) => {
            const before = points[i - 1];
            return p.margin === undefined || before?.margin === undefined ? null : (
              <path
                key={i}
                d={'M' + col(i - 1) + ' ' + line(before.margin) + ' L' + col(i) + ' ' + line(p.margin)}
                stroke="var(--hub-blue)"
                strokeWidth="2.5"
                fill="none"
              />
            );
          })}
        </svg>
        {points.map((p, i) => (
          <button
            key={i}
            className="profile-dot"
            type="button"
            data-status={p.verdict}
            style={{ left: col(i) / 5.6 + '%', top: line(p.margin ?? minimum) / 1.4 + '%' }}
            aria-pressed={p === current}
            onClick={() => select(p.index)}
            aria-label={
              measure(x, p.x) +
              ' · ' +
              (p.margin === undefined ? 'Incomplete' : signedValue(p.margin) + ' ' + metric.unit)
            }
          >
            <i />
          </button>
        ))}
      </div>
      <div className="lab-line lab-readings">
        <span>{measure(x, xs[0])}</span>
        <strong>
          {measure(x, current.x)} <ToolIcon name="arrow" size={14} />{' '}
          {current.margin === undefined ? '—' : signedValue(current.margin) + ' ' + metric.unit}
        </strong>
        <span>{measure(x, xs[xs.length - 1])}</span>
      </div>
    </section>
  );
}
