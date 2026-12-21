'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import SavePlan from '@/components/workspace/SavePlan';
import {
  decodeSensor,
  encodeSensor,
  evaluateSensor,
  exampleSensor,
  sensorExamples,
  SENSOR_VERSION,
  SENSOR_FILE_MAX_BYTES,
  type SensorDocument,
  type SensorPlan,
} from '@/lib/sensorPlan';
import Scope from './Scope';
import { Inputs, Margins, Comparison, Trace, PrintInputs } from './Review';

function download(doc: SensorDocument) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([encodeSensor(doc.plan, doc.comparison)], { type: 'application/json' }),
  );
  link.download = 'sensor-chain.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export default function Sensor() {
  const [doc, setDoc] = useState<SensorDocument>(() => ({ plan: exampleSensor(), comparison: null }));
  const [past, setPast] = useState<SensorDocument[]>([]);
  const [future, setFuture] = useState<SensorDocument[]>([]);
  const [pending, setPending] = useState<SensorDocument | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const { plan, comparison } = doc;
  const evaluation = useMemo(() => evaluateSensor(plan), [plan]);
  const result = evaluation.status === 'invalid' ? null : evaluation;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const maxV = q.get('maxV');
    if (q.has('savedPlan') || !maxV || !['3.3', '4.5', '5', '6'].includes(maxV)) return;
    setDoc({ plan: { ...exampleSensor(), maxV: Number(maxV) }, comparison: null });
  }, []);
  useEffect(() => {
    if (pending) preview.current?.showModal();
  }, [pending]);

  function change(next: SensorDocument) {
    setPast((items) => [...items.slice(-49), doc]);
    setFuture([]);
    setDoc(next);
    setError('');
  }
  function update(next: SensorPlan) {
    change({ ...doc, plan: next });
  }
  function restore(back: boolean) {
    const source = back ? past : future;
    if (!source.length) return;
    setPast(back ? past.slice(0, -1) : [...past, doc]);
    setFuture(back ? [...future, doc] : future.slice(0, -1));
    setDoc(source[source.length - 1]);
    setError('');
  }
  async function inspect(file: File) {
    setBusy(true);
    setError('');
    try {
      if (file.size > SENSOR_FILE_MAX_BYTES) throw new Error('Choose a sensor JSON file up to 32 KB.');
      setPending(decodeSensor(await file.text()));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the sensor file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hub-wrap ss-page">
      <header className="ss-line ss-head">
        <div>
          <div className="ss-kicker">Signal conditioning</div>
          <h1>Sensor signal-chain planner</h1>
        </div>
        <div className="ss-tools">
          <button className="ss-link" disabled={!result} onClick={() => window.print()}>
            Print
          </button>
          <input
            type="file"
            hidden
            ref={picker}
            aria-label="Select sensor file"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void inspect(file);
            }}
          />
          <button className="hub-secondary" disabled={busy} onClick={() => picker.current?.click()}>
            Import JSON
          </button>
          <SavePlan
            kind="sensor"
            title={plan.name}
            encode={() => encodeSensor(plan, comparison)}
            onOpen={(text) => change(decodeSensor(text))}
            disabled={!result}
          />
          <button className="hub-primary" disabled={!result} onClick={() => download(doc)}>
            Export JSON ↓
          </button>
        </div>
      </header>
      {error && (
        <p role="alert" className="ss-alert">
          {error} The current design is unchanged.
        </p>
      )}
      <div className="ss-line ss-examples">
        <div className="ss-tools">
          <span>Examples</span>
          {sensorExamples.map((item) => (
            <button
              key={item.name}
              aria-pressed={JSON.stringify(plan) === JSON.stringify(item)}
              onClick={() => update(item)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className="ss-tools">
          <button className="ss-link" disabled={!past.length} onClick={() => restore(true)}>
            Undo
          </button>
          <button className="ss-link" disabled={!future.length} onClick={() => restore(false)}>
            Redo
          </button>
        </div>
      </div>
      <div className="ss-panels">
        {evaluation.status === 'invalid' ? (
          <section role="alert" className="ss-scope">
            <h2>Incomplete circuit</h2>
            <p>{evaluation.error}</p>
            <p>Correct the inputs to resume the calculation.</p>
            <button className="hub-secondary" onClick={() => restore(true)} disabled={!past.length}>
              Undo last edit
            </button>
          </section>
        ) : (
          <Scope plan={plan} result={evaluation} />
        )}
        <Inputs plan={plan} update={update} />
      </div>
      <PrintInputs plan={plan} comparison={comparison} />
      <div className="ss-panels ss-lower">
        {result && <Margins plan={plan} result={result} update={update} />}
        <div className="ss-more">
          <Comparison
            plan={plan}
            result={result}
            comparison={comparison}
            pin={(value) => change({ ...doc, comparison: value })}
            swap={() => {
              if (comparison) change({ plan: comparison, comparison: plan });
            }}
          />
          {result && <Trace plan={plan} result={result} />}
        </div>
      </div>
      <aside>
        <strong>Screening model v{SENSOR_VERSION}</strong>
        <p>
          The analogue-to-digital converter (ADC) has an ideal unipolar range and constant input resistance.
          One least significant bit (LSB) is one ideal code step. Accuracy also depends on noise, offset,
          linearity and reference error.
        </p>
        <p>
          Only R1, R2 and C vary. Verify switched-capacitor kickback, acquisition requirements, leakage,
          aliasing and absolute ratings using the actual device data. The bandwidth check sets a minimum
          cutoff only.
        </p>
      </aside>
      <dialog
        className="ss-box ss-preview"
        aria-labelledby="ss-import"
        ref={preview}
        onClose={() => setPending(null)}
      >
        {pending && (
          <>
            <h2 id="ss-import">Import sensor design</h2>
            <p>
              {pending.plan.name} · {pending.plan.minV}–{pending.plan.maxV} V · {pending.plan.bits} bits
            </p>
            <p>
              Replace the current inputs and{' '}
              {pending.comparison
                ? 'load baseline “' + pending.comparison.name + '”.'
                : 'clear the baseline.'}{' '}
              You can undo the import.
            </p>
            <div className="ss-tools">
              <button className="hub-secondary" onClick={() => preview.current?.close()}>
                Cancel
              </button>
              <button
                className="hub-primary"
                onClick={() => {
                  change(pending);
                  preview.current?.close();
                }}
              >
                Apply import
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
