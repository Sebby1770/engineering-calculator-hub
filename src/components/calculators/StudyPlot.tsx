import type { KeyboardEvent, PointerEvent } from 'react';
import {
  studyLabel,
  type StudyPoint,
  type StudyInput,
  type StudyOutput,
  type StudyGoal,
} from '@/lib/formulaStudy';

function fmt(n: number) {
  if (n === 0) return '0';
  return String(Number(n.toPrecision(5)));
}

function position(value: number, low: number, high: number) {
  if (low === high) return 50;
  const scale = Math.max(Math.abs(low), Math.abs(high));
  // Normalise first if endpoints of opposite signs overflow on subtraction.
  if (!Number.isFinite(high - low)) return position(value / scale, low / scale, high / scale);
  return 100 * ((value - low) / (high - low));
}

export default function StudyPlot({
  input,
  output,
  points,
  goal,
  index,
  onSelect,
}: {
  input: StudyInput;
  output: StudyOutput;
  points: StudyPoint[];
  goal?: StudyGoal;
  index: number;
  onSelect: (i: number) => void;
}) {
  const first = points[0].x,
    last = points[points.length - 1].x;
  const selected = points[index];
  const values = points.flatMap((p) => (p.y === undefined ? [] : [p.y]));
  const low = Math.min(...values),
    high = Math.max(...values);
  const x = (value: number) => position(value, first, last);
  const y = (value: number) => 100 - position(value, low, high);
  const showGoal = goal && goal.value >= low && goal.value <= high;
  const outputText = selected.y === undefined ? 'Invalid' : fmt(selected.y) + ' ' + (output.unit ?? '');
  const inputText = selected.x + ' ' + (input.unit ?? '');
  const change = selected.y === undefined ? NaN : selected.y - output.numericValue;
  const deltaUnit = output.unit === '%' ? 'pp' : output.unit;
  const goalText = selected.meets === undefined ? '' : selected.meets ? 'Meets goal' : 'Outside goal';

  function inspect(event: PointerEvent<SVGSVGElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const percent = ((event.clientX - bounds.left) / bounds.width) * 100;
    let nearest = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(x(points[i].x) - percent) < Math.abs(x(points[nearest].x) - percent)) nearest = i;
    }
    onSelect(nearest);
  }
  function keyboard(event: KeyboardEvent<SVGSVGElement>) {
    const moves: Record<string, number> = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      PageUp: index + 5,
      PageDown: index - 5,
      Home: 0,
      End: points.length - 1,
    };
    if (!Object.hasOwn(moves, event.key)) return;
    event.preventDefault();
    onSelect(Math.min(points.length - 1, Math.max(0, moves[event.key])));
  }

  return (
    <div className="fs-scope">
      <div className="fs-readings">
        <div>
          <span>{input.label}</span>
          <b>{inputText}</b>
        </div>
        <div>
          <span>{output.label}</span>
          <b data-misses={selected.meets === false || selected.y === undefined}>{outputText}</b>
        </div>
      </div>
      <div className="fs-graphic">
        <div className="fs-ticks" aria-hidden="true">
          {values.length > 0 &&
            (low === high ? (
              <span>{fmt(low)}</span>
            ) : (
              <>
                <span>{fmt(high)}</span>
                <span>{fmt(high / 2 + low / 2)}</span>
                <span>{fmt(low)}</span>
              </>
            ))}
        </div>
        <div className="fs-track">
          <svg
            role="slider"
            tabIndex={0}
            aria-label="Inspect sample"
            aria-orientation="horizontal"
            aria-valuemin={1}
            aria-valuemax={points.length}
            aria-valuenow={index + 1}
            aria-valuetext={`${index + 1} of ${points.length}. ${input.label} ${inputText}. ${output.label} ${outputText}. ${selected.error ?? goalText}`}
            onKeyDown={keyboard}
            onPointerDown={(e) => {
              e.currentTarget.focus({ preventScroll: true });
              e.currentTarget.setPointerCapture(e.pointerId);
              inspect(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) inspect(e);
            }}
          >
            {Array.from({ length: 5 }, (_, i) => (
              <g key={i} className="fs-grid">
                <line x1={i * 25 + '%'} x2={i * 25 + '%'} y2="100%" />
                <line y1={i * 25 + '%'} y2={i * 25 + '%'} x2="100%" />
              </g>
            ))}
            {showGoal && (
              <line className="fs-limit" x2="100%" y1={y(goal.value) + '%'} y2={y(goal.value) + '%'} />
            )}
            {input.current >= first && input.current <= last && (
              <line
                className="fs-reference"
                y2="100%"
                x1={x(input.current) + '%'}
                x2={x(input.current) + '%'}
              />
            )}
            <line className="fs-cursor" y2="100%" x1={x(selected.x) + '%'} x2={x(selected.x) + '%'} />
            {points.map((p, i) =>
              p.y === undefined ? (
                <text
                  className="fs-fault"
                  key={i}
                  x={x(p.x) + '%'}
                  y="100%"
                  textAnchor="middle"
                  dominantBaseline="middle"
                >
                  ×
                </text>
              ) : (
                <circle
                  key={i}
                  cx={x(p.x) + '%'}
                  cy={y(p.y) + '%'}
                  r={points.length > 41 ? 2 : 3.3}
                  className={p.meets === false ? 'fs-fault' : 'fs-dot'}
                />
              ),
            )}
            <circle
              className="fs-ring"
              cx={x(selected.x) + '%'}
              cy={selected.y === undefined ? '100%' : y(selected.y) + '%'}
              r="7"
            />
          </svg>
          <div className="fs-xaxis" aria-hidden="true">
            <span>{fmt(first)}</span>
            <span className="fs-middle">{fmt(first / 2 + last / 2)}</span>
            <span>{fmt(last)}</span>
          </div>
        </div>
      </div>
      <div className="fs-legend">
        <span>
          Sample {index + 1} / {points.length}
        </span>
        {goal && (
          <span>
            {goal.mode === 'ceiling' ? '≤' : '≥'} {fmt(goal.value)} {output.unit} · {goalText || 'Invalid'}
          </span>
        )}
        <span className="no-print">Drag or use ← →</span>
      </div>
      <div className="fs-compare">
        <span>
          Current · {fmt(input.current)} {input.unit} → {fmt(output.numericValue)} {output.unit}
        </span>
        {Number.isFinite(change) && (
          <span>
            Output change · {change > 0 ? '+' : ''}
            {fmt(change)} {deltaUnit}
          </span>
        )}
      </div>
      <span className="sr-only">
        {studyLabel(output)} against {studyLabel(input)}. All points are available in the sample table.
      </span>
    </div>
  );
}
