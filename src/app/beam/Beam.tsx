'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import SavePlan from '@/components/workspace/SavePlan';
import {
  BEAM_FILE_MAX_BYTES,
  BEAM_VERSION,
  decodeBeam,
  encodeBeam,
  evaluateBeam,
  exampleBeam,
  type BeamDocument,
  type BeamPlan,
} from '@/lib/beamPlan';
import { Comparison, PrintInputs, Sizing } from './Check';
import Controls from './Controls';
import Response from './Response';
import { describe, download } from './display';

const examples: [string, BeamPlan][] = [
  ['Centre load', exampleBeam()],
  [
    'Partial load',
    {
      ...exampleBeam(),
      name: 'Machine rail',
      spanM: 5,
      widthMm: 80,
      depthMm: 160,
      points: [
        { atM: 1, loadKn: 6 },
        { atM: 4, loadKn: 3 },
      ],
      distributed: [{ startM: 1.5, endM: 4.5, knPerM: 2.5 }],
    },
  ],
  [
    'Cantilever',
    {
      ...exampleBeam(),
      support: 'cantilever',
      name: 'Projecting arm',
      spanM: 2,
      depthMm: 110,
      points: [{ atM: 2, loadKn: 3 }],
      distributed: [{ startM: 0, endM: 2, knPerM: 1 }],
    },
  ],
];

// Preserve the previous span while a numeric edit is incomplete, so clearing
// and retyping the field still rescales all loads relative to the old span.
type Revision = BeamDocument & { lastSpan: number };
function revision(doc: BeamDocument, previous = doc.plan.spanM): Revision {
  const span = doc.plan.spanM;
  return { ...doc, lastSpan: span >= 0.05 && span <= 100 ? span : previous };
}

