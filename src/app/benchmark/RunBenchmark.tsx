'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createDesignEvaluator, defaultDesignInputs, DESIGN_ENGINE_VERSION } from '@/lib/designEngine';

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

export default function RunBenchmark() {
  const [samples, setSamples] = useState<number[]>([]);
  const [state, setState] = useState({ count: 0, torque: 0, stress: 0, twist: 0 });
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(
    () => () => {
      active.current = false;
    },
    [],
  );
  async function start() {
    setSamples([]);
    setRunning(true);
    setError('');
    active.current = true;
    const times = [];
    const stages = Array.from({ length: 10 }, () => createDesignEvaluator());
    const params = { ...defaultDesignInputs('drive'), teeth2: 21 };
    try {
      await frame();
      for (let i = 0; i < 100; i++) {
        if (!active.current) return;
        if (document.hidden) throw Error('Keep this tab visible and run again.');
        const begin = performance.now();
        let torque = 10 + i / 10;
        let stress = 0;
        let twist = 0;
        for (const evaluate of stages) {
          const result = evaluate('drive', { ...params, torqueInNm: torque });
          if (result.status === 'invalid') throw Error('Invalid stage in performance test.');
          torque = result.metrics.find((m) => m.id === 'outputTorque')!.value;
          stress = result.metrics.find((m) => m.id === 'shearStress')!.value;
          twist = result.metrics.find((m) => m.id === 'twistDeg')!.value;
        }
        flushSync(() => setState({ count: i + 1, torque, stress, twist }));
        await frame();
        await frame();
        times.push(performance.now() - begin);
      }
      setSamples(times.sort((a, b) => a - b));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to finish test.');
    } finally {
      setRunning(false);
    }
  }
  return (
    <section className="wb-card my-6">
      <div className="wb-row">
        <button className="wb-btn primary" disabled={running} onClick={start}>
          {running ? 'Running…' : 'Run 100 edits'}
        </button>
        <span>
          Engine {DESIGN_ENGINE_VERSION} · {state.count} / 100
        </span>
      </div>
      <p>
        Output {state.torque.toFixed(5)} N·m · Stress {state.stress.toFixed(5)} MPa · Twist{' '}
        {state.twist.toFixed(5)}°
      </p>
      <div role="status">
        {error ||
          (samples.length > 0 && (
            <>
              <h2 className="mt-5">
                p95 {samples[94].toFixed(1)} ms · {samples[94] < 150 ? 'Within target' : 'Above target'}
              </h2>
              <p>
                Median {((samples[49] + samples[50]) / 2).toFixed(1)} ms · Slowest {samples[99].toFixed(1)} ms
              </p>
              <details>
                <summary>All 100 samples in milliseconds</summary>
                {samples.map((n) => n.toFixed(2)).join(', ')}
              </details>
            </>
          ))}
      </div>
    </section>
  );
}
