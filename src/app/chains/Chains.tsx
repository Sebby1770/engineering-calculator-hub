'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Study from './Study';
import { readFirstStep } from '@/lib/firstStep';
import ToolIcon from '@/components/ui/ToolIcon';
import {
  CHAIN_BYTES,
  CHAIN_LIMIT,
  chainExamples,
  chainSources,
  chainStep,
  chainTools,
  decodeChain,
  encodeChain,
  removeChainStep,
  runChain,
  type ChainStep,
  type ChainRun,
  type ChainValue,
} from '@/lib/chain';
import { Editor, Flow, PrintChain, title } from './Steps';

type Sheet = { steps: ChainStep[]; index: number; example?: string };
type Modal = { type: 'new' | 'add' | 'overwrite' } | { type: 'restore' | 'import'; steps: ChainStep[] };
const storageKey = 'engineering.hub.chain.v1';

function preset(example = chainExamples[0]): Sheet {
  return { steps: example.steps, index: 1, example: example.id };
}

function Picker({ runs, add }: { runs: ChainRun[]; add: (slug: string) => void }) {
  const [term, setTerm] = useState('');
  const list = chainTools
    .map((tool) => {
      const fields = runChain([chainStep(tool.slug)])[0].fields;
      const matches = fields.filter((field) => chainSources(runs, field).length);
      return { name: title(tool.slug), slug: tool.slug, matches, fields: tool.fields };
    })
    .filter(({ slug, name, fields }) =>
      (slug + ' ' + name + ' ' + fields.map((f) => f.label).join(' '))
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
    )
    .sort((a, b) => Number(!!b.matches.length) - Number(!!a.matches.length) || a.name.localeCompare(b.name));
  return (
    <>
      <input
        type="search"
        aria-label="Search calculators"
        placeholder={`Search ${chainTools.length} calculators and inputs`}
        value={term}
        onChange={(e) => setTerm(e.target.value)}
      />
      {!!runs.length && (
        <p className="ch-note">
          Compatible inputs in the default mode appear first. Choose the source in the next step.
        </p>
      )}
      <div className="ch-list">
        {list.map(({ name, slug, matches }) => (
          <button key={slug} onClick={() => add(slug)}>
            <span>
              {name}
              {!!matches.length && <small>Can link · {matches.map((field) => field.label).join(', ')}</small>}
            </span>
            <ToolIcon name="arrow" />
          </button>
        ))}
        {!list.length && <p>No matches. Try a different input or calculator name.</p>}
      </div>
    </>
  );
}

