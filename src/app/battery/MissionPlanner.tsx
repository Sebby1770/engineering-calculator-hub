'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import SavePlan from '@/components/workspace/SavePlan';
import {
  decodeMission,
  encodeMission,
  evaluateMission,
  missions,
  MISSION_FILE_MAX_BYTES,
  MISSION_MODEL_VERSION,
  type BatteryMission,
  type MissionDocument,
} from '@/lib/batteryMission';
import Discharge, { fmt } from './Discharge';
import Supply from './Supply';
import Schedule, { Pack } from './Schedule';
import { Balance, Comparison, CycleCapacity, PrintInputs } from './Balance';

function download({ plan, comparison }: MissionDocument) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([encodeMission(plan, comparison)], { type: 'application/json' }));
  link.download = 'battery-mission.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

export default function MissionPlanner() {
  const [doc, setDoc] = useState<MissionDocument>({ plan: missions[0], comparison: null });
  const [history, setHistory] = useState<MissionDocument[]>([]);
  const [future, setFuture] = useState<MissionDocument[]>([]);
  const [pending, setPending] = useState<MissionDocument | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const { plan, comparison } = doc;
  const evaluation = useMemo(() => evaluateMission(plan), [plan]);
  const unreachable = evaluation.status === 'invalid' ? evaluation.unreachable : undefined;
  const savable = evaluation.status !== 'invalid' || !!unreachable;
  const result = evaluation.status === 'invalid' ? null : evaluation;

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.has('savedPlan')) return;
    const cycles = query.get('cycles');
    if (cycles && /^[1-6]$/.test(cycles)) {
      setDoc({ plan: { ...missions[0], cycles: Number(cycles) }, comparison: null });
    }
  }, []);

  useEffect(() => {
    if (pending) preview.current?.showModal();
  }, [pending]);

  function change(next: MissionDocument) {
    setError('');
    setHistory((items) => [...items.slice(-49), doc]);
    setDoc(next);
    setFuture([]);
  }
  function update(next: BatteryMission) {
    change({ ...doc, plan: next });
  }
  function restore(back: boolean) {
    const from = back ? history : future;
    if (!from.length) return;
    setError('');
    setDoc(from[from.length - 1]);
    setHistory(back ? history.slice(0, -1) : [...history, doc]);
    setFuture(back ? [...future, doc] : future.slice(0, -1));
  }
  async function read(file: File) {
    setBusy(true);
    setError('');
    try {
      if (file.size > MISSION_FILE_MAX_BYTES) throw new Error('Choose a mission file smaller than 64 kB.');
      setPending(decodeMission(await file.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this mission.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hub-wrap bm-page">
      <div className="bm-line bm-head">
        <div>
          <span className="bm-kicker">Power systems</span>
          <h1>Battery mission planner</h1>
        </div>
        <div className="bm-actions no-print">
          <button className="bm-link" disabled={!result} onClick={() => window.print()}>
            Print
          </button>
          <button className="hub-secondary" disabled={busy} onClick={() => picker.current?.click()}>
            Import JSON
          </button>
          <input
            type="file"
            hidden
            ref={picker}
            accept=".json,application/json"
            aria-label="Select a battery mission file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void read(file);
            }}
          />
          <SavePlan
            kind="battery"
            title={plan.name}
            encode={() => encodeMission(plan, comparison)}
            onOpen={(text) => change(decodeMission(text))}
            disabled={!savable}
          />
          <button className="hub-primary" disabled={!savable} onClick={() => download(doc)}>
            Export JSON ↓
          </button>
        </div>
      </div>
      {error && (
        <div className="bm-notice" role="alert">
          {error} Your mission is unchanged.
        </div>
      )}
      <div className="bm-line bm-tools no-print">
        <div className="bm-actions">
          <span>Examples</span>
          {missions.map((item) => (
            <button
              key={item.name}
              onClick={() => update(item)}
              aria-pressed={JSON.stringify(item) === JSON.stringify(plan)}
            >
              {item.name}
            </button>
          ))}
        </div>
        <div className="bm-actions">
          <button className="bm-link" disabled={!history.length} onClick={() => restore(true)}>
            Undo
          </button>
          <button className="bm-link" disabled={!future.length} onClick={() => restore(false)}>
            Redo
          </button>
        </div>
      </div>
      <div className="bm-panels">
        {evaluation.status === 'invalid' ? (
          <div className="bm-scope bm-invalid" role="alert">
            <h2>{unreachable ? 'Load cannot be supplied' : 'Incomplete mission'}</h2>
            <p>{evaluation.error}</p>
            {unreachable ? (
              <p>
                The theoretical transfer ceiling is {fmt(unreachable.ceilingW)} W at half pack voltage. The
                stage asks for {fmt(plan.stages[unreachable.stage].loadW)} W. Energy and current are
                unavailable for this mission. You can still save the inputs.
              </p>
            ) : (
              <p>Correct the inputs to see results, save or export.</p>
            )}
            <button className="hub-secondary" onClick={() => restore(true)}>
              Undo last edit
            </button>
          </div>
        ) : (
          <Discharge plan={plan} result={evaluation} />
        )}
        <Pack plan={plan} result={result} update={update} />
      </div>
      {result && <PrintInputs plan={plan} result={result} />}
      <Supply plan={plan} result={result} valid={savable} update={update} />
      <Schedule plan={plan} result={result} update={update} />
      <div className="bm-panels bm-bottom">
        {result && <Balance plan={plan} result={result} />}
        <div className="bm-options">
          {result && (
            <CycleCapacity
              plan={plan}
              result={result}
              apply={() => update({ ...plan, cycles: result.maxCycles })}
            />
          )}
          <Comparison
            plan={plan}
            result={result}
            comparison={comparison}
            savable={savable}
            pin={(value) => change({ ...doc, comparison: value })}
            swap={() => {
              if (comparison) change({ plan: comparison, comparison: plan });
            }}
          />
        </div>
      </div>
      <aside>
        <strong>Screening model v{MISSION_MODEL_VERSION}</strong>
        <p>
          Each stage draws constant power at nominal pack voltage and fixed converter efficiency. Endurance
          considers energy alone. A negative balance shows unmet demand. Passing requires positive energy,
          current and voltage margins and operation below the path transfer limit.
        </p>
        <p>
          Examples are illustrative. Check real discharge curves, temperature, ageing, voltage sag, protection
          limits and starting surges against manufacturer data before choosing hardware.
        </p>
        <p className="no-print">Edits stay in this tab until you save a snapshot or export a file.</p>
      </aside>
      <dialog
        ref={preview}
        className="bm-preview"
        aria-labelledby="bm-import"
        onClose={() => setPending(null)}
      >
        {pending && (
          <>
            <h2 id="bm-import">Import mission</h2>
            <p>
              {pending.plan.name} · {pending.plan.voltageV} V · {pending.plan.capacityAh} Ah
            </p>
            <p>
              {pending.plan.stages.length} stages × {pending.plan.cycles} cycles
            </p>
            {pending.plan.supply && (
              <p>DC path included · {pending.plan.supply.minInputV} V minimum converter input</p>
            )}
            <p>
              This replaces the current inputs and{' '}
              {pending.comparison
                ? 'loads the pinned mission “' + pending.comparison.name + '”.'
                : 'clears the comparison.'}{' '}
              You can undo the import.
            </p>
            <div className="bm-actions">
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
