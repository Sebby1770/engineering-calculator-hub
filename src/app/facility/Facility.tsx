'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import SavePlan from '@/components/workspace/SavePlan';
import {
  decodeFacility,
  encodeFacility,
  evaluateFacility,
  exampleFacility,
  FACILITY_FILE_MAX_BYTES,
  FACILITY_MODEL_VERSION,
  MAX_ROWS,
  type FacilityDocument,
  type FacilityPlan,
  type FacilityResult,
} from '@/lib/facility';
import { decodeRow, encodeRow, type RowPlan } from '@/lib/rowCapacity';
import { Badge, fmt, signed } from '../capacity/metrics';
import Optimiser from './Optimiser';
import Inventory from './Inventory';
import { PlantEditor, RowEditor } from './Editors';
import { groupName, modeName, Overview, Summary, totalRacks, unit } from './Overview';

const initial = (): FacilityDocument => ({ plan: exampleFacility(), comparisons: [] });
type ImportPreview = { doc: FacilityDocument; source: string; append: boolean };

function addTo(doc: FacilityDocument, selected: number, row: RowPlan): FacilityDocument {
  const { rows } = doc.plan;
  if (rows.length >= MAX_ROWS)
    throw new Error('Remove a row before adding another. The limit is eight rows.');
  const names = new Set(rows.map((r) => r.plan.name.trim()));
  let name = row.name;
  for (let n = 0; names.has(name.trim()); n++) name = 'Row ' + String.fromCharCode(65 + n);
  return { ...doc, plan: { ...doc.plan, rows: [...rows, { ...rows[selected], plan: { ...row, name } }] } };
}

function Report({ plan, result }: { plan: FacilityPlan; result: FacilityResult }) {
  return (
    <section className="print-row">
      <h2>
        {plan.name} · {modeName(plan)} <Badge status={result.status} />
      </h2>
      <p>
        {fmt(result.totalKw)} kW · {totalRacks(plan)} racks · {plan.reservePct}% shared reserve
      </p>
      {result.shared.map((c) => (
        <p key={c.id}>
          <b>{groupName(c)}</b> · {c.online} online · {fmt(c.demand)} / {fmt(c.capacity)} {unit(c)} ·{' '}
          {signed(c.margin)} {unit(c)} left <Badge status={c.status} />
        </p>
      ))}
      {result.rows.map((r, i) => {
        const row = plan.rows[i];
        return (
          <div key={i} className="facility-report-row">
            <b>
              {row.plan.name} · {row.waterId} / {row.airId} · {fmt(r.totalKw)} kW
            </b>{' '}
            <Badge status={r.status} />
            <p>
              {row.plan.minCapturePct}–{row.plan.maxCapturePct}% capture · {row.plan.cpKjKgK} kJ/(kg·K) ·{' '}
              {row.plan.riseK} K rise
            </p>
            <p>
              Water {fmt(r.water.demand)} / {fmt(r.water.capacity)} kg/s · Air {fmt(r.air.demand)} /{' '}
              {fmt(r.air.capacity)} kW
            </p>
            <p>
              {r.racks
                .filter((rack) => rack.status !== 'pass')
                .map((rack) => rack.id + ' (' + rack.status + ')')
                .join(', ') || 'All rack checks pass.'}
            </p>
          </div>
        );
      })}
    </section>
  );
}

