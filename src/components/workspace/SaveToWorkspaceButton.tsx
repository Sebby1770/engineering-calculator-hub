'use client';

import { countAction } from '@/lib/pilotCounts';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  addProject,
  readWorkspace,
  loadWorkspace,
  linkWorkflowEvidence,
  reviseProject,
  tryAddCalculation,
  writeWorkspace,
  type CalculatorCapture,
  type WorkspaceProject,
} from '@/lib/workspace';

interface SaveToWorkspaceButtonProps {
  calculatorSlug: string;
  calculatorTitle: string;
  formula: string;
  result: string;
  evidence?: CalculatorCapture;
}

export default function SaveToWorkspaceButton({
  calculatorSlug,
  calculatorTitle,
  formula,
  result,
  evidence,
}: SaveToWorkspaceButtonProps) {
  const [projects, setProjects] = useState<WorkspaceProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [saved, setSaved] = useState<{ project: string; result: string; evidence?: CalculatorCapture } | null>(null);
  const [error, setError] = useState('');
  const comparison = evidence?.comparison;
  const [rationale, setRationale] = useState(comparison?.rationale ?? '');
  const [alternative, setAlternative] = useState(comparison?.alternative ?? '');
  const [stepId, setStepId] = useState('');
  const matchingSteps = projects.find((project) => project.id === selectedProjectId)?.workflow
    ?.filter((step) => step.calculatorSlug === calculatorSlug) ?? [];

  useEffect(() => {
    const refresh = () => {
      const { document: workspace, message } = loadWorkspace();
      if (!workspace) {
        setError(message || 'Workspace unavailable.');
        return;
      }
      setProjects(workspace.projects);
      const params = new URLSearchParams(window.location.search);
      const project = workspace.projects.find((item) => item.id === params.get('project'));
      setSelectedProjectId((current) => current || project?.id || workspace.activeProjectId);
      const step = project?.workflow?.find((item) => item.id === params.get('step') && item.calculatorSlug === calculatorSlug);
      if (step) setStepId(step.id);
    };
    refresh();
    window.addEventListener('engcalc:workspace-updated', refresh);
    return () => window.removeEventListener('engcalc:workspace-updated', refresh);
  }, [calculatorSlug]);

  const save = () => {
    try {
      if (comparison && !rationale.trim()) throw new Error('Describe why you compared these runs before saving.');
      const original = readWorkspace();
      let current = original;
      let projectId = selectedProjectId || current.activeProjectId;

      if (selectedProjectId === 'new') {
        const beforeCount = current.projects.length;
        current = addProject(current, newProjectName.trim() || `${calculatorTitle} design`);
        if (current.projects.length === beforeCount) {
          throw new Error('The workspace already contains the maximum number of projects.');
        }
        projectId = current.activeProjectId;
      }

      const project = current.projects.find((item) => item.id === projectId);
      if (!project) throw new Error('Choose a valid workspace project.');

      const outcome = tryAddCalculation(current, {
        calculatorSlug,
        calculatorTitle,
        formula,
        result,
        inputs: evidence?.inputs,
        outputs: evidence?.outputs,
        steps: evidence?.steps,
        warning: evidence?.warning,
        mode: evidence?.mode,
        calculatorVersion: evidence?.calculatorVersion,
        ruleVersion: evidence?.ruleVersion,
        comparison: comparison && { ...comparison, rationale: rationale.trim(), alternative: alternative.trim() || undefined },
      }, projectId);
      if (!outcome.ok) {
        if (outcome.reason === 'invalid-evidence') throw new Error('The saved runs are incomplete. Calculate both cases again.');
        throw new Error(
          outcome.reason === 'project-capacity-reached'
            ? 'This project has reached its 1,000-calculation limit. Create a new project before saving.'
            : 'Choose a valid workspace project.',
        );
      }
      const next = outcome.document;
      if (stepId && matchingSteps.some((step) => step.id === stepId)) {
        next.projects = next.projects.map((item) => item.id === projectId
          ? reviseProject(item, linkWorkflowEvidence(item, stepId, item.entries[0].id), next.updatedAt)
          : item);
      }
      if (!writeWorkspace(next, original)) {
        throw new Error('The workspace changed or storage is full. Check the workspace and retry. Both runs stay on this page.');
      }
      if (comparison) countAction('comparisons');
      if (next.projects.length > original.projects.length) countAction('additionalProjects');
      setSelectedProjectId(projectId);
      setStepId('');
      setSaved({ project: project.name, result, evidence });
      setError('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The calculation could not be saved.');
    }
  };

  if (saved && saved.result === result && saved.evidence === evidence) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300" role="status">
          <span aria-hidden="true">✓</span>
          Saved {comparison ? 'both runs' : 'calculation'} to {saved.project}
          <Link href="/workspace" className="font-semibold underline underline-offset-2">Open</Link>
        </div>
        <button type="button" onClick={() => setSaved(null)} className="rounded-lg px-3 py-2 text-xs font-semibold text-surface-600 hover:bg-surface-100 dark:hover:bg-surface-800 dark:text-surface-300">Save another copy</button>
      </div>
    );
  }

  return (
    <div>
      {comparison && (
        <fieldset className="mb-4 space-y-3">
          <legend className="font-semibold text-surface-900 dark:text-white">Save comparison</legend>
          <label className="block text-sm font-medium">
            Why did you change this design?
            <textarea required maxLength={4000} rows={2} value={rationale} onChange={(event) => setRationale(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-surface-300 bg-white px-3 py-2 dark:border-surface-700 dark:bg-surface-900" />
          </label>
          <label className="block text-sm font-medium">
            Alternative considered (optional)
            <input maxLength={4000} value={alternative} onChange={(event) => setAlternative(event.target.value)}
              className="mt-1 block w-full rounded-lg border border-surface-300 bg-white px-3 py-2 dark:border-surface-700 dark:bg-surface-900" />
          </label>
        </fieldset>
      )}
      {matchingSteps.length > 0 && (
        <label className="mb-3 block text-sm font-medium">
          Link to a workflow step
          <select value={stepId} onChange={(event) => setStepId(event.target.value)} className="mt-1 block w-full rounded-lg border border-surface-300 bg-white px-3 py-2 dark:border-surface-700 dark:bg-surface-900">
            <option value="">Save without linking</option>
            {matchingSteps.map((step) => <option key={step.id} value={step.id}>{step.title}</option>)}
          </select>
        </label>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <label className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wider text-surface-600 dark:text-surface-300">
          Save calculation to
          <select value={selectedProjectId} onChange={(event) => { setSelectedProjectId(event.target.value); setStepId(''); }} className="mt-1.5 w-full rounded-lg border border-surface-200 bg-white px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-surface-700 outline-none focus:border-brand-400 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200">
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            <option value="new">+ Create a new project</option>
          </select>
        </label>
        {selectedProjectId === 'new' && (
          <label className="min-w-0 flex-1 text-xs font-semibold uppercase tracking-wider text-surface-600 dark:text-surface-300">
            New project name
            <input value={newProjectName} onChange={(event) => setNewProjectName(event.target.value.slice(0, 120))} placeholder={`${calculatorTitle} design`} className="mt-1.5 w-full rounded-lg border border-surface-200 bg-white px-3 py-2.5 text-sm font-medium normal-case tracking-normal text-surface-700 outline-none focus:border-brand-400 dark:border-surface-700 dark:bg-surface-900 dark:text-surface-200" />
          </label>
        )}
        <button type="button" onClick={save} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:border-brand-300 hover:bg-brand-100 dark:border-brand-900/70 dark:bg-brand-950/30 dark:text-brand-300 dark:hover:bg-brand-950/60">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          {comparison ? 'Save both runs' : 'Save evidence'}
        </button>
      </div>
      <p className="mt-2 text-xs text-surface-600 dark:text-surface-300">
        {comparison ? 'Both runs include inputs, outputs, warnings and formula versions.' :
          evidence?.inputs?.length ? 'Save the inputs, results and calculation steps.' :
          'Save the result and formula. Add assumptions in your workspace.'}
      </p>
      {error && <p className="mt-2 text-sm font-medium text-red-600 dark:text-red-400" role="alert">{error}</p>}
    </div>
  );
}
