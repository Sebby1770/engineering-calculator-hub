'use client';

import { useEffect, useMemo, useState } from 'react';
import { isWorkspaceDocument, type WorkspaceDocument } from '@/lib/workspace';
import { summarizeWorkspaceRestore } from '@/lib/workspaceSync';

interface PreviewProps {
  workspace: WorkspaceDocument;
  revision: number;
  accessToken: string;
}

function countsText(counts: { added: number; removed: number; updated: number }) {
  return counts.added + ' added, ' + counts.removed + ' removed, ' + counts.updated + ' updated';
}

export default function WorkspaceVersionPreview({ workspace, revision, accessToken }: PreviewProps) {
  const [archive, setArchive] = useState<WorkspaceDocument | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setError('');
      setArchive(null);
      try {
        const response = await fetch('/api/workspace?version=' + revision, {
          headers: { Authorization: 'Bearer ' + accessToken }, cache: 'no-store', signal: controller.signal,
        });
        const data = await response.json();
        if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : 'The recovery point is unavailable.');
        if (data?.revision !== revision || !isWorkspaceDocument(data.document) ||
            typeof data.updatedAt !== 'string' || !Number.isFinite(Date.parse(data.updatedAt))) {
          throw new Error('The response did not contain the requested recovery point.');
        }
        if (!controller.signal.aborted) setArchive(data.document);
      } catch (caught) {
        if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : 'Unable to load the preview.');
      }
    }
    void load();
    return () => controller.abort();
  }, [revision, accessToken]);

  const summary = useMemo(() => archive && summarizeWorkspaceRestore(workspace, archive), [workspace, archive]);
  return (
    <section aria-label={'Preview revision ' + revision} className="mt-3 rounded-lg border border-brand-200 bg-white p-3 text-xs leading-relaxed dark:border-brand-900 dark:bg-surface-900">
      <h3 className="font-semibold">If you restore revision {revision}</h3>
      {error ? <p role="alert" className="mt-1 text-red-700 dark:text-red-300">{error}</p>
        : !archive ? <p role="status" className="mt-1">Loading preview…</p>
        : !summary ? <p role="status" className="mt-1">This workspace has duplicate IDs. A reliable comparison is unavailable.</p>
        : <>
          <p className="mt-1">Changes from this device to the saved version</p>
          <dl className="mt-2 space-y-1">
            <div><dt className="font-semibold">Projects</dt><dd>{countsText(summary.projects)}</dd></div>
            <div><dt className="font-semibold">Calculations</dt><dd>{countsText(summary.calculations)}</dd></div>
          </dl>
          {summary.projectOrderChanged && <p className="mt-2">Project order would change.</p>}
          {summary.details.length === 0 && !summary.projectOrderChanged ? <p className="mt-2">Project and calculation contents match.</p> : (
            <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto">
              {summary.details.map(item => (
                <li key={item.id} className="break-words border-t border-surface-200 pt-1 dark:border-surface-700">
                  <span className="font-semibold">{item.previousName ? item.previousName + ' → ' : ''}{item.name || 'Untitled project'}</span>
                  <span className="block capitalize">{item.status} project</span>
                  {item.metadata.length > 0 && <span className="block">Changed {item.metadata.join(', ')}</span>}
                  {(item.calculations.added + item.calculations.removed + item.calculations.updated > 0) &&
                    <span className="block">Calculations · {countsText(item.calculations)}</span>}
                </li>
              ))}
            </ul>
          )}
        </>}
    </section>
  );
}
