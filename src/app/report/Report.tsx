'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { encodeProjectBundle, importProjectBundle } from '@/lib/projectBundle';
import { readReportFile, MAX_DECISION_BYTES, type DecisionRecord } from '@/lib/decisionReport';
import { listReviews } from '@/lib/designReview';
import { listSavedPlans } from '@/lib/savedPlans';
import { readWorkspace, safeFileName, type WorkspaceProject } from '@/lib/workspace';
import { checksCsv, formulaEvidence, reportItems, selectedCases } from '@/lib/projectReport';
import ToolIcon from '@/components/ui/ToolIcon';
import Decision from './Decision';
import { Summary, Records, Evidence } from './Sections';

export type LoadedReport = {
  project: WorkspaceProject;
  records: ReturnType<typeof reportItems>;
  evidence: ReturnType<typeof formulaEvidence>[];
  reviewKeys: string[];
  source: 'Local project' | 'Example project' | 'Bundle preview' | 'Decision preview';
  decision?: DecisionRecord;
  planTexts: string[];
  partial: boolean;
  getBundle: () => Promise<string>;
  text?: string;
  note: string;
};

const examples = [
  { key: 'hall', label: 'Compute hall', file: 'compute-hall' },
  { key: 'rover', label: 'Rover field trial', file: 'rover-field-trial' },
];

const recoveryNotice =
  'Some browser records could not be verified when this report was prepared. Only readable plans and reviews are included.';

