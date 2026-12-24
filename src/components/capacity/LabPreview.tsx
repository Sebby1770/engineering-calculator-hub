'use client';

import { useRef } from 'react';
import type { CapacityStatus } from '@/lib/rowCapacity';

export type DemoMap = {
  xs: number[];
  ys: number[];
  origin: number;
  cells: { status: CapacityStatus; voltage: number }[];
};

export default function LabPreview({
  map,
  point,
  select,
}: {
  map: DemoMap;
  point: number;
  select: (point: number) => void;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const w = map.xs.length;
  const h = map.ys.length;
  return (
    <div className="demo-study">
      <div className="demo-study-plot" role="group" aria-label="Rover operating map">
        <div className="demo-study-axis">Climb load · W</div>
        {[...map.ys].reverse().map((load, k) => (
          <div className="demo-study-row" key={load}>
            <span>{k % 2 === 0 || (w * (h - 1 - k) <= point && point < w * (h - k)) ? load : ''}</span>
            {map.xs.map((resistance, c) => {
              const idx = (h - 1 - k) * w + c;
              const { status, voltage } = map.cells[idx];
              const label =
                resistance + ' mΩ wire, ' + load + ' W climb, ' + (status === 'pass' ? 'fits' : 'over limit');
              const fill = status === 'pass' ? '#57e8c4' : '#ff9683';
              return (
                <button
                  type="button"
                  key={c}
                  title={label}
                  aria-label={label}
                  aria-pressed={point === idx}
                  ref={(el) => {
                    buttons.current[idx] = el;
                  }}
                  tabIndex={point === idx ? 0 : -1}
                  style={{
                    backgroundColor:
                      fill +
                      Math.round(
                        132 + Math.min(1, Math.abs(voltage) / (status === 'pass' ? 1.5 : 4)) * 122,
                      ).toString(16),
                  }}
                  onClick={() => select(idx)}
                  onKeyDown={(e) => {
                    const next = (
                      {
                        ArrowLeft: c > 0 ? idx - 1 : idx,
                        ArrowRight: c + 1 < w ? idx + 1 : idx,
                        ArrowDown: idx - w,
                        ArrowUp: idx + w,
                        Home: idx - c,
                        End: idx - c + w - 1,
                      } as Record<string, number>
                    )[e.key];
                    if (next === undefined) return;
                    e.preventDefault();
                    if (map.cells[next]) {
                      select(next);
                      buttons.current[next]?.focus({ preventScroll: true });
                    }
                  }}
                />
              );
            })}
          </div>
        ))}
        <div className="demo-study-row">
          <span />
          {map.xs.map((v, c) => (
            <span key={c}>{c % 2 === 0 || point % w === c ? v : ''}</span>
          ))}
        </div>
        <div className="demo-study-x">Wire loop · mΩ</div>
      </div>
      <div className="demo-study-note">
        <div>
          <strong>{map.cells.filter((c) => c.status === 'pass').length}</strong> / {map.cells.length}
        </div>
        <div>combinations fit</div>
        <div className="demo-swatches">
          <span>Fit</span>
          <span>Outside limits</span>
        </div>
      </div>
    </div>
  );
}
