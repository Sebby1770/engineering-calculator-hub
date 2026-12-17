'use client';

import { countAction } from '@/lib/pilotCounts';
import { BUNDLE_FORMAT, PLAN_BUNDLE_FORMAT } from '@/lib/projectBundle';
import { projectPlanKeys } from '@/lib/savedPlans';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import WorkspaceCloudSync from '@/components/workspace/WorkspaceCloudSync';
import ComparisonRecord from '@/components/workspace/ComparisonRecord';
import ReviewProjectPanel from '@/components/reviews/ReviewProjectPanel';
import { getSupabaseBrowser } from '@/lib/supabaseClient';
import {
  addProject,
  createReopenUrl,
  createWorkspaceDocument,
  duplicateProject,
  isWorkflowItemComplete,
  hasRequiredEvidence,
  linkWorkflowEvidence,
  loadWorkspace,
  parseWorkspaceBackup,
  projectDocument,
  reviseProject,
  mergeWorkspaceDocumentsWithResult,
  projectToCsv,
  type WorkspaceRead,
  safeFileName,
  workspaceTemplates,
  WORKSPACE_STORAGE_KEY,
  type ReviewStatus,
  type WorkspaceDocument,
  type WorkspaceProject,
  writeWorkspace,
} from '@/lib/workspace';

const reviewLabels: Record<ReviewStatus, string> = {
  draft: 'Draft',
  'ready-for-review': 'Ready for review',
  reviewed: 'Reviewed',
};

function downloadFile(name: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  countAction('exports');
  URL.revokeObjectURL(url);
}

function formattedDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function statusClasses(status: ReviewStatus) {
  if (status === 'reviewed') return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300';
  if (status === 'ready-for-review') return 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-300';
  return 'border-surface-200 bg-surface-50 text-surface-600 dark:border-surface-700 dark:bg-surface-800 dark:text-surface-300';
}