async function fromBundle(file: string, source: LoadedReport['source']): Promise<LoadedReport> {
  const {
    text,
    bundle: { project, plans, manifest },
    decision,
    records,
  } = await readReportFile(file);
  const skipped = manifest.omitted + (manifest.omittedPlans ?? 0);
  const partial = decision?.partial ?? false;
  return {
    project,
    records,
    decision,
    partial,
    planTexts: plans.map((plan) => plan.text),
    evidence: project.entries.map(formulaEvidence),
    reviewKeys: [],
    source: decision ? 'Decision preview' : source,
    text,
    getBundle: async () => text,
    note: [
      skipped ? 'The sender excluded ' + skipped + ' records. This report covers included records only.' : '',
      partial ? recoveryNotice : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}

async function localReport(id: string): Promise<LoadedReport> {
  const project = readWorkspace().projects.find((p) => p.id === id);
  if (!project)
    throw new Error(
      'This project is unavailable in this browser. Open a project bundle or choose a project in Workspace.',
    );
  const [saved, reviews] = await Promise.all([listSavedPlans(localStorage, id), listReviews(localStorage)]);
  const localReviews = reviews.records.filter((r) => r.projectId === id);
  const issue = saved.recovery.length > 0 || reviews.unreadable > 0;
  return {
    project,
    records: reportItems(
      saved.records.map((r) => r.snapshot),
      localReviews.map((r) => r.file),
    ),
    evidence: project.entries.map(formulaEvidence),
    reviewKeys: [...saved.records.map(() => ''), ...localReviews.map((r) => r.key)],
    source: 'Local project',
    planTexts: saved.records.map((r) => r.snapshot.text),
    partial: issue,
    // Export the same verified snapshot shown above even if another tab edits the project.
    getBundle: () => encodeProjectBundle(project, localReviews, 0, false, saved.records),
    note: issue ? recoveryNotice + ' Check recovery in Workspace.' : '',
  };
}

function download(text: string, name: string, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}

function ReportBody({ data, onError }: { data: LoadedReport; onError: (s: string) => void }) {
  const { project, records, source, text } = data;
  const router = useRouter();
  const [choices, setChoices] = useState<number[]>(data.decision?.choices ?? []);
  const [filter, setFilter] = useState(false);
  const [saving, setSaving] = useState(false);
  const selection = selectedCases(records, choices);
  const attention = selection.filter((r) => r.scenario.status !== 'pass');
  const changed = selection.some((r) => r.index !== 0);
  const name = safeFileName(project.name);
  async function save() {
    if (!text) return;
    setSaving(true);
    try {
      const next = await importProjectBundle(localStorage, readWorkspace(), text);
      router.push('/workspace?project=' + encodeURIComponent(next.activeProjectId) + '#saved-plans');
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not store the project. Check browser storage.');
      setSaving(false);
    }
  }
  return (
    <>
      <div className="report-heading">
        <div>
          <div className="report-kicker">{source} · Design report</div>
          <h1>{project.name || 'Untitled project'}</h1>
        </div>
        <div className="report-actions no-print">
          {text && (
            <button
              className="hub-secondary"
              onClick={() => download(text, name + '.json', 'application/json')}
            >
              Original bundle ↓
            </button>
          )}
          {records.length > 0 && (
            <button
              className="hub-secondary"
              onClick={() =>
                download(
                  checksCsv(project.name, records, choices),
                  name + '-checks.csv',
                  'text/csv;charset=utf-8',
                )
              }
            >
              Checks CSV ↓
            </button>
          )}
          <button className="hub-secondary" onClick={() => window.print()}>
            Print / PDF
          </button>
          {text ? (
            <button className="hub-primary" disabled={saving} onClick={save}>
              Import as copy <ToolIcon name="arrow" size={15} />
            </button>
          ) : (
            <Link className="hub-primary" href={{ pathname: '/workspace', query: { project: project.id } }}>
              Open Workspace <ToolIcon name="arrow" size={15} />
            </Link>
          )}
        </div>
      </div>
      <p className="report-intro">{project.description}</p>
      {data.note && (
        <p role="status" className="report-warning">
          {data.note}
        </p>
      )}
      {text && (
        <p className="report-hint no-print">
          Preview only. Import creates a new project with the original inputs and all included alternatives.{' '}
          {data.decision && 'Decision notes and selected cases stay in the decision file. '}
          Check who sent a bundle before importing.
        </p>
      )}
      {records.length > 0 && <Summary selection={selection} attention={attention} />}
      <Decision
        data={data}
        selection={selection}
        onRestore={(indices) => {
          setChoices(indices);
          setFilter(false);
        }}
        onDownload={(contents) => download(contents, name + '-decision.json', 'application/json')}
      />
      {records.length > 0 ? (
        <>
          <div className="report-line">
            <h2>Plans and reviews</h2>
            <div className="report-actions no-print">
              {changed && (
                <button
                  className="report-action"
                  onClick={() => {
                    setChoices([]);
                    setFilter(false);
                  }}
                >
                  Reset selections
                </button>
              )}
              <button className="hub-secondary" aria-pressed={filter} onClick={() => setFilter(!filter)}>
                Needs attention ({attention.length})
              </button>
            </div>
          </div>
          <p className="report-hint no-print">
            Each record is checked independently. Switch cases to recalculate this report. The selected cases
            appear in print and CSV. Original records stay unchanged.
          </p>
          <Records
            data={data}
            selection={selection}
            filter={filter}
            select={(row, index) => {
              setChoices(records.map((_, i) => (i === row ? index : (choices[i] ?? 0))));
              setFilter(false);
            }}
          />
        </>
      ) : (
        <p className="report-warning">
          No designs to check. Use Save to project in a planner or save a workbench review.
        </p>
      )}
      <Evidence data={data} />
      <section className="report-foot">
        <strong>Scope and assumptions</strong>
        <p>
          Margins use each model’s own units. Positive means spare capacity, zero means at the limit and
          negative means a shortfall. Decisions use unrounded values. A passing case does not establish that
          separate cases work together.
        </p>
        <p>
          Review the original assumptions and equipment data independently. A checksum can detect changes to a
          file but cannot identify its author.
        </p>
        <p>
          Project {project.id} · Last edited {project.updatedAt.slice(0, 10)} · {project.status ?? 'draft'}
        </p>
      </section>
    </>
  );
}

export default function Report() {
  const [data, setData] = useState<LoadedReport>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [key, setKey] = useState(0);
  const [example, setExample] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const open = useCallback(async (load: () => Promise<LoadedReport>, active = '') => {
    const n = ++request.current;
    setBusy(true);
    setError('');
    try {
      const next = await load();
      if (n === request.current) {
        if (next.source !== 'Local project') {
          const url = new URL(window.location.href);
          url.search = '';
          if (active && active !== 'hall') url.searchParams.set('example', active);
          window.history.replaceState(window.history.state, '', url);
        }
        setData(next);
        setExample(active);
        setKey(n);
      }
    } catch (err) {
      if (n === request.current) setError(err instanceof Error ? err.message : 'Could not open this report.');
    } finally {
      if (n === request.current) setBusy(false);
    }
  }, []);
  const showExample = useCallback(
    (sample: (typeof examples)[number]) => {
      return open(async () => {
        const base = window.location.pathname.replace(/\/report\/?$/, '');
        const response = await fetch(base + '/examples/' + sample.file + '.json');
        if (!response.ok) throw new Error('Could not load the example project. Try again when online.');
        return fromBundle(await response.text(), 'Example project');
      }, sample.key);
    },
    [open],
  );
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('project');
    if (id !== null) void open(() => localReport(id));
    else void showExample(examples.find((ex) => ex.key === params.get('example')) ?? examples[0]);
  }, [open, showExample]);
  return (
    <div className="hub-wrap project-report">
      <nav className="report-nav no-print" aria-label="Report sources">
        <Link href="/workspace">Workspace</Link>
        {examples.map((sample) => (
          <button
            key={sample.key}
            aria-pressed={example === sample.key}
            onClick={() => void showExample(sample)}
          >
            {sample.label}
          </button>
        ))}
        <input
          ref={picker}
          hidden
          type="file"
          aria-label="Choose report bundle"
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file)
              void open(async () => {
                if (file.size > MAX_DECISION_BYTES)
                  throw new Error('Choose a project bundle up to 2 MB or a decision file up to 4.2 MB.');
                return fromBundle(await file.text(), 'Bundle preview');
              });
          }}
        />
        <button className="report-file" onClick={() => picker.current?.click()}>
          Open bundle or decision
        </button>
      </nav>
      {error && (
        <p className="report-warning" role="alert">
          {error} {data && 'The displayed report has not changed.'}
        </p>
      )}
      {busy && <p role="status">Rechecking project inputs…</p>}
      {data && <ReportBody key={key} data={data} onError={setError} />}
    </div>
  );
}