export default function Beam() {
  const [doc, setDoc] = useState(() => revision({ plan: exampleBeam(), comparison: null }));
  const [past, setPast] = useState<Revision[]>([]);
  const [future, setFuture] = useState<Revision[]>([]);
  const [preview, setPreview] = useState<BeamPlan | null>(null);
  const [pending, setPending] = useState<BeamDocument | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = useRef<string | undefined>(undefined);
  const picker = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const plan = preview ?? doc.plan;
  const comparison = doc.comparison;
  const result = useMemo(() => evaluateBeam(plan), [plan]);
  const baseline = useMemo(() => {
    if (!comparison) return null;
    const r = evaluateBeam(comparison);
    return r.status === 'invalid' ? null : { plan: comparison, result: r };
  }, [comparison]);
  const blocked = result.status === 'invalid' || !!preview;

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.has('savedPlan') || q.has('lab')) return;
    const atM = Number(q.get('at')),
      depth = Number(q.get('depth'));
    const plan = exampleBeam();
    if ([0.5, 1, 1.5, 2, 2.5, 3, 3.5].includes(atM)) plan.points[0].atM = atM;
    if ([100, 120, 140, 160, 180].includes(depth)) plan.depthMm = depth;
    if (q.has('at') || q.has('depth')) setDoc(revision({ plan, comparison: null }));
  }, []);
  useEffect(() => {
    if (pending) dialog.current?.showModal();
  }, [pending]);

  function change(next: BeamDocument, key?: string) {
    if (!key || field.current !== key) setPast((items) => [...items.slice(-49), doc]);
    field.current = key;
    setFuture([]);
    setDoc(revision(next, doc.lastSpan));
    setPreview(null);
    setError('');
  }
  function update(next: BeamPlan, key?: string) {
    change({ plan: next, comparison }, key);
  }
  function restore(back: boolean) {
    const source = back ? past : future;
    if (!source.length) return;
    field.current = undefined;
    setPast(back ? past.slice(0, -1) : [...past, doc]);
    setFuture(back ? [...future, doc] : future.slice(0, -1));
    setDoc(source[source.length - 1]);
    setError('');
    setPreview(null);
  }
  async function inspect(file: File) {
    setBusy(true);
    setError('');
    try {
      if (file.size > BEAM_FILE_MAX_BYTES) throw new Error('Choose a beam JSON file up to 32 KB.');
      setPending(decodeBeam(await file.text()));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open the beam file.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="hub-wrap bm-page">
      <header className="bm-strip bm-title">
        <div>
          <div className="bm-kicker">Structural mechanics</div>
          <h1>Beam planner</h1>
        </div>
        <div className="bm-actions bm-screen">
          <button className="bm-link" disabled={blocked} onClick={() => window.print()}>
            Print
          </button>
          <input
            ref={picker}
            type="file"
            hidden
            accept=".json,application/json"
            aria-label="Select beam file"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (file) void inspect(file);
            }}
          />
          <button className="hub-secondary" disabled={busy} onClick={() => picker.current?.click()}>
            Import JSON
          </button>
          <SavePlan
            kind="beam"
            title={plan.name}
            encode={() => encodeBeam(plan, comparison)}
            onOpen={(text) => change(decodeBeam(text))}
            disabled={blocked}
          />
          <button
            className="hub-primary"
            disabled={blocked}
            onClick={() => download('beam-plan.json', 'application/json', encodeBeam(plan, comparison))}
          >
            Export JSON ↓
          </button>
        </div>
      </header>
      {error && (
        <p className="bm-error" role="alert">
          {error}
        </p>
      )}
      <div className="bm-strip bm-examples bm-screen">
        <div className="bm-actions">
          <span>Examples</span>
          {examples.map(([label, sample]) => (
            <button
              key={label}
              aria-pressed={JSON.stringify(plan) === JSON.stringify(sample)}
              onClick={() => update(sample)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="bm-actions">
          <button className="bm-link" aria-label="Undo" disabled={!past.length} onClick={() => restore(true)}>
            ↶ Undo
          </button>
          <button
            className="bm-link"
            aria-label="Redo"
            disabled={!future.length}
            onClick={() => restore(false)}
          >
            ↷ Redo
          </button>
          <button
            className="hub-secondary"
            disabled={blocked}
            onClick={() => change({ plan, comparison: comparison ? null : plan })}
          >
            {comparison ? 'Unpin' : 'Pin baseline'}
          </button>
        </div>
      </div>
      <div className="bm-main">
        {result.status === 'invalid' ? (
          <section role="alert" className="bm-card bm-invalid">
            <h2>Check the inputs</h2>
            <p>{result.error}</p>
            <button className="bm-link" disabled={!past.length} onClick={() => restore(true)}>
              Undo last edit
            </button>
          </section>
        ) : (
          <Response
            plan={plan}
            result={result}
            preview={setPreview}
            commit={update}
            baseline={
              comparison?.spanM === plan.spanM && comparison?.support === plan.support
                ? baseline?.result
                : undefined
            }
          />
        )}
        <Controls
          plan={plan}
          lastSpan={doc.lastSpan}
          update={update}
          endField={() => {
            field.current = undefined;
          }}
          error={result.status === 'invalid' ? result.error : undefined}
        />
        {result.status !== 'invalid' && (
          <>
            <PrintInputs plan={plan} />
            <Sizing plan={plan} result={result} apply={update} />
            <Comparison
              plan={plan}
              result={result}
              baseline={baseline}
              pin={() => change({ plan, comparison: plan })}
              swap={() => {
                if (comparison) change({ plan: comparison, comparison: plan });
              }}
              clear={() => change({ plan, comparison: null })}
            />
          </>
        )}
      </div>
      <details className="bm-card bm-notes">
        <summary>Calculation notes · Beam model v{BEAM_VERSION}</summary>
        <p>
          Static Euler–Bernoulli bending with constant E and I, small deflections and downward loads.
          Self-weight is excluded unless you add it. For a rectangle, I = bh³/12 and peak stress = |M|max
          h/(2I). The deflection limit is the span divided by the chosen divisor.
        </p>
        <p>
          Positive moment is sagging. Positive deflection and slope point down. The CSV repeats stations at
          internal point loads to record both shear values, left then right. Plots use independent vertical
          scales. Pinned traces share the current scale.
        </p>
        <p>
          These two checks exclude shear failure, stability, connections and code load combinations. Verify
          the model and the design independently before use.{' '}
          <a href="https://github.com/Sebby1770/engineering-calculator-hub/blob/main/docs/BEAM.md">
            Beam calculation guide ↗
          </a>
        </p>
      </details>
      <dialog
        ref={dialog}
        className="bm-card bm-import"
        aria-label="Import beam design"
        onClose={() => setPending(null)}
      >
        {pending && (
          <>
            <h2>Import beam design</h2>
            <p>
              <b>{pending.plan.name}</b> · {describe(pending.plan)}
            </p>
            <p>
              {pending.comparison ? `Includes baseline “${pending.comparison.name}”.` : 'No pinned baseline.'}{' '}
              Import replaces the working design and recalculates all results. Undo restores your previous
              inputs.
            </p>
            <div className="bm-actions">
              <button
                className="hub-primary"
                onClick={() => {
                  change(pending);
                  dialog.current?.close();
                }}
              >
                Apply import
              </button>
              <button className="hub-secondary" onClick={() => dialog.current?.close()}>
                Cancel
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
