'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listReviews, type LocalReview } from '@/lib/designReview';
import type { WorkspaceDocument, WorkspaceProject } from '@/lib/workspace';
import ProjectBundle from '@/components/workspace/ProjectBundle';

export default function ReviewProjectPanel({ workspace, project, onImported }: {
  workspace: WorkspaceDocument;
  project: WorkspaceProject;
  onImported: (next: WorkspaceDocument) => void;
}) {
  const projectId = project.id;
  const [items, setItems] = useState<LocalReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      try {
        const { records, unreadable } = await listReviews(localStorage);
        if (request === current) {
          setItems(records.filter((item) => item.projectId === projectId));
          setError(unreadable > 0);
        }
      } catch {
        if (request === current) setError(true);
      } finally {
        if (request === current) setLoading(false);
      }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => {
      request++;
      window.removeEventListener('storage', refresh);
    };
  }, [projectId]);
  return (
    <section
      className="my-5 rounded-xl border p-4"
      style={{ borderColor: 'var(--hub-line)', background: 'var(--hub-panel)', color: 'var(--hub-ink)' }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-semibold">Design reviews · {items.length}</h3>
        <Link className="hub-secondary" href={{ pathname: '/workbench', query: { project: projectId } }}>
          Open workbench ↗
        </Link>
      </div>
      <p className="my-2 text-sm" style={{ color: 'var(--hub-muted)' }}>
        Reviews stay in this browser. Use a bundle to move them with the project. Workspace backups and cloud sync exclude them.
      </p>
      {error && <p role="alert">Some local reviews could not be verified and are excluded from bundles. Original records were preserved.</p>}
      {items.map(({ key, file: { revision: r } }) => (
        <Link
          className="block py-2 text-sm underline break-words"
          key={key}
          href={{ pathname: '/workbench', query: { review: key } }}
        >
          {r.title} · {r.decision} · {r.id.slice(0, 8)}
        </Link>
      ))}
      <ProjectBundle workspace={workspace} project={project} items={items} loading={loading} onImported={onImported} />
    </section>
  );
}
