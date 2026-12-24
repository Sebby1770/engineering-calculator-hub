import { useEffect, useRef, useState } from 'react';
import type { FacilityDocument, FacilityResult, FacilityPlan, SharedCheck } from '@/lib/facility';
import {
  inventoryCsv,
  inventoryFields,
  previewInventory,
  INVENTORY_BYTES,
  type InventoryPreview,
} from '@/lib/facilityCsv';
import { Badge, signed, fmt } from '../capacity/metrics';
import { groupName, modeName, totalRacks, unit } from './Overview';

type Props = {
  doc: FacilityDocument;
  result: FacilityResult;
  download: (text: string, filename: string) => void;
  apply: (plan: FacilityPlan) => void;
};

function Totals({ label, plan, result }: { label: string; plan: FacilityPlan; result: FacilityResult }) {
  return (
    <div>
      <div className="cap-line">
        <strong>{label}</strong>
        <Badge status={result.status} />
      </div>
      <b>{fmt(result.totalKw)} kW</b>
      <span>
        {plan.rows.length} {plan.rows.length === 1 ? 'row' : 'rows'} · {totalRacks(plan)} racks
      </span>
    </div>
  );
}

function Margin({ check }: { check?: SharedCheck }) {
  return <td className={check?.status}>{check ? signed(check.margin) + ' ' + unit(check) : 'Unused'}</td>;
}

function Preview({
  doc,
  result,
  preview,
}: {
  doc: FacilityDocument;
  result: FacilityResult;
  preview: InventoryPreview;
}) {
  const before = result.shared,
    after = preview.result.shared;
  const checks = [...after, ...before.filter((c) => !after.some((next) => c.id === next.id))];
  return (
    <>
      <div className="inventory-totals">
        <Totals label="Current" plan={doc.plan} result={result} />
        <Totals label="From sheet" plan={preview.plan} result={preview.result} />
      </div>
      <p>
        {modeName(doc.plan)} · {doc.plan.reservePct}% reserve. The facility name, plant ratings, operating
        mode and pinned baseline stay unchanged.
      </p>
      <table>
        <caption className="sr-only">Shared margins before and after import</caption>
        <thead>
          <tr>
            <th scope="col">Margin</th>
            <th scope="col">Current</th>
            <th scope="col">From sheet</th>
          </tr>
        </thead>
        <tbody>
          {checks.map((check) => (
            <tr key={check.id}>
              <th scope="row">{groupName(check)}</th>
              <Margin check={before.find((c) => c.id === check.id)} />
              <Margin check={after.find((c) => c.id === check.id)} />
            </tr>
          ))}
        </tbody>
      </table>
      <p>Negative values show shortfalls. Zero means the path has no reserve.</p>
      <h3>Rows in the new inventory</h3>
      {preview.rows.map(({ old, added, edited, missing, settings }, index) => {
        const row = preview.plan.rows[index];
        const current = preview.result.rows[index];
        const prior = old && result.rows[doc.plan.rows.indexOf(old)];
        const issues = current.racks.filter((r) => r.status !== 'pass');
        return (
          <details key={index} className="inventory-row">
            <summary>
              {row.plan.name} · {prior ? fmt(prior.totalKw) + ' → ' : 'New · '}
              {fmt(current.totalKw)} kW <Badge status={current.status} />
            </summary>
            <p>
              {current.racks.length} racks · {added.length} added · {edited.length} edited · {missing.length}{' '}
              removed
            </p>
            <p>
              {row.waterId} / {row.airId} · Row margins of {signed(current.water.margin)} kg/s water and{' '}
              {signed(current.air.margin)} kW air.
            </p>
            {settings.length > 0 && <p>Changed settings · {settings.join(', ')}</p>}
            {added.length > 0 && <p>Added · {added.join(', ')}</p>}
            {edited.length > 0 && <p>Edited · {edited.join(', ')}</p>}
            {missing.length > 0 && <p>Removed · {missing.join(', ')}</p>}
            {issues.length > 0 && (
              <ul>
                {issues.map((r) => (
                  <li key={r.id}>
                    <strong>{r.id}</strong> <Badge status={r.status} /> · Water {signed(r.water.margin)} kg/s
                    · Air {signed(r.air.margin)} kW
                  </li>
                ))}
              </ul>
            )}
          </details>
        );
      })}
      {preview.removed.length > 0 && (
        <p>Rows removed · {preview.removed.map((row) => row.plan.name).join(', ')}</p>
      )}
    </>
  );
}

