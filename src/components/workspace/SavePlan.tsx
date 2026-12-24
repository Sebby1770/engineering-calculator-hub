'use client';

import LaunchLab from '@/components/lab/LaunchLab';
import { readDesign } from '@/lib/labTransfer';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { loadSavedPlan, savePlan, type PlanKind } from '@/lib/savedPlans';
import { readWorkspace, type WorkspaceProject } from '@/lib/workspace';

type Props = {
  kind: PlanKind;
  title: string;
  encode: () => string;
  onOpen: (text: string) => void;
  disabled?: boolean;
  saveOnly?: boolean;
};

function message(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError') {
    return 'Browser storage is full. Export your plan as JSON or free space in Workspace before saving.';
  }
  if (error instanceof DOMException || error instanceof SyntaxError) {
    return 'Check available browser storage and open Workspace for recovery. Your saved plans are unchanged.';
  }
  return error instanceof Error ? error.message : 'Could not access this plan. Check your local workspace.';
}

const field = 'mt-1 w-full rounded-md border border-[var(--hub-line)] bg-[var(--hub-tint)] p-2 text-base font-normal sm:text-sm';

export default function SavePlan({ kind, title, encode, onOpen, disabled, saveOnly }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const openCopy = useRef(onOpen);
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');

  // An inline onOpen can change on every edit. Only a new planner mount should restore the copy.
  useEffect(() => { openCopy.current = onOpen; }, [onOpen]);
  useEffect(() => {
    if (saveOnly) return;
    const params = new URLSearchParams(window.location.search);
    const transfer = params.get('lab');
    if(transfer !== null) {
      try {
        const source = readDesign(sessionStorage,transfer);
        if(source.kind !== kind || source.caseIndex !== 0) throw new Error('Check the design type and reopen it from the lab.');
        openCopy.current(source.text);
        setNotice('Opened a copy from Design Lab.');
      } catch (error) {
        setError(message(error));
      }
      return;
    }
    const id = params.get('savedPlan');
    if (id === null) return;
    let active = true;
    async function restore(id: string) {
      setBusy(true);
      try {
        const project = params.get('project');
        if (!project || !id) throw new Error('Incomplete plan link. Open the snapshot from Workspace.');
        const saved = await loadSavedPlan(localStorage, project, id, kind);
        if (!active) return;
        openCopy.current(saved.text);
        setProjectId(project);
        setNotice('Opened a copy of “' + saved.title + '”.');
      } catch (error) {
        if (active) setError(message(error));
      } finally {
        if (active) setBusy(false);
      }
    }
    void restore(id);
    return () => { active = false; };
  }, [kind, saveOnly]);

  function choose() {
    try {
      const workspace = readWorkspace();
      const target = projectId || new URLSearchParams(window.location.search).get('project');
      setProjects(workspace.projects);
      setProjectId(workspace.projects.find((p) => p.id === target)?.id ?? workspace.activeProjectId);
      setName(title.slice(0, 120));
      setSaveError('');
      dialog.current?.showModal();
    } catch (error) {
      setError(message(error));
    }
  }

  async function save() {
    setBusy(true);
    setSaveError('');
    try {
      const { project } = await savePlan(localStorage, projectId, kind, name, encode());
      setError('');
      setNotice('Saved a snapshot to “' + (project.name || 'Untitled project') + '”.');
      dialog.current?.close();
    } catch (error) {
      setSaveError(message(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!saveOnly && <LaunchLab kind={kind} encode={encode} disabled={busy || disabled} />}
      <button type="button" className="hub-secondary disabled:opacity-50" disabled={busy || disabled} onClick={choose}>
        Save to project
      </button>
      <dialog ref={dialog} aria-label="Save to project" onCancel={(event) => { if (busy) event.preventDefault(); }}
        className="m-auto w-[min(25rem,92vw)] rounded-xl border border-[var(--hub-line)] bg-[var(--hub-panel)] p-5 text-[var(--hub-ink)] shadow-xl backdrop:bg-slate-950/50">
        <form className="space-y-4 text-left text-sm" onSubmit={(event) => { event.preventDefault(); void save(); }}>
          <h2 className="text-lg font-semibold">Save a plan snapshot</h2>
          <label className="block font-semibold">
            Workspace project
            <select className={field} value={projectId} disabled={busy} onChange={(e) => setProjectId(e.target.value)}>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name || 'Untitled project'}</option>)}
            </select>
          </label>
          <label className="block font-semibold">
            Snapshot name
            <input className={field} value={name} required maxLength={120} disabled={busy} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="text-[var(--hub-muted)]">
            Keep these inputs and comparisons in this browser. Edits open in a copy. Export a project bundle to move snapshots to another device.
          </p>
          {saveError && <div className="text-red-700 dark:text-red-300" role="alert">{saveError}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="hub-primary disabled:opacity-50" disabled={busy || disabled || !name.trim()}>
              {busy ? 'Saving…' : 'Save snapshot'}
            </button>
            <button type="button" className="hub-secondary" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          </div>
        </form>
      </dialog>
      {(notice || error) && (
        <div className="order-last col-span-full basis-full break-words text-sm [overflow-wrap:anywhere]" role={error ? 'alert' : 'status'}>
          {error || notice}{' '}
          <Link className="font-semibold text-[var(--hub-blue)] underline"
            href={projectId ? { pathname: '/workspace', query: { project: projectId }, hash: 'saved-plans' } : '/workspace'}>
            Open Workspace
          </Link>
        </div>
      )}
    </>
  );
}
