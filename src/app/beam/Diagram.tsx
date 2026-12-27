import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { BeamPlan } from '@/lib/beamPlan';
import { format, type Design } from './display';

type Props = Design & {
  preview: (next: BeamPlan | null) => void;
  commit: (next: BeamPlan) => void;
  inspect: (atM: number) => void;
};

type Drag = { index: number; startX: number; startM: number; width: number; pointer: number };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Pack the labels into separate rows where loads are close or coincide.
function pack(intervals: [number, number][]) {
  const rows: number[][] = [];
  const lanes = intervals.map(([a, b], i) => {
    const lane = rows.find((row) => row.every((j) => a > intervals[j][1] + 6 || b < intervals[j][0] - 6));
    if (!lane) return rows.push([i]) - 1;
    lane.push(i);
    return rows.indexOf(lane);
  });
  return { lanes, count: rows.length };
}

function Support({ x, y, roller }: { x: number; y: number; roller?: boolean }) {
  return (
    <g transform={`translate(${x} ${y})`} stroke="#d8edff" strokeWidth="1.5">
      <path d="M0 0L-12 17H12Z" fill="#305275" />
      <circle cy={2} r={3} fill="#132b43" />
      {roller && [-8, 0, 8].map((dx) => <circle key={dx} cx={dx} cy={20} r={2.6} fill="none" />)}
      <g transform={roller ? 'translate(0 5)' : undefined}>
        <path d="M-16 18H16" />
        <path d="M-9 18l-6 6m12 -6l-6 6m12 -6l-6 6m12 -6l-6 6m12 -6l-6 6" opacity=".6" />
      </g>
    </g>
  );
}