function SheetDialog({ doc, result, download, apply, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [input, setInput] = useState('');
  const [file, setFile] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<{
    preview: InventoryPreview;
    source: FacilityDocument;
    before: FacilityResult;
  }>();
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    if (dialog.current) dialog.current.scrollTop = 0;
    heading.current?.focus();
  }, [pending]);
  useEffect(() => {
    if (error && dialog.current) dialog.current.scrollTop = 0;
  }, [error]);

  function template(downloadFile: boolean) {
    try {
      const text = inventoryCsv(doc.plan);
      if (downloadFile) download(text, 'facility-racks.csv');
      else {
        setInput(text);
        setError('');
        setFile('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export this layout.');
    }
  }

  function inspect(text: string) {
    setAck(false);
    setError('');
    try {
      setPending({ preview: previewInventory(text, doc), source: doc, before: result });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check your sheet against the template.');
    }
  }
  async function load(sheet: File) {
    setBusy(true);
    setError('');
    try {
      if (sheet.size > INVENTORY_BYTES) {
        setError('Use a UTF-8 inventory up to 256 KB.');
        return;
      }
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await sheet.arrayBuffer());
      setFile(sheet.name);
      setInput(text);
      inspect(text);
    } catch {
      setError('Could not read the file. Choose a UTF-8 CSV or paste the cells.');
    } finally {
      setBusy(false);
    }
  }
  const preview = pending?.preview;
  const stale = pending && pending.source !== doc;
  const cancel = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      onClose={close}
      className="cap-box inventory-dialog"
      aria-labelledby="inventory-heading"
    >
      <div className="cap-line">
        <div className="cap-eyebrow">Facility · Rack CSV</div>
        <button onClick={cancel} className="cap-link">
          Close
        </button>
      </div>
      <h2 id="inventory-heading" tabIndex={-1} ref={heading}>
        {preview ? 'Review inventory' : 'Rack inventory'}
      </h2>
      {error && (
        <div className="inventory-warning" role="alert">
          {error}
        </div>
      )}
      {preview ? (
        <>
          <p>
            {file || 'Pasted cells'} · {preview.separator === '\t' ? 'Tab-separated' : 'Comma-separated'}
          </p>
          <Preview doc={pending.source} result={pending.before} preview={preview} />
          {stale ? (
            <p role="alert">The facility changed. Preview the sheet again before applying it.</p>
          ) : preview.lost > 0 ? (
            <label className="inventory-warning">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />I understand
              that {preview.lost} existing {preview.lost === 1 ? 'rack is' : 'racks are'} missing from this
              sheet and will be removed.
            </label>
          ) : null}
          <p>
            This replaces all row settings and rack schedules in one edit. Undo restores the previous design.
          </p>
          <div className="inventory-actions">
            <button className="cap-btn" onClick={() => setPending(undefined)}>
              Edit sheet
            </button>
            <button
              className="cap-btn primary"
              disabled={stale || (preview.lost > 0 && !ack)}
              onClick={() => {
                apply(preview.plan);
                cancel();
              }}
            >
              Apply inventory
            </button>
          </div>
        </>
      ) : (
        <>
          <p>
            Start with the current {totalRacks(doc.plan)} racks. Edit the template in a spreadsheet and bring
            it back to compare capacity before applying any changes.
          </p>
          <div className="inventory-actions">
            <button className="cap-btn" onClick={() => template(true)}>
              Download template ↓
            </button>
            <input
              type="file"
              hidden
              ref={picker}
              aria-label="Choose inventory file"
              accept=".csv,.tsv,text/csv,text/tab-separated-values"
              disabled={busy}
              onChange={(e) => {
                const selected = e.target.files?.[0];
                e.target.value = '';
                if (selected) void load(selected);
              }}
            />
            <button className="cap-btn primary" disabled={busy} onClick={() => picker.current?.click()}>
              {busy ? 'Reading…' : 'Choose file'}
            </button>
          </div>
          <details className="inventory-guide">
            <summary>Columns and units</summary>
            <p>
              Use one line per rack. Keep the headers in any order. Repeat identical row settings for each
              rack in that row. Use a decimal point, with no thousands separators or unit text.
            </p>
            <p>
              Use an existing water branch ({doc.plan.water.map((g) => g.id).join(', ')}) and air zone (
              {doc.plan.air.map((g) => g.id).join(', ')}). Enter 0 for base or 1 for upgraded.
            </p>
            <p>Power and air in kW · water in kg/s · capture in % · specific heat in kJ/(kg·K) · rise in K</p>
            <code>{inventoryFields.join(', ')}</code>
          </details>
          <div className="cap-line">
            <label htmlFor="inventory-paste">
              <strong>Paste or edit cells</strong>
            </label>
            {!input && (
              <button className="cap-link" onClick={() => template(false)} disabled={busy}>
                Use current racks
              </button>
            )}
          </div>
          <textarea
            id="inventory-paste"
            aria-describedby="inventory-help"
            disabled={busy}
            value={input}
            spellCheck={false}
            wrap="off"
            rows={5}
            placeholder="Header and rack lines…"
            onChange={(e) => {
              setInput(e.target.value);
              setFile('');
              setError('');
            }}
          />
          <p id="inventory-help">
            Comma or tab separated · UTF-8 · 256 KB maximum. Read only in this browser. The sheet replaces all
            rows after confirmation.
          </p>
          <div className="inventory-actions">
            <button className="cap-btn" onClick={cancel}>
              Cancel
            </button>
            <button
              className="cap-btn primary"
              disabled={busy || !input.trim()}
              onClick={() => inspect(input)}
            >
              Preview inventory
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}

export default function Inventory(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="cap-btn" disabled={props.result.status === 'invalid'} onClick={() => setOpen(true)}>
        Rack CSV
      </button>
      {open && <SheetDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}
