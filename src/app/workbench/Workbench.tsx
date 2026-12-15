'use client';

import { useEffect, useState, useRef } from 'react';
import { countAction } from '@/lib/pilotCounts';
import PilotCounts from '@/components/reviews/PilotCounts';
import Link from 'next/link';
import {
  convertDesignValue,
  defaultDesignInputs,
  designFields,
  createDesignEvaluator,
  type DesignField,
  type DesignInputs,
  type DesignTemplate,
} from '@/lib/designEngine';
import {
  createRevision,
  listReviews,
  MAX_REVIEW_BYTES,
  redactReview,
  replay,
  saveReview,
  seal,
  type Attribution,
  type Case,
  type LocalReview,
  type ReviewContent,
  type Transfer,
} from '@/lib/designReview';
import { readWorkspace } from '@/lib/workspace';
import Decision, { fmt } from './Decision';
import Handoff from './Handoff';

type Side = 'baseline' | 'candidate';
type EditCase = Omit<Case, 'result'> & { inputs: DesignInputs; raw: Record<string, string> };
type Draft = Omit<ReviewContent, Side> & Record<Side, EditCase>;
const names = { rack: 'Rack cooling', drive: 'Gear and shaft' };
const scenarios: Record<DesignTemplate, [string, DesignInputs][]> = {
  rack: [
    ['90 kW', { powerKw: 90 }],
    ['More flow', { powerKw: 90, flowKgS: 1.9 }],
    ['Both upgrades', { powerKw: 90, flowKgS: 1.9, airKw: 24 }],
    ['80 kW', { powerKw: 80 }],
    ['78 kW', { powerKw: 78 }],
  ],
  drive: [
    ['60 teeth', { teeth2: 60 }],
    ['50 teeth', { teeth2: 50 }],
    ['Larger shaft', { teeth2: 60, diameterMm: 36 }],
  ],
};

function fresh(template: DesignTemplate): Draft {
  const baseline = { inputs: defaultDesignInputs(template), units: {}, sources: {}, raw: {} };
  return {
    template,
    baseline,
    candidate: { ...baseline, inputs: { ...baseline.inputs, ...scenarios[template][0][1] } },
    title: names[template] + ' review',
    decision: 'draft',
    rationale: '',
    reviewer: '',
    issues: '',
    alternative: '',
  };
}

function fromFile({ revision: r }: Transfer): Draft {
  const unpack = (c: Case) => ({
    inputs: c.result.inputs,
    units: c.units,
    sources: r.redacted
      ? Object.fromEntries(
          designFields[r.template].map((f) => [
            f.id,
            { source: 'Withheld in imported file', owner: '', date: '' },
          ]),
        )
      : c.sources,
    raw: {},
  });
  const { template, title, decision, rationale, reviewer, issues, alternative } = r;
  return {
    template,
    title,
    decision,
    rationale,
    reviewer,
    issues,
    alternative,
    baseline: unpack(r.baseline),
    candidate: unpack(r.candidate),
  };
}

function displayed(c: EditCase, f: DesignField) {
  if (Object.hasOwn(c.raw, f.id)) return c.raw[f.id];
  try {
    const value = convertDesignValue(c.inputs[f.id], f.quantityKind, f.unit, c.units[f.id] || f.unit);
    return String(value);
  } catch {
    return '';
  }
}

function run(
  template: DesignTemplate,
  c: EditCase,
  evaluateDesign: ReturnType<typeof createDesignEvaluator>,
): Case {
  return { result: evaluateDesign(template, c.inputs), units: c.units, sources: c.sources };
}

function explain(e: unknown) {
  return e instanceof DOMException
    ? 'Browser storage or cryptography unavailable. Keep your draft open and try exporting a file.'
    : e instanceof Error
      ? e.message
      : 'Could not process this review. Your local records are unchanged.';
}

