'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import SavePlan from '@/components/workspace/SavePlan';
import RackBank from '@/components/capacity/RackBank';
import {
  decodeRow,
  encodeRow,
  evaluateRow,
  exampleRow,
  ROW_FILE_MAX_BYTES,
  ROW_MODEL_VERSION,
  type RowPlan,
} from '@/lib/rowCapacity';
import {
  bestFit,
  exportRackCsv,
  importRackCsv,
  rowFromLayout,
  selectedCount,
  withCount,
} from '@/lib/rowPlanning';
import { Badge, Budget, fmt, fitChanges, Numeric, Summary, verdictReason } from './metrics';
import Schedule from './Schedule';
import RowSizing from './RowSizing';
import Forecast from './Forecast';

const inputs = [
  ['minCapturePct', 'Minimum capture', '%'],
  ['maxCapturePct', 'Maximum capture', '%'],
  ['riseK', 'Water temperature rise', 'K'],
  ['cpKjKgK', 'Specific heat', 'kJ/(kg·K)'],
] as const;

type PlanDocument = { plan: RowPlan; comparisons: RowPlan[] };
type Candidate = PlanDocument & { type: 'CSV' | 'JSON'; source: string };
const initial = (): PlanDocument => ({ plan: exampleRow(), comparisons: [] });