export default function Facility() {
  const [doc, setDoc] = useState<FacilityDocument>(initial);
  const [history, setHistory] = useState<FacilityDocument[]>([]);
  const [selected, setSelected] = useState(0);
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<ImportPreview>();
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const { plan, comparisons } = doc;
  const result = useMemo(() => evaluateFacility(plan), [plan]);
  const baseline = useMemo(
    () => (comparisons.length ? evaluateFacility(comparisons[0]) : null),
    [comparisons],
  );
  const valid = result.status !== 'invalid';
  const index = Math.min(selected, plan.rows.length - 1);

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (query.has('savedPlan')) return;
    if (query.get('from') !== 'capacity') {
      const mode = query.get('mode');
      if (mode === 'normal' || mode === 'outage') {
        setDoc({ plan: { ...exampleFacility(), contingency: mode === 'outage' }, comparisons: [] });
      }
      return;
    }
    try {
      const text = sessionStorage.getItem('hub.transfer.row');
      if (!text) throw new Error('No pending row. Import your exported row JSON to add it.');
      const row = decodeRow(text).plan;
      const example = exampleFacility();
      setDoc({ plan: { ...example, rows: [{ ...example.rows[0], plan: row }] }, comparisons: [] });
      setNotice(
        'Started a hall with your row. Set the shared module ratings below. These start at example values.',
      );
      window.history.replaceState(window.history.state, '', window.location.pathname);
      sessionStorage.removeItem('hub.transfer.row');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not read the row.');
    }
  }, []);
  useEffect(() => {
    if (pending) dialog.current?.showModal();
  }, [pending]);

  function change(next: FacilityDocument) {
    setNotice('');
    setHistory((prev) => [...prev.slice(-49), doc]);
    setDoc(next);
  }
  function undo() {
    if (!history.length) return;
    setDoc(history[history.length - 1]);
    setHistory(history.slice(0, -1));
    setNotice('');
    setSelected(0);
  }
  function update(next: FacilityPlan) {
    change({ ...doc, plan: next });
  }
  function open(next: FacilityDocument) {
    change(next);
    setSelected(0);
  }
  function download(text: string, filename: string) {
    const url = URL.createObjectURL(
      new Blob([text], { type: filename.endsWith('.csv') ? 'text/csv' : 'application/json' }),
    );
    const link = document.createElement('a');
    link.download = filename;
    link.href = url;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function save(rowOnly = false) {
    try {
      if (rowOnly) download(encodeRow(plan.rows[index].plan, []), 'rack-plan.json');
      else download(encodeFacility(plan, comparisons), 'facility-plan.json');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not export the file.');
    }
  }
  async function inspect(file: File) {
    try {
      if (file.size > FACILITY_FILE_MAX_BYTES) throw new Error('Choose a JSON file up to 256 KB.');
      const text = await file.text();
      const append = Object.hasOwn(JSON.parse(text) ?? {}, 'model');
      const data = append ? addTo(doc, index, decodeRow(text).plan) : decodeFacility(text);
      if (append) encodeFacility(data.plan, data.comparisons);
      setPending({ doc: data, source: file.name, append });
    } catch (error) {
      setNotice(
        error instanceof Error && !(error instanceof SyntaxError)
          ? error.message
          : 'Choose a valid facility or row JSON file.',
      );
    }
  }
  return (
    <div className="cap-page hub-wrap facility-page">
      <div className="cap-line cap-head">
        <div>
          <div className="cap-eyebrow">
            <Link href="/capacity">Rack planner</Link> / Multi-row
          </div>
          <h1>Facility capacity planner</h1>
        </div>
        <div className="cap-actions">
          <button className="cap-link" disabled={!history.length} onClick={undo}>
            Undo
          </button>
          <button className="cap-btn" onClick={() => open(initial())}>
            Reset
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".json,application/json"
            aria-label="Choose a facility or row file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void inspect(file);
            }}
          />
          <button className="cap-btn" onClick={() => picker.current?.click()}>
            Import JSON
          </button>
          <Inventory
            doc={doc}
            result={result}
            download={download}
            apply={(next) => {
              open({ ...doc, plan: next });
              setNotice(`Applied the CSV inventory · ${totalRacks(next)} racks. Use Undo to restore the previous layout.`);
            }}
          />
          <button className="cap-btn" disabled={!valid} onClick={() => window.print()}>
            Print
          </button>
          <SavePlan
            kind="facility"
            title={plan.name}
            disabled={!valid}
            encode={() => encodeFacility(plan, comparisons)}
            onOpen={(text) => open(decodeFacility(text))}
          />
          <button className="cap-btn primary" disabled={!valid} onClick={() => save()}>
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
        className="cap-box cap-preview"
        ref={dialog}
        onClose={() => setPending(undefined)}
        aria-labelledby="facility-import"
      >
        {pending && (
          <>
            <h2 id="facility-import">{pending.append ? 'Add a row' : 'Replace facility'}</h2>
            <p>{pending.source}</p>
            <Summary plan={pending.doc.plan} result={evaluateFacility(pending.doc.plan)} />
            <p>
              {pending.append
                ? `Append ${pending.doc.plan.rows.at(-1)?.plan.name} with the selected row’s branch and zone. Pinned row layouts stay in the source file.`
                : `Replace this plan and its baseline. File contains ${pending.doc.comparisons.length} pinned baseline(s).`}{' '}
              You can undo this import.
            </p>
            <div className="cap-actions">
              <button className="cap-btn" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
              <button
                className="cap-btn primary"
                onClick={() => {
                  open(pending.doc);
                  if (pending.append) setSelected(pending.doc.plan.rows.length - 1);
                  dialog.current?.close();
                }}
              >
                Apply import
              </button>
            </div>
          </>
        )}
      </dialog>
      <Overview plan={plan} result={result} selected={index} select={setSelected} update={update} />
      <Optimiser previous={history.at(-1)?.plan} plan={plan} result={result} update={update} undo={undo} />
      <Report plan={plan} result={result} />
      <section className="cap-box facility-section">
        <div className="cap-line">
          <div>
            <h2>Compare facilities</h2>
            <p>Pin the design before changing a load, an assignment or the operating mode.</p>
          </div>
          <div className="cap-actions">
            {baseline && (
              <>
                <button
                  className="cap-link"
                  onClick={() => open({ plan: comparisons[0], comparisons: [plan] })}
                  disabled={!valid}
                >
                  Swap designs
                </button>
                <button className="cap-btn" onClick={() => change({ plan, comparisons: [] })}>
                  Unpin
                </button>
              </>
            )}
            <button
              className="cap-btn"
              disabled={!valid}
              onClick={() => change({ plan, comparisons: [plan] })}
            >
              {baseline ? 'Replace baseline' : 'Pin baseline'}
            </button>
          </div>
        </div>
        {baseline && (
          <>
            <div className="cap-scenarios">
              <div>
                <h3>Pinned baseline</h3>
                <Summary plan={comparisons[0]} result={baseline} />
              </div>
              <div>
                <h3>Current design</h3>
                <Summary plan={plan} result={result} />
              </div>
            </div>
            {valid && (
              <p>
                Change from baseline · {signed(result.totalKw - baseline.totalKw)} kW load ·{' '}
                {signed(result.shared[0].margin - baseline.shared[0].margin)} kW power headroom
              </p>
            )}
          </>
        )}
      </section>
      <PlantEditor plan={plan} result={result} update={update} />
      <RowEditor
        plan={plan}
        selected={index}
        select={setSelected}
        update={update}
        addRow={(row) => {
          change(addTo(doc, index, row));
          setSelected(plan.rows.length);
        }}
        download={download}
      />
      <div className="cap-actions facility-section">
        <button className="cap-btn" disabled={!valid} onClick={() => save(true)}>
          Export selected row ↓
        </button>
        <button
          className="cap-btn"
          disabled={!valid || plan.rows.length === MAX_ROWS}
          onClick={() => picker.current?.click()}
        >
          Import row or facility
        </button>
        <a href="#plant">Back to shared settings ↑</a>
      </div>
      <aside className="cap-footnote">
        <strong>Screening model v{FACILITY_MODEL_VERSION}</strong>
        <p>
          All racks run together. Water demand sums each row’s peak captured kW divided by its specific heat
          and temperature rise. Air peaks at minimum capture. The endpoints are tested separately.
        </p>
        <p>
          Each active group has identical modules. N−1 checks one outage at a time. Usable capacity equals
          online modules × rating × (1 − reserve / 100). Margin must be positive for every shared group, row
          and rack. Module suggestions minimise additions to each shared group, up to 64 modules.
        </p>
        <p>
          IT load excludes auxiliary consumption. The model omits hydraulic balancing, switchovers and coupled
          failures. Verify independently before selecting equipment.
        </p>
        <p>
          Save a project snapshot or export JSON to keep your edits. Imported rows retain all rack inputs.
          Export a selected row to open it in the <Link href="/capacity">rack planner</Link>.
        </p>
      </aside>
    </div>
  );
}