export default function Workbench() {
  const [draft, setDraft] = useState(() => fresh('rack'));
  const [side, setSide] = useState<Side>('candidate');
  const [undo, setUndo] = useState<Draft[]>([]);
  const [selected, setSelected] = useState<LocalReview>();
  const [dirty, setDirty] = useState(false);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [project, setProject] = useState('');
  const [records, setRecords] = useState<LocalReview[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [present, setPresent] = useState(false);
  const [preview, setPreview] = useState<{ file: Transfer; original?: Transfer; importing: boolean }>();
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const { template } = draft;
  const active = draft[side];
  const [evaluators] = useState(() => [createDesignEvaluator(), createDesignEvaluator()]);
  const baseline = run(template, draft.baseline, evaluators[0]);
  const candidate = run(template, draft.candidate, evaluators[1]);
  const blocked = [baseline, candidate].some((c) => c.result.status === 'invalid');
  const unchanged = selected && !dirty;
  const canSave =
    !blocked &&
    !busy &&
    !!draft.title.trim() &&
    (draft.decision === 'draft' || !!(draft.reviewer.trim() && draft.rationale.trim()));
  const fields = designFields[template];
  function load(item: LocalReview) {
    setDraft(fromFile(item.file));
    setSelected(item);
    setDirty(false);
    setUndo([]);
    setSide('candidate');
    setProject(item.projectId);
    setPreview(undefined);
    setError('');
    setNotice('Replayed both cases · ' + item.file.revision.id.slice(0, 8));
  }
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(location.search);
    if (params.get('template') === 'drive') setDraft(fresh('drive'));
    try {
      const doc = readWorkspace();
      setProjects(doc.projects.map(({ id, name }) => ({ id, name })));
      setProject(doc.projects.find((p) => p.id === params.get('project'))?.id || doc.activeProjectId);
    } catch {
      setError('Workspace unavailable. You can still compare cases and export files.');
    }
    async function refresh(initial: boolean) {
      try {
        const data = await listReviews(localStorage);
        if (cancelled) return;
        setRecords(data.records);
        if (initial && params.has('review')) {
          const item = data.records.find((r) => r.key === params.get('review'));
          if (item) {
            load(item);
            countAction('replays');
          } else setError('This local revision is unavailable. Import its JSON file to replay it.');
        }
        if (data.unreadable)
          setError(data.unreadable + ' saved review(s) could not be verified. Original records were preserved.');
      } catch {
        if (!cancelled) setError('Cannot read browser storage. Use JSON to take this design with you.');
      }
    }
    refresh(true);
    const update = () => void refresh(false);
    window.addEventListener('storage', update);
    return () => {
      cancelled = true;
      window.removeEventListener('storage', update);
    };
  }, []);
  function edit(patch: Partial<Draft>, governed = true) {
    setUndo((prev) => [...prev.slice(-49), draft]);
    setDraft({ ...draft, ...patch, ...(governed ? { decision: 'draft' as const, reviewer: '' } : {}) });
    setNotice('');
    setDirty(true);
    setError('');
  }
  function changeCase(c: EditCase) {
    edit({ [side]: c });
  }
  function source(id: string, patch: Partial<Attribution>) {
    const a = active.sources[id] || { owner: '', date: '', source: '' };
    changeCase({ ...active, sources: { ...active.sources, [id]: { ...a, ...patch } } });
  }
  function changeValue(f: DesignField, value: string) {
    let number = NaN;
    try {
      if (value.trim())
        number = convertDesignValue(Number(value), f.quantityKind, active.units[f.id] || f.unit, f.unit);
    } catch {
      /* engine reports missing value */
    }
    changeCase({ ...active, raw: { ...active.raw, [f.id]: value }, inputs: { ...active.inputs, [f.id]: number } });
  }
  function chooseScenario(values: DesignInputs) {
    const example = fresh(template).candidate;
    setSide('candidate');
    edit({ candidate: { ...example, inputs: { ...defaultDesignInputs(template), ...values } } });
  }
  function switchDesign(t: DesignTemplate) {
    if (dirty && !window.confirm('Replace your unsaved draft with the example?')) return;
    setDraft(fresh(t));
    setUndo([]);
    setSelected(undefined);
    setDirty(false);
    setSide('candidate');
    setNotice('');
    setError('');
  }
  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try {
      await action();
    } catch (e) {
      setNotice(explain(e));
    } finally {
      setBusy(false);
    }
  }
  async function snapshot() {
    if (selected && !dirty) return selected.file;
    const revision = createRevision({ ...draft, baseline, candidate }, selected?.file.revision.id);
    return replay(JSON.stringify(await seal(revision)));
  }
  async function save(file: Transfer) {
    const record = await saveReview(localStorage, file, project);
    countAction(preview?.importing ? 'replays' : 'comparisons');
    setRecords((prev) => [record, ...prev.filter((i) => i.key !== record.key)]);
    load(record);
    setNotice('Saved locally · ' + file.revision.id.slice(0, 8) + ' · Both cases replayed');
    window.scrollTo(0, 0);
  }
  function transfer(file: Transfer, importing: boolean) {
    setPreview({ file, importing, original: !importing && !file.revision.redacted ? file : undefined });
    window.scrollTo(0, 0);
  }
  function importFile(file: File) {
    void perform(async () => {
      if (file.size > MAX_REVIEW_BYTES) throw new Error('Review exceeds 256 KB. Import a single revision.');
      transfer(await replay(await file.text()), true);
    });
  }
  const activeResult = side === 'baseline' ? baseline.result : candidate.result;
  return (
    <div className="wb">
      <div className="hub-wrap">
        {preview ? (
          <Handoff
            file={preview.file}
            importing={preview.importing}
            busy={busy}
            message={notice}
            onClose={() => {
              setPreview(undefined);
              setNotice('');
            }}
            onImport={() => {
              if (!dirty || window.confirm('Open the imported copy and replace your unsaved draft?'))
                void perform(() => save(preview.file));
            }}
            onRedact={
              !preview.original
                ? undefined
                : (checked) =>
                    void perform(async () => {
                      const original = preview.original!;
                      setPreview({
                        ...preview,
                        file: checked ? await seal(redactReview(original.revision)) : original,
                      });
                    })
            }
          />
        ) : (
          <>
            <div className="wb-row wb-title">
              <div>
                <div className="wb-kicker">
                  Design workbench / {unchanged ? selected.file.revision.id.slice(0, 8) : 'New draft'}
                </div>
                <h1>{template === 'rack' ? 'Rack cooling review' : 'Gear and shaft review'}</h1>
              </div>
              <div className="wb-tools">
                {!present && (
                  <a className="wb-jump" href="#save">
                    Save &amp; history ↓
                  </a>
                )}
                {!present && (
                  <button className="wb-btn" disabled={busy} onClick={() => fileInput.current?.click()}>
                    Import JSON
                  </button>
                )}
                <input
                  ref={fileInput}
                  hidden
                  type="file"
                  accept=".json,application/json"
                  aria-label="Import review file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) importFile(file);
                  }}
                />
                <button className="wb-btn" onClick={() => setPresent(!present)}>
                  {present ? 'Return to editing' : 'Present'}
                </button>
                <button
                  className="wb-btn primary"
                  disabled={!canSave}
                  onClick={() => perform(async () => transfer(await snapshot(), false))}
                >
                  Export review ↗
                </button>
              </div>
            </div>
            {error && (
              <p role="alert" className="wb-disclose">
                {error} <Link href="/workspace">Workspace recovery ↗</Link>
              </p>
            )}
            {notice && (
              <p role="status" className="wb-disclose">
                {notice}
              </p>
            )}
            {!present && (
              <div className="wb-row wb-examples">
                <div className="wb-switch">
                  {(['rack', 'drive'] as const).map((t) => (
                    <button
                      key={t}
                      aria-pressed={template === t}
                      onClick={() => {
                        if (template !== t) switchDesign(t);
                      }}
                    >
                      {names[t]}
                    </button>
                  ))}
                </div>
                <div className="wb-tools">
                  {template === 'rack' && <Link className="wb-link" href="/capacity">Plan a row ↗</Link>}
                  <span className="wb-meta">Example proposals</span>
                  {scenarios[template].map(([label, values]) => {
                    const inputs = { ...defaultDesignInputs(template), ...values };
                    return (
                      <button
                        key={label}
                        className="wb-chip"
                        aria-pressed={fields.every((f) => inputs[f.id] === draft.candidate.inputs[f.id])}
                        onClick={() => chooseScenario(values)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className={present ? 'wb-present' : 'wb-grid'}>
              {!present && (
                <aside>
                  <section className="wb-card wb-editor">
                    <div className="wb-row">
                      <h2>Design inputs</h2>
                      <button
                        className="wb-link"
                        disabled={!undo.length || busy}
                        onClick={() => {
                          setDraft({ ...undo[undo.length - 1], decision: 'draft', reviewer: '' });
                          setUndo(undo.slice(0, -1));
                          setDirty(true);
                          setNotice('');
                        }}
                      >
                        ↶ Undo
                      </button>
                    </div>
                    <div className="wb-switch">
                      {(['baseline', 'candidate'] as const).map((k) => (
                        <button key={k} aria-pressed={side === k} onClick={() => setSide(k)}>
                          {k === 'baseline' ? 'Baseline' : 'Proposal'}
                        </button>
                      ))}
                    </div>
                    {fields.map((f) => {
                      const unit = active.units[f.id] || f.unit;
                      const attr = active.sources[f.id];
                      const changed = draft.baseline.inputs[f.id] !== draft.candidate.inputs[f.id];
                      const issue = activeResult.errors[f.id];
                      return (
                        <div className="wb-field" key={f.id}>
                          <div className="wb-row">
                            <label htmlFor={'input-' + f.id}>{f.label}</label>
                            {changed && (
                              <span className="wb-meta">
                                {side === 'candidate' ? 'Base ' : 'Proposed '}
                                {fmt(draft[side === 'candidate' ? 'baseline' : 'candidate'].inputs[f.id])} {f.unit}
                              </span>
                            )}
                          </div>
                          <div className="wb-value">
                            <input
                              type="number"
                              step="any"
                              id={'input-' + f.id}
                              value={displayed(active, f)}
                              aria-invalid={!!issue}
                              aria-describedby={issue ? 'error-' + f.id : undefined}
                              onChange={(e) => changeValue(f, e.target.value)}
                            />
                            {f.units.length > 1 ? (
                              <select
                                aria-label={f.label + ' unit'}
                                value={unit}
                                onChange={(e) => {
                                  const raw = { ...active.raw };
                                  delete raw[f.id];
                                  changeCase({
                                    ...active,
                                    raw,
                                    units: { ...active.units, [f.id]: e.target.value },
                                  });
                                }}
                              >
                                {f.units.map((u) => (
                                  <option key={u}>{u}</option>
                                ))}
                              </select>
                            ) : (
                              <span>{unit}</span>
                            )}
                          </div>
                          {issue && (
                            <p className="wb-error" id={'error-' + f.id}>
                              {issue}
                            </p>
                          )}
                          <details>
                            <summary>Source · {attr?.source || f.source}</summary>
                            <p>{f.help}</p>
                            <label>
                              Source or reference
                              <input
                                maxLength={300}
                                value={attr?.source || ''}
                                placeholder={f.source}
                                onChange={(e) => source(f.id, { source: e.target.value })}
                              />
                            </label>
                            <label>
                              Owner
                              <input
                                maxLength={120}
                                value={attr?.owner || ''}
                                onChange={(e) => source(f.id, { owner: e.target.value })}
                              />
                            </label>
                            <label>
                              Observed on
                              <input
                                type="date"
                                value={attr?.date || ''}
                                onChange={(e) => source(f.id, { date: e.target.value })}
                              />
                            </label>
                          </details>
                        </div>
                      );
                    })}
                    <button
                      className="wb-btn"
                      onClick={() => {
                        edit({ baseline: draft.candidate });
                        setSide('candidate');
                      }}
                      disabled={candidate.result.status === 'invalid'}
                    >
                      Use proposal as baseline
                    </button>
                  </section>
                </aside>
              )}
              <Decision baseline={baseline} candidate={candidate} />
            </div>
            {!present && (
              <section className="wb-card wb-save" id="save">
                <div className="wb-row">
                  <h2>Review record</h2>
                  <Link href="/workspace">My workspace ↗</Link>
                </div>
                {selected && (
                  <p>
                    {dirty ? 'New draft based on ' : 'Viewing '}
                    {selected.file.revision.id} · {selected.file.revision.decision}. Earlier revisions stay intact.
                  </p>
                )}
                <div className="wb-pair">
                  <label>
                    Design name
                    <input value={draft.title} maxLength={100} onChange={(e) => edit({ title: e.target.value })} />
                  </label>
                  <label>
                    Local project
                    <select
                      value={project}
                      onChange={(e) => {
                        setProject(e.target.value);
                        edit({});
                      }}
                    >
                      <option value="">Unfiled</option>
                      {projects.map((p) => (
                        <option value={p.id} key={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Decision rationale
                    <textarea
                      value={draft.rationale}
                      maxLength={1200}
                      onChange={(e) => edit({ rationale: e.target.value })}
                    />
                  </label>
                  <label>
                    Alternative considered
                    <textarea
                      value={draft.alternative}
                      maxLength={1200}
                      onChange={(e) => edit({ alternative: e.target.value })}
                    />
                  </label>
                  <label>
                    Open issues
                    <input
                      value={draft.issues}
                      maxLength={1200}
                      onChange={(e) => edit({ issues: e.target.value })}
                    />
                  </label>
                  <label>
                    Reviewer name
                    <input
                      value={draft.reviewer}
                      maxLength={120}
                      onChange={(e) => edit({ reviewer: e.target.value }, false)}
                    />
                  </label>
                </div>
                <div className="wb-row">
                  <label>
                    Review decision
                    <select
                      value={draft.decision}
                      onChange={(e) => edit({ decision: e.target.value as Draft['decision'] }, false)}
                    >
                      <option value="draft">Draft</option>
                      <option value="request changes">Request changes</option>
                      <option value="reviewed">Reviewed</option>
                    </select>
                  </label>
                  <button
                    className="wb-btn primary"
                    disabled={!canSave}
                    onClick={() =>
                      perform(async () =>
                        save(
                          unchanged
                            ? await seal(
                                createRevision(
                                  { ...draft, baseline, candidate, decision: 'draft', reviewer: '' },
                                  selected.file.revision.id,
                                ),
                              )
                            : await snapshot(),
                        ),
                      )
                    }
                  >
                    {unchanged ? 'Fork as new draft' : 'Save revision'}
                  </button>
                </div>
                {!canSave && !busy && (
                  <p className="wb-error">
                    {blocked
                      ? 'Resolve invalid inputs before saving.'
                      : 'Enter a title. Non-draft reviews also need a rationale and reviewer.'}
                  </p>
                )}
                <p>
                  Names are self-reported. Editing governed evidence resets the decision. Reviews stay in this
                  browser, separate from project sync. Export JSON to share or back up.
                </p>
                <PilotCounts />
                <h3>Revision history · {records.length}</h3>
                {!records.length && <p>No saved revisions on this device.</p>}
                {records.map((item) => (
                  <button
                    className="wb-history"
                    key={item.key}
                    onClick={() => {
                      if (dirty && !window.confirm('Replace your unsaved draft with this revision?')) return;
                      load(item);
                      countAction('replays');
                      window.scrollTo(0, 0);
                    }}
                  >
                    <b>
                      {item.file.revision.title} · {item.file.revision.decision}
                    </b>
                    <span>
                      {item.file.revision.createdAt.slice(0, 10)} · {item.file.revision.id.slice(0, 8)} · Open ↗
                    </span>
                  </button>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