function download(text: string, format: 'csv' | 'json') {
  const url = URL.createObjectURL(
    new Blob([text], { type: format === 'csv' ? 'text/csv' : 'application/json' }),
  );
  const link = document.createElement('a');
  link.download = 'rack-' + (format === 'csv' ? 'schedule.csv' : 'plan.json');
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function Scenarios({ doc, change }: { doc: PlanDocument; change: (doc: PlanDocument) => void }) {
  const { plan, comparisons } = doc;
  const invalid = evaluateRow(plan).status === 'invalid';
  return (
    <section className="cap-box cap-comparisons">
      <div className="cap-line">
        <div>
          <h2>Compare layouts</h2>
          <p>Pin up to three alternatives. Export the plan to keep all layouts together.</p>
        </div>
        <button
          className="cap-btn"
          disabled={invalid || comparisons.length >= 3}
          onClick={() => change({ ...doc, comparisons: [...comparisons, plan] })}
        >
          + Pin current layout
        </button>
      </div>
      {comparisons.length > 0 && (
        <div className="cap-scenarios">
          {[plan, ...comparisons].map((item, i) => (
            <div key={i}>
              <h3>{i ? 'Layout ' + i : 'Current'}</h3>
              <Summary plan={item} result={evaluateRow(item)} />
              {i > 0 && (
                <div className="cap-actions">
                  <button className="cap-link" onClick={() => change({ ...doc, plan: item })}>
                    Load layout {i}
                  </button>
                  <button
                    className="cap-link"
                    aria-label={`Unpin layout ${i}`}
                    onClick={() => change({ ...doc, comparisons: comparisons.filter((_, j) => j !== i - 1) })}
                  >
                    Unpin
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function Planner() {
  const router = useRouter();
  const [doc, setDoc] = useState<PlanDocument>(initial);
  const [past, setPast] = useState<PlanDocument[]>([]);
  const [future, setFuture] = useState<PlanDocument[]>([]);
  const [pending, setPending] = useState<Candidate>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const { plan, comparisons } = doc;
  const result = useMemo(() => evaluateRow(plan), [plan]);
  const valid = result.status !== 'invalid';
  const count = selectedCount(plan);
  const fit = useMemo(() => bestFit(plan), [plan]);
  const total = plan.racks.length;
  const next = count < total && valid ? evaluateRow(withCount(plan, count + 1)) : null;
  const localProblems = result.racks.filter((r) => r.status !== 'pass');
  const changes = fit && fitChanges(plan, fit);
  const nextId = plan.racks.find((r) => !r.upgraded)?.id;
  useEffect(() => {
    const layout = new URLSearchParams(window.location.search).get('layout');
    if (layout) setDoc({ plan: rowFromLayout(layout), comparisons: [] });
  }, []);
  useEffect(() => {
    if (pending) preview.current?.showModal();
  }, [pending]);
  function change(value: PlanDocument) {
    setNotice('');
    setPast((prev) => [...prev.slice(-49), doc]);
    setFuture([]);
    setDoc(value);
  }
  function update(value: RowPlan) {
    change({ ...doc, plan: value });
  }
  function undo() {
    if (!past.length) return;
    setNotice('');
    setDoc(past[past.length - 1]);
    setPast(past.slice(0, -1));
    setFuture([doc, ...future]);
  }
  function redo() {
    if (!future.length) return;
    setNotice('');
    setDoc(future[0]);
    setPast([...past, doc]);
    setFuture(future.slice(1));
  }
  function toggle(index: number) {
    update({
      ...plan,
      racks: plan.racks.map((rack, i) => (i === index ? { ...rack, upgraded: !rack.upgraded } : rack)),
    });
  }
  function startHall() {
    try {
      sessionStorage.setItem('hub.transfer.row', encodeRow(plan, []));
      router.push('/facility?from=capacity');
    } catch {
      setNotice('Could not transfer the row. Export JSON and import it in the facility planner.');
    }
  }
  function save(type: 'csv' | 'json') {
    try {
      download(type === 'csv' ? exportRackCsv(plan) : encodeRow(plan, comparisons), type);
      setNotice(
        type === 'csv'
          ? 'Schedule exported. Shared assumptions are only included in JSON.'
          : 'Exported the plan and ' + comparisons.length + ' pinned layouts.',
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'File export failed.');
    }
    if (type === 'csv') document.getElementById('planner-start')?.scrollIntoView();
  }
  async function inspect(file: File) {
    setBusy(true);
    setNotice('');
    try {
      const csv = file.name.toLowerCase().endsWith('.csv');
      if (file.size > (csv ? 32000 : ROW_FILE_MAX_BYTES))
        throw new Error('Files are limited to 32 KB for CSV and 128 KB for JSON.');
      const text = await file.text();
      const data = csv ? { plan: importRackCsv(text, plan), comparisons } : decodeRow(text);
      setPending({ ...data, type: csv ? 'CSV' : 'JSON', source: file.name });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'This file could not be read.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="cap-page hub-wrap" id="planner-start">
      <div className="cap-line cap-head">
        <div>
          <div className="cap-eyebrow">
            <Link href="/workbench">Workbench</Link> / Shared cooling
          </div>
          <h1>Rack capacity planner</h1>
        </div>
        <div className="cap-actions">
          <button className="cap-link" disabled={!past.length} onClick={undo}>
            Undo
          </button>
          <button className="cap-link" disabled={!future.length} onClick={redo}>
            Redo
          </button>
          <button className="cap-btn" onClick={() => change(initial())}>
            Reset
          </button>
          <input
            type="file"
            hidden
            ref={picker}
            accept=".csv,.json,text/csv,application/json"
            aria-label="Select row plan or rack CSV"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void inspect(file);
            }}
          />
          <button className="cap-btn" disabled={busy} onClick={() => picker.current?.click()}>
            Import
          </button>
          <button className="cap-btn" disabled={!valid} onClick={() => window.print()}>
            Print
          </button>
          <SavePlan
            kind="capacity"
            title={plan.name}
            encode={() => encodeRow(plan, comparisons)}
            onOpen={(text) => change(decodeRow(text))}
            disabled={!valid}
          />
          <button className="cap-btn primary" disabled={!valid} onClick={() => save('json')}>
            Export plan ↓
          </button>
        </div>
      </div>
      {notice && (
        <p role="status" className="cap-notice">
          {notice}
        </p>
      )}
      <dialog
        ref={preview}
        className="cap-box cap-preview"
        aria-labelledby="import-title"
        onClose={() => setPending(undefined)}
      >
        {pending && (
          <>
            <h2 id="import-title">Review {pending.type} import</h2>
            <p>{pending.source}</p>
            <Summary plan={pending.plan} result={evaluateRow(pending.plan)} />
            <details className="cap-preview-detail">
              <summary>Inspect {pending.plan.racks.length} rack inputs</summary>
              {pending.plan.racks.map((r) => (
                <p key={r.id}>
                  <b>{r.id}</b> · {r.baseKw} → {r.upgradeKw} kW · {r.flowKgS} kg/s · {r.airKw} kW air ·{' '}
                  {r.upgraded ? 'Upgrade' : 'Base'}
                </p>
              ))}
            </details>
            <p>
              {pending.type === 'CSV'
                ? 'Replace only the rack schedule. Keep current shared limits, fluid settings and pinned layouts.'
                : `Replace the working plan and pins with this plan and ${pending.comparisons.length} pinned layouts. All results are recalculated.`}{' '}
              You can undo this change.
            </p>
            <div className="cap-actions">
              <button className="cap-btn" onClick={() => preview.current?.close()}>
                Cancel
              </button>
              <button
                className="cap-btn primary"
                onClick={() => {
                  change({ plan: pending.plan, comparisons: pending.comparisons });
                  preview.current?.close();
                  setNotice('Imported ' + pending.source + '. Results recalculated.');
                }}
              >
                Apply import
              </button>
            </div>
          </>
        )}
      </dialog>

      <div className="cap-grid">
        <section className="rack-stage cap-model" aria-label="Interactive rack layout">
          <div className="cap-line">
            <div>
              <div className="cap-eyebrow">Total rack load</div>
              <div className="cap-load">
                {valid ? fmt(result.totalKw) : '—'} <small>kW</small>
              </div>
            </div>
            <div className="cap-stepper">
              <button
                aria-label="Remove one upgrade"
                disabled={!count}
                onClick={() => update(withCount(plan, count - 1))}
              >
                −
              </button>
              <span>
                {count} / {total} upgraded
              </span>
              <button
                aria-label="Add one upgrade"
                disabled={count === total}
                onClick={() => update(withCount(plan, count + 1))}
              >
                +
              </button>
            </div>
          </div>
          <RackBank racks={plan.racks} statuses={result.racks.map((r) => r.status)} onToggle={toggle} />
          <div className="cap-line cap-hint">
            <div>
              <span className="cap-lamp" /> Upgraded <span className="cap-lamp base" /> Base
            </div>
            <span>Select a rack to switch its load.</span>
          </div>
          <div className="cap-line cap-fit">
            <div>
              <strong>
                {!valid
                  ? 'Check the inputs'
                  : fit
                    ? `Best fit · ${selectedCount(fit)} of ${total} upgrades`
                    : 'No layout with positive reserve found'}
              </strong>
              <p>
                {!valid
                  ? 'Fill in the missing or invalid values.'
                  : changes
                    ? changes + '.'
                    : !fit
                      ? 'Check the shared budgets and individual rack limits.'
                      : next
                        ? 'Next rack ' + nextId + ' · ' + verdictReason(next)
                        : 'All racks are upgraded.'}
              </p>
            </div>
            <button
              disabled={!fit}
              onClick={() => {
                if (fit) {
                  update(fit);
                  setNotice('Best fit selected. All local and shared limits have positive reserve.');
                }
              }}
            >
              Apply best fit
            </button>
          </div>
        </section>
        <section className="cap-box cap-budgets">
          <div className="cap-line">
            <h2>Shared limits</h2>
            <Badge status={result.status} />
          </div>
          <p className="cap-decision" aria-live="polite" aria-atomic="true">
            <span className="sr-only">
              {count} upgraded. {valid ? fmt(result.totalKw) + ' kilowatts. ' : ''}
            </span>
            {verdictReason(result)}
          </p>
          <Budget
            title="Water flow"
            unit="kg/s"
            value={plan.waterKgS}
            change={(v) => update({ ...plan, waterKgS: v })}
            check={result.water}
          />
          <Budget
            title="Air cooling"
            unit="kW"
            value={plan.airKw}
            change={(v) => update({ ...plan, airKw: v })}
            check={result.air}
          />
          <div className="cap-line cap-local">
            <span>
              {valid
                ? `${total - localProblems.length} of ${total} racks within local limits`
                : 'Local results paused'}
            </span>
            <a href="#rack-schedule">Edit racks ↓</a>
          </div>
        </section>
        <RowSizing previous={past.at(-1)?.plan} plan={plan} update={update} undo={undo} />
        <Forecast plan={plan} update={update} />
        <section className="cap-box cap-assumptions">
          <h2>Model inputs</h2>
          <p>All racks share one water loop and one air zone.</p>
          <label>
            Plan name
            <input
              maxLength={80}
              value={plan.name}
              onChange={(e) => update({ ...plan, name: e.target.value })}
            />
          </label>
          <div className="cap-inputs">
            {inputs.map(([key, label, unit]) => (
              <div key={key}>
                {label}
                <Numeric
                  label={label}
                  unit={unit}
                  value={plan[key]}
                  change={(v) => update({ ...plan, [key]: v })}
                  positive={unit !== '%'}
                  max={unit === '%' ? 100 : undefined}
                />
              </div>
            ))}
          </div>
          <details>
            <summary>Trace the calculation</summary>
            {valid && (
              <>
                <p>Water peaks at maximum capture.</p>
                <code>
                  {fmt(result.totalKw)} × {plan.maxCapturePct}% ÷ ({plan.cpKjKgK} × {plan.riseK}) ≈{' '}
                  {fmt(result.water.demand)} kg/s
                </code>
                <p>Air peaks at minimum capture.</p>
                <code>
                  {fmt(result.totalKw)} × (1 − {plan.minCapturePct}%) ≈ {fmt(result.air.demand)} kW
                </code>
              </>
            )}
            <p>
              Check each end of the capture range separately. Reserve equals allocation minus demand. Zero
              counts as at limit. Values shown are rounded after the checks.
            </p>
            <p>
              Best fit maximises upgrade count. It excludes local failures and takes the smallest power
              increases first because both shared demands rise with total load. It prefers selected racks on
              ties.
            </p>
          </details>
        </section>
      </div>
      <div className="print-row">
        <Summary plan={plan} result={result} />
        {valid && (
          <p>
            Peak demand · Water {fmt(result.water.demand)} kg/s at {plan.maxCapturePct}% capture. Air{' '}
            {fmt(result.air.demand)} kW at {plan.minCapturePct}% capture. Both need positive reserve.
          </p>
        )}
      </div>
      <section className="cap-box cap-line cap-transfer">
        <div>
          <h2>Plan a multi-row facility</h2>
          <p>Start with this row and check shared power, cooling and single-module outages.</p>
          <p>Save or export pinned layouts before leaving. Only the working row transfers.</p>
        </div>
        <button className="cap-btn" disabled={!valid} onClick={startHall}>
          Start facility with this row →
        </button>
      </section>
      <Scenarios doc={doc} change={change} />
      <Schedule plan={plan} result={result} update={update} csv={() => save('csv')} />
      <aside className="cap-footnote">
        <strong>Screening model v{ROW_MODEL_VERSION}</strong>
        <p>
          All racks run at once and turn their full load into heat. This model excludes transients, hydraulic
          balancing, redundancy and site reserve requirements. Verify assumptions independently before
          changing equipment.
        </p>
        <p>
          Save a local project snapshot or export JSON before leaving to keep your inputs and pinned layouts.
        </p>
      </aside>
    </div>
  );
}