export default function WorkspaceClient() {
  const [workspace, setWorkspace] = useState<WorkspaceDocument | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');
  const [showTemplates, setShowTemplates] = useState(false);
  const [backupMessage, setBackupMessage] = useState('');
  const [importedBundleId, setImportedBundleId] = useState('');
  const [storage, setStorage] = useState<WorkspaceRead | null>(null);
  const [pendingImport, setPendingImport] = useState<WorkspaceDocument | null>(null);
  const [unsaved, setUnsaved] = useState<WorkspaceDocument | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const refresh = () => {
      const next = loadWorkspace();
      setStorage(next);
      setWorkspace(next.document);
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === WORKSPACE_STORAGE_KEY || event.key === null) refresh();
    };
    // A snapshot link can target an inactive project. Select it once, like a sidebar click.
    const url = new URL(window.location.href);
    const project = url.searchParams.get('project');
    if (project) {
      const current = loadWorkspace().document;
      if (current && project !== current.activeProjectId && current.projects.some(({ id }) => id === project)) {
        if (!writeWorkspace({ ...current, activeProjectId: project }, current)) {
          setBackupMessage('Could not select the linked project. Check local storage.');
        }
      }
      url.searchParams.delete('project');
      window.history.replaceState(window.history.state, '', url);
    }
    refresh();
    window.addEventListener('engcalc:workspace-updated', refresh);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('engcalc:workspace-updated', refresh);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) {
      setIsPro(false);
      return;
    }
    let cancelled = false;
    fetch('/api/me/subscription', {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { active?: boolean } | null) => {
        if (!cancelled) setIsPro(data?.active === true);
      })
      .catch(() => {
        if (!cancelled) setIsPro(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session]);

  const activeProject = useMemo(
    () => workspace?.projects.find((project) => project.id === workspace.activeProjectId) ?? null,
    [workspace],
  );

  const loaded = !!activeProject;
  useEffect(() => {
    if (loaded && window.location.hash === '#saved-plans') document.getElementById('saved-plans')?.scrollIntoView();
  }, [loaded]);

  const totalCalculations = useMemo(
    () => workspace?.projects.reduce((sum, project) => sum + project.entries.length, 0) ?? 0,
    [workspace],
  );

  const visibleProjects = useMemo(() => {
    if (!workspace) return [];
    const query = projectQuery.trim().toLowerCase();
    if (!query) return workspace.projects;
    return workspace.projects.filter((project) =>
      `${project.name} ${project.description}`.toLowerCase().includes(query),
    );
  }, [projectQuery, workspace]);

  const commit = (next: WorkspaceDocument) => {
    if (!workspace || !writeWorkspace(next, workspace)) {
      setUnsaved(next);
      setBackupMessage('The workspace changed elsewhere or storage is full. Save the attempted revision separately before retrying.');
      return false;
    }
    setWorkspace(next);
    return true;
  };

  const updateProject = (projectId: string, updater: (project: WorkspaceProject) => WorkspaceProject) => {
    if (!workspace) return;
    const updatedAt = new Date().toISOString();
    commit({
      ...workspace,
      updatedAt,
      projects: workspace.projects.map((project) =>
        project.id === projectId ? reviseProject(project, updater(project), updatedAt) : project,
      ),
    });
  };

  const createProject = () => {
    if (!workspace) return;
    const next = addProject(workspace);
    if (next.projects.length > workspace.projects.length && commit(next)) countAction('additionalProjects');
  };

  const createTemplateProject = (templateId: string) => {
    if (!workspace) return;
    const template = workspaceTemplates.find((item) => item.id === templateId);
    if (!template) return;
    const next = addProject(workspace, undefined, template);
    if (next.projects.length > workspace.projects.length && commit(next)) countAction('additionalProjects');
    setShowTemplates(false);
  };

  const deleteProject = (projectId: string) => {
    if (!workspace) return;
    const project = workspace.projects.find((item) => item.id === projectId);
    if (!window.confirm(`Delete “${project?.name || 'this project'}” and all of its saved calculations and plan snapshots?`)) {
      return;
    }
    const projects = workspace.projects.filter((project) => project.id !== projectId);
    const activeProjectId = workspace.activeProjectId === projectId ? projects[0]?.id : workspace.activeProjectId;
    const next = projects.length
      ? { ...workspace, projects, activeProjectId, updatedAt: new Date().toISOString() }
      : createWorkspaceDocument();
    if (!commit(next)) return;
    try {
      for (const key of projectPlanKeys(localStorage, projectId)) localStorage.removeItem(key);
    } catch {
      setBackupMessage('Project deleted. Some plan data could not be removed from local storage.');
    }
  };

  const updateProjectStatus = (status: ReviewStatus) => {
    if (!activeProject) return;
    if (status !== 'draft' && !hasRequiredEvidence(activeProject)) {
      setBackupMessage('Link current evidence to every required workflow step before review.');
      return;
    }
    updateProject(activeProject.id, (project) => ({
      ...project,
      status,
      reviewedAt: status === 'reviewed' ? new Date().toISOString() : undefined,
      reviewedBy: status === 'reviewed' ? project.reviewedBy : undefined,
    }));
  };

  const exportBackup = () => {
    if (!workspace) return;
    const date = new Date().toISOString().slice(0, 10);
    downloadFile(`engineering-workspace-backup-${date}.json`, JSON.stringify(workspace, null, 2), 'application/json');
    setBackupMessage('Workspace backup downloaded. Export a bundle to include plans and workbench reviews.');
  };

  const importBackup = async (file: File | undefined) => {
    if (!workspace || !file) return;
    setBackupMessage('');
    setPendingImport(null);
    if (file.size > 10_000_000) {
      setBackupMessage('That backup is larger than the 10 MB import limit.');
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (parsed && typeof parsed === 'object' && 'format' in parsed &&
        (parsed.format === BUNDLE_FORMAT || parsed.format === PLAN_BUNDLE_FORMAT)) {
        throw new Error('This is a project bundle. Use Import bundle under Design reviews.');
      }
      const imported = parseWorkspaceBackup(parsed);
      if (!imported) throw new Error('Cannot import this version or its evidence links. The original workspace is intact.');
      setPendingImport(imported);
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : 'The backup could not be imported.');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const importCopy = () => {
    if (!workspace || !pendingImport) return;
    try {
      const outcome = mergeWorkspaceDocumentsWithResult(workspace, pendingImport);
      if (outcome.importedCount === 0) {
        throw new Error('The workspace already contains the maximum number of projects.');
      }
      if (!commit(outcome.document)) return;
      setPendingImport(null);
      const importedLabel = `${outcome.importedCount} ${outcome.importedCount === 1 ? 'project' : 'projects'} imported as safe copies with review status reset to draft.`;
      setBackupMessage(
        outcome.skippedCount > 0
          ? `${importedLabel} ${outcome.skippedCount} skipped because this device has reached the 100-project limit.`
          : importedLabel,
      );
    } catch (error) {
      setBackupMessage(error instanceof Error ? error.message : 'The backup could not be imported.');
    }
  };

  if (storage?.message && !storage.document) {
    return (
      <section className="mx-auto max-w-2xl space-y-5 px-5 py-16">
        <h1 className="font-display text-3xl font-bold">Workspace recovery</h1>
        <p role="alert">{storage.message}</p>
        {storage.recovery !== undefined && (
          <button type="button" className="rounded-lg bg-brand-700 px-4 py-2 text-white" onClick={() => downloadFile('workspace-recovery.json', storage.recovery!, 'application/json')}>Download original data</button>
        )}
        <button type="button" className="ml-3 underline" onClick={() => window.location.reload()}>Retry</button>
      </section>
    );
  }

  if (!workspace || !activeProject) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center text-surface-600 sm:px-6 lg:px-8 dark:text-surface-300">
        Loading your engineering workspace…
      </div>
    );
  }

  const projectStatus = activeProject.status || 'draft';
  const completedWorkflowItems = activeProject.workflow?.filter((item) => isWorkflowItemComplete(activeProject, item)).length ?? 0;

  return (
    <div className="workspace-print mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <section className="no-print flex flex-wrap items-end justify-between gap-4 border-b border-surface-300 pb-6 dark:border-surface-700">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Engineering workspace</h1>
          <p className="mt-2 text-sm text-surface-600 dark:text-surface-300">
            {workspace.projects.length} projects · {totalCalculations} saved calculations · {isPro ? 'Cloud sync available' : 'Saved on this device'}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setShowTemplates((shown) => !shown)} className="rounded-lg border border-surface-300 px-4 py-2 text-sm font-semibold dark:border-surface-600">
            {showTemplates ? 'Hide templates' : 'Choose a template'}
          </button>
          <Link href="/workbench" className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-800">Open review workbench</Link>
        </div>
      </section>
      <section className="no-print">
        {showTemplates && (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {workspaceTemplates.map((template) => (
              <button key={template.id} type="button" onClick={() => createTemplateProject(template.id)} className="rounded-xl border border-white/80 bg-white/80 p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md dark:border-surface-700 dark:bg-surface-900/80">
                <span className="font-display font-bold text-surface-900 dark:text-white">{template.name}</span>
                <span className="mt-1 block text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">{template.audience}</span>
                <span className="mt-2 block text-sm leading-relaxed text-surface-600 dark:text-surface-400">{template.description}</span>
                <span className="mt-3 block text-xs font-semibold text-surface-600 dark:text-surface-300">{template.workflow.length} guided checks</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="no-print h-fit rounded-2xl border border-surface-200 bg-white p-4 shadow-sm dark:border-surface-800 dark:bg-surface-900 lg:sticky lg:top-24">
          <div className="flex items-center justify-between gap-3 px-2 pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-surface-600 dark:text-surface-300">Projects</p>
              <p className="mt-1 text-sm text-surface-600 dark:text-surface-400">One evidence pack per design.</p>
            </div>
            <button type="button" onClick={createProject} className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-600 text-lg font-semibold text-white transition hover:bg-brand-700" aria-label="Create blank project">+</button>
          </div>
          {workspace.projects.length > 4 && (
            <input type="search" value={projectQuery} onChange={(event) => setProjectQuery(event.target.value)} placeholder="Search projects…" className="mb-3 w-full rounded-lg border border-surface-200 bg-surface-50 px-3 py-2 text-sm outline-none focus:border-brand-400 dark:border-surface-700 dark:bg-surface-800" />
          )}
          <div className="max-h-[32rem] space-y-1.5 overflow-y-auto">
            {visibleProjects.map((project) => {
              const status = project.status || 'draft';
              return (
                <button key={project.id} type="button" onClick={() => commit({ ...workspace, activeProjectId: project.id })} className={`w-full rounded-xl border px-3 py-3 text-left transition ${project.id === workspace.activeProjectId ? 'border-brand-300 bg-brand-50 text-brand-900 dark:border-brand-800 dark:bg-brand-950/40 dark:text-brand-100' : 'border-transparent text-surface-600 hover:border-surface-200 hover:bg-surface-50 dark:text-surface-300 dark:hover:border-surface-700 dark:hover:bg-surface-800'}`}>
                  <span className="block truncate text-sm font-semibold">{project.name}</span>
                  <span className="mt-1 flex items-center justify-between gap-2 text-xs text-surface-600 dark:text-surface-300">
                    <span>{project.entries.length} {project.entries.length === 1 ? 'calculation' : 'calculations'}</span>
                    <span>{reviewLabels[status]}</span>
                  </span>
                </button>
              );
            })}
            {visibleProjects.length === 0 && <p className="px-2 py-4 text-center text-sm text-surface-600 dark:text-surface-300">No matching projects.</p>}
          </div>

          <div className="mt-5 border-t border-surface-200 pt-4 dark:border-surface-800">
            <p className="px-2 text-xs font-bold uppercase tracking-[0.16em] text-surface-600 dark:text-surface-300">Local recovery</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" onClick={exportBackup} className="rounded-lg border border-surface-300 px-3 py-2 text-xs font-semibold text-surface-700 hover:bg-surface-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800">Backup all</button>
              <button type="button" onClick={() => importInputRef.current?.click()} className="rounded-lg border border-surface-300 px-3 py-2 text-xs font-semibold text-surface-700 hover:bg-surface-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800">Import copy</button>
              <input ref={importInputRef} type="file" accept="application/json,.json" onChange={(event) => void importBackup(event.target.files?.[0])} className="hidden" />
            </div>
            {storage?.original && <button type="button" className="mt-3 text-xs font-semibold underline" onClick={() => downloadFile('workspace-original-v1.json', storage.original!, 'application/json')}>Download original v1 backup</button>}
            {pendingImport && (
              <div className="mt-4 rounded-lg border border-brand-200 bg-brand-50 p-3 text-sm dark:border-brand-900 dark:bg-brand-950">
                <h3 className="font-semibold">Import as draft copies?</h3>
                <p className="my-2">{pendingImport.projects.length} projects · {pendingImport.projects.reduce((sum, project) => sum + project.entries.length, 0)} calculations</p>
                <p className="mb-2 break-words">{pendingImport.projects.map((project) => project.name).join(', ')}</p>
                <button type="button" onClick={importCopy} className="mr-3 font-bold text-brand-700 dark:text-brand-300">Import projects</button>
                <button type="button" onClick={() => setPendingImport(null)}>Cancel</button>
              </div>
            )}
            {unsaved && (
              <button type="button" className="mt-3 text-sm font-semibold underline" onClick={() => {
                downloadFile('workspace-unsaved-copy.json', JSON.stringify(unsaved, null, 2), 'application/json');
                setUnsaved(null);
              }}>Download unsaved revision</button>
            )}
            {backupMessage && <p className="mt-2 px-2 text-xs leading-relaxed text-surface-600 dark:text-surface-400" role="status">{backupMessage}</p>}
          </div>

          <WorkspaceCloudSync
            workspace={workspace}
            session={session}
            isPro={isPro}
            onReplace={commit}
          />
        </aside>

        <div className="min-w-0">
          <section className="rounded-2xl border border-surface-200 bg-white p-5 shadow-sm dark:border-surface-800 dark:bg-surface-900 sm:p-7">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
              <div className="min-w-0 flex-1">
                <label htmlFor="project-name" className="text-xs font-bold uppercase tracking-[0.16em] text-brand-700 dark:text-brand-400">Engineering evidence pack</label>
                <h2 className="hidden font-display text-2xl font-bold print:block">{activeProject.name}</h2>
                <input id="project-name" value={activeProject.name} onChange={(event) => updateProject(activeProject.id, (project) => ({ ...project, name: event.target.value.slice(0, 120) }))} className="no-print mt-2 w-full border-0 bg-transparent p-0 font-display text-2xl font-bold text-surface-950 outline-none placeholder:text-surface-500 dark:placeholder:text-surface-400 dark:text-white sm:text-3xl" aria-label="Project name" />
                <p className="hidden whitespace-pre-wrap print:block">{activeProject.description}</p>
                <textarea value={activeProject.description} onChange={(event) => updateProject(activeProject.id, (project) => ({ ...project, description: event.target.value.slice(0, 1000) }))} className="no-print mt-3 min-h-14 w-full resize-y border-0 bg-transparent p-0 text-sm leading-relaxed text-surface-600 outline-none placeholder:text-surface-500 dark:placeholder:text-surface-400 dark:text-surface-400" aria-label="Project description" placeholder="State the design purpose, constraints, and assumptions." />
              </div>
              <div className="no-print flex max-w-md flex-wrap gap-2">
                <button type="button" onClick={() => commit(duplicateProject(workspace, activeProject.id))} className="rounded-lg border border-surface-300 px-3 py-2 text-sm font-semibold text-surface-700 hover:bg-surface-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800">Duplicate</button>
                <button type="button" onClick={() => downloadFile(`${safeFileName(activeProject.name)}.csv`, projectToCsv(activeProject), 'text/csv;charset=utf-8')} className="rounded-lg border border-surface-300 px-3 py-2 text-sm font-semibold text-surface-700 hover:bg-surface-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800">CSV</button>
                <button type="button" onClick={() => downloadFile(`${safeFileName(activeProject.name)}.json`, JSON.stringify(projectDocument(activeProject), null, 2), 'application/json')} className="rounded-lg border border-surface-300 px-3 py-2 text-sm font-semibold text-surface-700 hover:bg-surface-50 dark:border-surface-700 dark:text-surface-200 dark:hover:bg-surface-800">Project JSON</button>
                <button type="button" onClick={() => window.print()} className="rounded-lg bg-surface-950 px-3 py-2 text-sm font-semibold text-white hover:bg-surface-800 dark:bg-white dark:text-surface-950 dark:hover:bg-surface-100">Print / PDF</button>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-y border-surface-200 py-3 text-xs text-surface-600 dark:border-surface-800 dark:text-surface-300">
              <span>Created {formattedDate(activeProject.createdAt)}</span>
              <span>Updated {formattedDate(activeProject.updatedAt)}</span>
              <span className="font-mono">Project {activeProject.id.slice(-8)}</span>
              <span className="hidden font-mono print:inline">{activeProject.id} · {activeProject.updatedAt}</span>
              <label className={`no-print ml-auto inline-flex items-center gap-2 rounded-lg border px-2 py-1 ${statusClasses(projectStatus)}`}>
                <span className="font-semibold">Status</span>
                <select value={projectStatus} onChange={(event) => updateProjectStatus(event.target.value as ReviewStatus)} className="bg-transparent font-semibold outline-none">
                  {Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <span className={`hidden rounded-lg border px-2 py-1 font-semibold print:inline-flex ${statusClasses(projectStatus)}`}>{reviewLabels[projectStatus]}</span>
            </div>

            {projectStatus === 'reviewed' && (
              <div className="mt-4 grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                  Reviewed by
                  <input value={activeProject.reviewedBy || ''} onChange={(event) => updateProject(activeProject.id, (project) => ({ ...project, reviewedBy: event.target.value.slice(0, 160) }))} placeholder="Name or initials" className="mt-2 block w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm normal-case tracking-normal text-surface-800 outline-none focus:border-emerald-400 dark:border-emerald-900 dark:bg-surface-900 dark:text-white" />
                </label>
                {activeProject.reviewedAt && <p className="text-xs text-emerald-700 dark:text-emerald-300">Marked reviewed {formattedDate(activeProject.reviewedAt)}</p>}
              </div>
            )}

            <div className="no-print mt-5">
              {importedBundleId === activeProject.id && (
                <p role="status" className="text-sm font-semibold text-[var(--hub-blue)]">
                  Bundle imported as a new project. The original is unchanged.
                </p>
              )}
              <ReviewProjectPanel
                key={activeProject.id}
                project={activeProject}
                workspace={workspace}
                onImported={(next) => {
                  setImportedBundleId(next.activeProjectId);
                  setProjectQuery('');
                  window.dispatchEvent(new CustomEvent('engcalc:workspace-updated'));
                }}
              />
            </div>
            {activeProject.reviewHistory?.length ? (
              <details className="no-print mt-4 rounded-lg border border-surface-300 p-4 dark:border-surface-700">
                <summary className="cursor-pointer text-sm font-semibold">Earlier reviews ({activeProject.reviewHistory.length})</summary>
                <p className="mt-2 text-sm">Archived evidence keeps the original review. Imported reviewer names are unverified.</p>
                {activeProject.reviewHistory.map((revision) => (
                  <div key={revision.id} className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
                    <span>{formattedDate(revision.archivedAt)} · {revision.snapshot.reviewedBy || revision.snapshot.name}</span>
                    <button type="button" className="font-semibold underline" onClick={() => downloadFile(`review-${revision.id}.json`, JSON.stringify(projectDocument(revision.snapshot), null, 2), 'application/json')}>Download revision</button>
                    <button type="button" className="font-semibold underline" onClick={() => setPendingImport(projectDocument(revision.snapshot))}>Restore as copy</button>
                  </div>
                ))}
              </details>
            ) : null}
            {activeProject.workflow && activeProject.workflow.length > 0 && (
              <section className="mt-6 rounded-2xl border border-brand-200 bg-brand-50/60 p-5 dark:border-brand-900/60 dark:bg-brand-950/20">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-700 dark:text-brand-400">Guided workflow</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-surface-900 dark:text-white">{completedWorkflowItems} of {activeProject.workflow.length} checks captured</h2>
                  </div>
                  <div className="h-2 w-36 overflow-hidden rounded-full bg-brand-100 dark:bg-brand-950" aria-label={`${completedWorkflowItems} of ${activeProject.workflow.length} workflow checks completed`}>
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${(completedWorkflowItems / activeProject.workflow.length) * 100}%` }} />
                  </div>
                </div>
                <ol className="mt-4 grid gap-2 md:grid-cols-2">
                  {activeProject.workflow.map((item) => {
                    const complete = isWorkflowItemComplete(activeProject, item);
                    return (
                      <li key={item.id} className={`rounded-xl border p-3 ${complete ? 'border-emerald-200 bg-white dark:border-emerald-900/60 dark:bg-surface-900' : 'border-brand-100 bg-white/70 dark:border-brand-900/50 dark:bg-surface-900/60'}`}>
                        <div className="flex items-start gap-3">
                          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${complete ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-brand-100 text-brand-700 dark:bg-brand-950 dark:text-brand-300'}`}>{complete ? '✓' : '→'}</span>
                          <div className="min-w-0 flex-1">
                            <Link href={`/${item.calculatorSlug}?project=${activeProject.id}&step=${item.id}`} className="font-semibold text-surface-900 hover:text-brand-600 dark:text-white dark:hover:text-brand-400">{item.title}</Link>
                            {item.optional && <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Optional</span>}
                            <p className="mt-1 text-xs leading-relaxed text-surface-600 dark:text-surface-400">{item.purpose}</p>
                            {item.stale && <p className="mt-2 text-sm font-semibold text-amber-800 dark:text-amber-300">Recheck after a change to the evidence.</p>}
                            {activeProject.entries.some((entry) => entry.calculatorSlug === item.calculatorSlug) && (
                              <label className="no-print mt-2 block text-xs font-semibold">
                                Evidence for {item.title}
                                <select className="mt-1 block w-full rounded border border-surface-300 bg-white p-2 dark:border-surface-600 dark:bg-surface-900"
                                  value={item.stale ? '' : item.evidenceId ?? ''}
                                  onChange={(event) => updateProject(activeProject.id, (project) => linkWorkflowEvidence(project, item.id, event.target.value || undefined))}>
                                  <option value="">{item.stale ? 'Choose evidence to confirm' : 'Select a saved calculation'}</option>
                                  {activeProject.entries.filter((entry) => entry.calculatorSlug === item.calculatorSlug).map((entry) => (
                                    <option key={entry.id} value={entry.id}>{entry.id.slice(-8)} · {entry.result}</option>
                                  ))}
                                </select>
                              </label>
                            )}
                            {complete && <a href={`#entry-${item.evidenceId}`} className="mt-2 inline-block text-xs font-semibold underline">View linked evidence {item.evidenceId?.slice(-8)}</a>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}

            {activeProject.entries.length === 0 ? (
              <div className="my-10 rounded-2xl border border-dashed border-surface-300 bg-surface-50 px-6 py-12 text-center dark:border-surface-700 dark:bg-surface-950/40">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-100 font-mono text-lg font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">Σ</div>
                <h2 className="mt-4 font-display text-xl font-bold text-surface-900 dark:text-white">Capture the first design decision</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-surface-600 dark:text-surface-400">
                  Open a calculator, run the design, and save it to this project. Supported professional tools preserve every input, output, worked step, warning, and version for reopening later.
                </p>
                <Link href={activeProject.workflow?.[0] ? `/${activeProject.workflow[0].calculatorSlug}?project=${activeProject.id}&step=${activeProject.workflow[0].id}` : '/#calculators'} className="no-print mt-5 inline-flex rounded-lg bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700">
                  {activeProject.workflow?.[0] ? `Start: ${activeProject.workflow[0].title}` : 'Browse calculators'}
                </Link>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {activeProject.entries.map((entry, index) => {
                  const hasEvidence = Boolean(entry.comparison || entry.inputs?.length || entry.outputs?.length || entry.steps?.length);
                  const entryStatus = entry.reviewStatus || 'draft';
                  return (
                    <article id={`entry-${entry.id}`} key={entry.id} className="scroll-mt-24 [overflow-wrap:anywhere] rounded-2xl border border-surface-200 bg-surface-50/70 p-5 dark:border-surface-700 dark:bg-surface-950/40">
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <p className="text-xs font-bold uppercase tracking-[0.16em] text-surface-600 dark:text-surface-300">Calculation {activeProject.entries.length - index} · {entry.id.slice(-8)}</p>
                          <p className="hidden font-mono text-xs print:block">{entry.id} · {reviewLabels[entryStatus]}</p>
                          <Link href={hasEvidence ? createReopenUrl(entry) : `/${entry.calculatorSlug}`} className="mt-1 block font-display text-lg font-bold text-surface-900 hover:text-brand-600 dark:text-white dark:hover:text-brand-400">{entry.calculatorTitle}</Link>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {hasEvidence && <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">{entry.comparison ? 'Saved comparison' : entry.ruleVersion ? 'Versioned snapshot' : 'Historical evidence'}</span>}
                            {!hasEvidence && <span className="text-xs text-surface-600 dark:text-surface-300">Historical result · text only</span>}
                            {entry.calculatorVersion && <span className="rounded-full border border-surface-200 px-2 py-0.5 text-[10px] font-semibold text-surface-600 dark:border-surface-700 dark:text-surface-300">Version {entry.calculatorVersion}</span>}
                          </div>
                        </div>
                        <div className="no-print flex items-center gap-2">
                          {hasEvidence && <Link href={createReopenUrl(entry)} className="rounded-lg border border-brand-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:border-brand-900 dark:bg-surface-900 dark:text-brand-300">{entry.comparison ? 'Replay comparison' : entry.ruleVersion ? 'Replay run' : 'Reopen inputs'}</Link>}
                          <button type="button" onClick={() => updateProject(activeProject.id, (project) => ({ ...project, entries: project.entries.filter((item) => item.id !== entry.id) }))} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-surface-600 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:text-surface-300" aria-label={`Remove ${entry.calculatorTitle}`}>Remove</button>
                        </div>
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                        <div className="rounded-xl border border-surface-200 bg-white p-4 dark:border-surface-700 dark:bg-surface-900">
                          <p className="text-xs font-semibold uppercase tracking-wider text-surface-600 dark:text-surface-300">Formula</p>
                          <code className="mt-2 block whitespace-pre-wrap font-mono text-sm font-semibold text-brand-700 dark:text-brand-300">{entry.formula}</code>
                        </div>
                        <div className="rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900/70 dark:bg-brand-950/30">
                          <p className="text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-300">Result</p>
                          <pre className="mt-2 whitespace-pre-wrap font-mono text-base font-bold text-brand-900 dark:text-brand-100">{entry.result}</pre>
                        </div>
                      </div>

                      {entry.comparison && <ComparisonRecord comparison={entry.comparison} />}
                      {hasEvidence && !entry.comparison && (
                        <details className="mt-4 rounded-xl border border-surface-200 bg-white dark:border-surface-700 dark:bg-surface-900" open>
                          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-surface-700 dark:text-surface-200">Inputs, outputs and calculation trail</summary>
                          <div className="grid gap-4 border-t border-surface-200 p-4 dark:border-surface-700 md:grid-cols-2">
                            {entry.inputs && entry.inputs.length > 0 && (
                              <div>
                                <h3 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Captured inputs</h3>
                                <dl className="mt-2 space-y-1.5 text-sm">
                                  {entry.inputs.map((input) => <div key={input.id} className="flex justify-between gap-4"><dt className="text-surface-600 dark:text-surface-400">{input.label}</dt><dd className="font-mono font-semibold text-surface-900 dark:text-white">{input.value}{input.unit ? ` ${input.unit}` : ''}</dd></div>)}
                                </dl>
                              </div>
                            )}
                            {entry.outputs && entry.outputs.length > 0 && (
                              <div>
                                <h3 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Structured outputs</h3>
                                <dl className="mt-2 space-y-1.5 text-sm">
                                  {entry.outputs.map((output) => <div key={output.label} className="flex justify-between gap-4"><dt className="text-surface-600 dark:text-surface-400">{output.label}</dt><dd className="font-mono font-semibold text-surface-900 dark:text-white">{output.value}{output.unit ? ` ${output.unit}` : ''}</dd></div>)}
                                </dl>
                              </div>
                            )}
                            {entry.steps && entry.steps.length > 0 && (
                              <div className="md:col-span-2">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-surface-600 dark:text-surface-300">Calculation trail</h3>
                                <ol className="mt-2 space-y-2 text-sm">
                                  {entry.steps.map((step, stepIndex) => <li key={`${step.label}-${stepIndex}`} className="grid gap-1 sm:grid-cols-[10rem_1fr]"><span className="font-semibold text-surface-600 dark:text-surface-300">{step.label}</span><code className="whitespace-pre-wrap [overflow-wrap:anywhere] text-surface-700 dark:text-surface-300">{step.value}</code></li>)}
                                </ol>
                              </div>
                            )}
                          </div>
                        </details>
                      )}

                      {entry.warning && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200"><strong>Design check:</strong> {entry.warning}</div>}

                      <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
                        <div>
                          <label className="block text-xs font-semibold uppercase tracking-wider text-surface-600 dark:text-surface-300" htmlFor={`note-${entry.id}`}>Assumptions and notes</label>
                          <p className="hidden whitespace-pre-wrap print:block">{entry.note}</p>
                          <textarea id={`note-${entry.id}`} value={entry.note} onChange={(event) => updateProject(activeProject.id, (project) => ({ ...project, entries: project.entries.map((item) => item.id === entry.id ? { ...item, note: event.target.value.slice(0, 4000) } : item) }))} placeholder="Record component tolerances, operating conditions, source documents, or why this result was selected." className="no-print mt-2 min-h-20 w-full rounded-xl border border-surface-200 bg-white px-3 py-2 text-sm text-surface-700 outline-none transition placeholder:text-surface-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200 dark:focus:ring-brand-900/50" />
                        </div>
                        <label className={`no-print inline-flex items-center gap-2 rounded-lg border px-2 py-2 text-xs ${statusClasses(entryStatus)}`}>
                          <span className="font-semibold">Check</span>
                          <select value={entryStatus} onChange={(event) => {
                            const status = event.target.value as ReviewStatus;
                            updateProject(activeProject.id, (project) => ({ ...project, entries: project.entries.map((item) => item.id === entry.id ? { ...item, reviewStatus: status, reviewedAt: status === 'reviewed' ? new Date().toISOString() : undefined } : item) }));
                          }} className="bg-transparent font-semibold outline-none">
                            {Object.entries(reviewLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </label>
                      </div>
                      <p className="mt-2 text-xs text-surface-600 dark:text-surface-300">Calculated {formattedDate(entry.createdAt)}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className="no-print mt-4 flex justify-end">
            <button type="button" onClick={() => deleteProject(activeProject.id)} className="rounded-lg px-3 py-2 text-sm font-medium text-surface-600 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 dark:text-surface-300">Delete this project</button>
          </div>
        </div>
      </div>
    </div>
  );
}