export default function Chains() {
  const [sheet, setSheet] = useState<Sheet>(() => preset());
  const [past, setPast] = useState<Sheet[]>([]);
  const [future, setFuture] = useState<Sheet[]>([]);
  const [modal, setModal] = useState<Modal | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [stored, setStored] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLElement>(null);
  const { steps, index, example } = sheet;
  const runs = useMemo(() => runChain(steps), [steps]);
  const links = steps.reduce(
    (total, step) => total + Object.values(step.inputs).filter((v) => typeof v !== 'string').length,
    0,
  );
  const problems = runs.filter((run) => !run.result).length;
  const current = chainExamples.find((e) => e.id === example);

  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get('example');
    const selected = chainExamples.find((item) => item.id === key);
    const id = new URLSearchParams(location.search).get('start');
    if (id) {
      try {
        setSheet({ steps: [readFirstStep(sessionStorage, id)], index: 0 });
        setMessage('Started a new chain from your calculator inputs.');
      } catch {
        setMessage(
          'Could not open this copy. Showing the example instead. Start a new chain from the calculator in this tab.',
        );
      }
    } else if (selected) setSheet(preset(selected));
    try {
      setStored(!!localStorage.getItem(storageKey));
    } catch {
      /* Saving will report unavailable storage. */
    }
  }, []);

  useEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      dialog.current?.querySelector('input')?.focus();
    }
  }, [modal]);

  function change(next: Sheet, note = '') {
    setPast((items) => [...items.slice(-49), sheet]);
    setFuture([]);
    setSheet(next);
    setMessage(note);
  }
  function history(back: boolean) {
    const source = back ? past : future;
    setPast(back ? past.slice(0, -1) : [...past, sheet]);
    setFuture(back ? [...future, sheet] : future.slice(0, -1));
    setSheet(source[source.length - 1]);
    setMessage('');
  }
  function focusEditor() {
    requestAnimationFrame(() => {
      const el = editor.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      const top = el.getBoundingClientRect().top;
      if (top < 75 || top > window.innerHeight / 2) el.scrollIntoView();
    });
  }
  function select(i: number) {
    setSheet({ ...sheet, index: i });
    focusEditor();
  }
  function setInput(id: string, value: ChainValue) {
    change({
      index,
      steps: steps.map((step, i) =>
        i === index ? chainStep(step.slug, { ...step.inputs, [id]: value }) : step,
      ),
    });
  }
  function close() {
    dialog.current?.close();
    setModal(null);
  }
  function add(slug: string) {
    const existing = modal?.type === 'new' ? [] : steps;
    change({ steps: [...existing, chainStep(slug)], index: existing.length });
    close();
    focusEditor();
  }
  function save(replace = false) {
    try {
      if (!replace && localStorage.getItem(storageKey)) {
        setModal({ type: 'overwrite' });
        return;
      }
      localStorage.setItem(storageKey, encodeChain(steps));
      setStored(true);
      setMessage('Saved one copy in this browser.');
    } catch {
      setMessage('Browser storage unavailable. Export a JSON file to save your chain.');
    }
    close();
  }
  function restore() {
    try {
      const saved = localStorage.getItem(storageKey);
      if (!saved) throw new Error('No saved chain in this browser.');
      setModal({ type: 'restore', steps: decodeChain(saved) });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Cannot restore this chain.');
    }
  }
  async function upload(file: File) {
    setBusy(true);
    try {
      if (file.size > CHAIN_BYTES) throw new Error('Choose a chain file up to 32 KB.');
      setModal({ type: 'import', steps: decodeChain(await file.text()) });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Cannot open this file.');
    } finally {
      setBusy(false);
    }
  }
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([encodeChain(steps)], { type: 'application/json' }));
    link.download = 'calculator-chain.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1500);
  }
  return (
    <div className="hub-wrap ch-page">
      <header className="ch-line ch-head">
        <div>
          <div className="ch-label">Engineering tools · {chainTools.length} calculators</div>
          <h1>Calculator chains</h1>
          <p>Link a result to the next calculation. Edit any step to recalculate the chain.</p>
        </div>
        <div className="ch-actions">
          <button className="ch-action" onClick={() => window.print()} disabled={!!problems}>
            Print
          </button>
          <button className="ch-action" disabled={!stored} onClick={restore}>
            Restore
          </button>
          <button className="hub-secondary" disabled={!!problems} onClick={() => save()}>
            Save locally
          </button>
          <input
            type="file"
            ref={picker}
            hidden
            aria-label="Choose chain JSON"
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
          <button className="hub-secondary" disabled={busy} onClick={() => picker.current?.click()}>
            Import
          </button>
          <button className="hub-primary" disabled={!!problems} onClick={download}>
            Export JSON <ToolIcon name="down" size={16} />
          </button>
        </div>
      </header>
      {message && (
        <p role="status" className="ch-message">
          {message}
        </p>
      )}
      <section className="ch-line ch-examples" aria-label="Starter chains">
        <div className="ch-actions">
          {chainExamples.map((item) => (
            <button
              key={item.id}
              className="hub-secondary"
              aria-pressed={item === current}
              onClick={() => change(preset(item))}
            >
              {item.title}
            </button>
          ))}
          <button className="ch-action" onClick={() => setModal({ type: 'new' })}>
            + New chain
          </button>
        </div>
        <div className="ch-actions">
          <button className="ch-action" disabled={!past.length} onClick={() => history(true)}>
            ↶ Undo
          </button>
          <button className="ch-action" disabled={!future.length} onClick={() => history(false)}>
            ↷ Redo
          </button>
        </div>
      </section>
      <div className="ch-layout">
        <section className="ch-board" aria-label="Chain steps" id="ch-steps">
          <div className="ch-line">
            <h2>Workflow</h2>
            <span className={problems ? 'ch-error' : 'ch-live'} role="status">
              {problems ? `${problems} incomplete` : `${links} ${links === 1 ? 'link' : 'links'}`}
            </span>
          </div>
          <Flow steps={steps} runs={runs} index={index} select={select} />
          <button
            className="hub-secondary ch-add"
            disabled={steps.length >= CHAIN_LIMIT}
            onClick={() => setModal({ type: 'add' })}
          >
            {steps.length >= CHAIN_LIMIT ? `${CHAIN_LIMIT} steps reached` : '+ Add step'}
          </button>
          <p className="ch-note">
            {current?.hint ??
              'Use the source menu on compatible inputs to connect earlier results. Links use full precision.'}
          </p>
          {!!problems && <p className="ch-error">Fix incomplete steps to save, export or print.</p>}
        </section>
        <section className="ch-editor" id="ch-editor" ref={editor} tabIndex={-1} aria-label="Selected step">
          <a href="#ch-steps" className="ch-back ch-action">
            ↑ Back to workflow
          </a>
          <Editor
            steps={steps}
            runs={runs}
            index={index}
            select={select}
            change={setInput}
            remove={() => {
              change({ steps: removeChainStep(steps, index), index: Math.max(0, index - 1) });
              focusEditor();
            }}
          />
        </section>
      </div>
      {!problems && (
        <Study
          steps={steps}
          runs={runs}
          apply={(next, i) => {
            change({ steps: next, index: i });
            focusEditor();
          }}
        />
      )}
      <details className="ch-help">
        <summary>How links and saved chains work</summary>
        <p>
          Choose a step, then choose a source above an input. Compatible numeric results share a quantity kind
          and have known units. The chain converts units before calculating. Check that the result represents
          the right physical quantity in your model.
        </p>
        <p>
          Choose Manual input to keep the current value and disconnect. Changing a calculator mode removes
          hidden inputs. If an output disappears, reconnect it or undo the change. An error pauses only
          dependent steps.
        </p>
        <p>
          Save locally keeps one copy in this browser. JSON files store active inputs, references and
          calculator versions. Opening a file recalculates the results. Save or export before leaving this
          page.
        </p>
      </details>
      <dialog ref={dialog} aria-labelledby="ch-dialog-title" onClose={() => setModal(null)}>
        {modal && (
          <>
            <div className="ch-line">
              <h2 id="ch-dialog-title">
                {
                  {
                    new: 'Start a new chain',
                    add: 'Add a step',
                    overwrite: 'Replace saved chain?',
                    restore: 'Restore saved chain?',
                    import: 'Import chain?',
                  }[modal.type]
                }
              </h2>
              <button className="hub-icon-button" aria-label="Close dialog" onClick={close}>
                <ToolIcon name="close" />
              </button>
            </div>
            {'steps' in modal ? (
              <>
                <p>
                  Recalculated {modal.steps.length} steps. This will replace the current chain. You can undo
                  it.
                </p>
                <ol>
                  {modal.steps.map(({ slug }, i) => (
                    <li key={i}>{title(slug)}</li>
                  ))}
                </ol>
                <button
                  className="hub-primary"
                  onClick={() => {
                    change(
                      { steps: modal.steps, index: modal.steps.length - 1 },
                      'Chain loaded. All steps recalculated.',
                    );
                    close();
                  }}
                >
                  Load chain
                </button>
              </>
            ) : modal.type === 'overwrite' ? (
              <>
                <p>This will overwrite the one chain saved in this browser.</p>
                <button className="hub-primary" onClick={() => save(true)}>
                  Replace saved chain
                </button>
              </>
            ) : (
              <Picker runs={modal.type === 'add' ? runs : []} add={add} />
            )}
          </>
        )}
      </dialog>
      <PrintChain steps={steps} runs={runs} />
    </div>
  );
}