export default function Diagram({ plan, result, preview, commit, inspect }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(150, entry.contentRect.width)));
    observer.observe(svg.current!);
    return () => observer.disconnect();
  }, []);

  const { spanM, points, distributed, support } = plan;
  const x = (atM: number) => (atM / spanM) * width;
  const pointSize = points.length > 3 || (width < 400 && points.length > 1) ? 52 : 126;
  const pointCenter = (atM: number) => clamp(x(atM), pointSize / 2 - 18, width - pointSize / 2 + 18);
  const handles = pack(
    points.map(({ atM }) => [pointCenter(atM) - pointSize / 2, pointCenter(atM) + pointSize / 2]),
  );
  const center = (a: number, b: number) => clamp((a + b) / 2, 48, width - 48);
  const bands = pack(
    distributed.map(({ startM, endM }) => {
      const a = x(startM),
        b = x(endM),
        c = center(a, b);
      return [Math.min(a, c - 59), Math.max(b, c + 59)];
    }),
  );
  const y = 12 + Math.max(54, handles.count * 40 + bands.count * 48 + 22);
  const height = y + 76;
  const simple = support === 'simple';
  const above = (i: number) => 23 + 40 * handles.lanes[i];

  function move(index: number, atM: number, finish: boolean) {
    const next = { ...plan, points: points.map((p, i) => (i === index ? { ...p, atM } : p)) };
    inspect(atM);
    if (finish) commit(next);
    else preview(next);
  }
  function cancel() {
    if (drag.current) {
      inspect(drag.current.startM);
      drag.current = null;
      preview(null);
    }
  }
  function pointer(e: PointerEvent<SVGGElement>, finish: boolean) {
    const start = drag.current;
    if (!start || e.pointerId !== start.pointer) return;
    const delta = (e.clientX - start.startX) / start.width;
    const atM = !delta
      ? start.startM
      : clamp(Number((start.startM + delta * spanM).toPrecision(4)), 0, spanM);
    if (finish) drag.current = null;
    if (finish && start.startM === atM) preview(null);
    else move(start.index, atM, finish);
  }
  function key(e: KeyboardEvent, index: number) {
    if (e.key === 'Escape') return cancel();
    if (drag.current) return;
    const step = spanM * (e.shiftKey ? 0.1 : 0.01);
    const position = points[index].atM;
    const keys: Record<string, number> = {
      ArrowLeft: position - step,
      ArrowDown: position - step,
      ArrowRight: position + step,
      ArrowUp: position + step,
      PageDown: position - spanM / 10,
      PageUp: position + spanM / 10,
      Home: 0,
      End: spanM,
    };
    if (!Object.hasOwn(keys, e.key)) return;
    e.preventDefault();
    const atM = keys[e.key] >= spanM ? spanM : clamp(Number(keys[e.key].toPrecision(12)), 0, spanM);
    if (atM !== position) move(index, atM, true);
  }

  const peak = Math.abs(result.peakDeflection.value);
  const curve = result.stations
    .map((s) => `${x(s.atM)},${y + 5 + (peak ? (29 * s.deflectionMm) / peak : 0)}`)
    .join(' ');
  return (
    <>
      <div className="bm-sketch bm-span">
        <svg
          role="group"
          aria-label={simple ? 'Pinned left and roller right supports' : 'Fixed left with free right end'}
          ref={svg}
          width="100%"
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="bm-metal" x2="0" y2="100%">
              <stop stopColor="#e1f2ff" />
              <stop offset=".19" stopColor="#e1f2ff" />
              <stop offset=".2" stopColor="#9fc3e7" />
              <stop offset=".88" stopColor="#789ec5" />
              <stop offset=".9" stopColor="#c2dff8" />
            </linearGradient>
          </defs>
          <g aria-hidden="true">
            {distributed.map(({ startM, endM, knPerM }, i) => {
              const a = x(startM),
                b = x(endM),
                top = y - 32 - 48 * bands.lanes[i];
              const n = Math.max(1, Math.round((b - a) / 24));
              return (
                <g key={i} fill="#91e8d2" stroke="#91e8d2">
                  <rect x={a} y={top} width={b - a} height="27" fillOpacity=".1" stroke="none" />
                  <path d={`M${a} ${top}H${b}`} strokeWidth="2" />
                  {Array.from({ length: n + 1 }, (_, j) => (
                    <path
                      key={j}
                      d={`M${a + ((b - a) * j) / n} ${top}v25m-3 -6l3 6 3 -6`}
                      fill="none"
                      strokeWidth="1.5"
                    />
                  ))}
                  <text x={center(a, b)} y={top - 6} textAnchor="middle" stroke="none">
                    W{i + 1} · {format(knPerM, 3)} kN/m
                  </text>
                </g>
              );
            })}
            {simple ? (
              <>
                <Support x={0} y={y + 10} />
                <Support x={width} y={y + 10} roller />
              </>
            ) : (
              <g transform={`translate(0 ${y})`} stroke="#d8edff">
                <path d="M0 -24V35" strokeWidth="3" />
                {Array.from({ length: 8 }, (_, i) => (
                  <path key={i} d={`M-2 ${-22 + 7 * i}l-10 10`} />
                ))}
              </g>
            )}
            <rect
              y={y}
              width={width}
              height={10}
              rx="1"
              fill="url(#bm-metal)"
              stroke="#c8e0ff"
              strokeWidth=".8"
            />
            {peak > 0 && (
              <polyline points={curve} fill="none" stroke="#92edd1" strokeDasharray="5 4" strokeWidth="1.6" />
            )}
            <g transform={`translate(0 ${y + 58})`} fill="#ccdef4">
              <path d={`M0 -6v12M0 0H${width}m0 -6v12M-4 4l8 -8M${width - 4} 4l8 -8`} stroke="#8babca" />
              <rect x={width / 2 - 51} y="-11" width="102" height="22" fill="#132b43" rx="5" />
              <text x={width / 2} y="4" textAnchor="middle">
                {format(spanM, 6)} m
              </text>
            </g>
          </g>
          {points.map(({ atM }, i) => (
            <path
              aria-hidden="true"
              key={i}
              d={`M${pointCenter(atM)} ${above(i)}H${x(atM)}V${y - 4}m-5 -10l5 10 5 -10`}
              fill="none"
              stroke="#ffbe65"
              strokeWidth="2.4"
              strokeLinejoin="round"
            />
          ))}
          {points.map(({ atM, loadKn }, i) => {
            const label = `P${i + 1} · ${format(loadKn, 3)} kN`;
            return (
              <g
                key={i}
                className="bm-handle"
                role="slider"
                aria-label={`Move point load ${i + 1}`}
                tabIndex={0}
                aria-valuemin={0}
                aria-valuemax={spanM}
                aria-valuenow={atM}
                aria-valuetext={`${loadKn} kN at ${format(atM, 8)} m`}
                transform={`translate(${pointCenter(atM)} ${above(i)})`}
                onKeyDown={(e) => key(e, i)}
                onFocus={() => inspect(atM)}
                onPointerDown={(e) => {
                  if (drag.current || e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  e.currentTarget.focus({ preventScroll: true });
                  inspect(atM);
                  drag.current = {
                    index: i,
                    startX: e.clientX,
                    startM: atM,
                    width: svg.current!.getBoundingClientRect().width,
                    pointer: e.pointerId,
                  };
                }}
                onPointerMove={(e) => pointer(e, false)}
                onPointerUp={(e) => pointer(e, true)}
                onLostPointerCapture={cancel}
                onPointerCancel={cancel}
              >
                <title>{`${label} at ${format(atM)} m. Drag or use arrow keys to move.`}</title>
                <rect x={-pointSize / 2} y={-17} width={pointSize} height={34} fill="#ffbe65" rx="7" />
                <path
                  d={`M${-pointSize / 2 + 8} -5v10m4 -10v10`}
                  stroke="#745228"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <text x={5} y={4} fill="#261e12" textAnchor="middle" fontWeight="600">
                  {pointSize > 60 ? label : `P${i + 1}`}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <div className="bm-reactions">
        <span>
          A ↑ <b>{format(result.leftKn)} kN</b>
        </span>
        <span>
          {simple ? 'B ↑ ' : 'A ↺ '}
          <b>{simple ? format(result.rightKn) + ' kN' : format(result.fixedKnm) + ' kN·m'}</b>
        </span>
      </div>
    </>
  );
}
