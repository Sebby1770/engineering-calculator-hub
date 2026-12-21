'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { COLLECTION_PREFIX, listReviews, REVIEW_PREFIX, type LocalReview } from '@/lib/designReview';
import { listSavedPlans, PLAN_PREFIX, type LocalPlan } from '@/lib/savedPlans';
import type { WorkspaceDocument, WorkspaceProject } from '@/lib/workspace';
import ProjectPlans from '@/components/workspace/ProjectPlans';
import ProjectBundle from '@/components/workspace/ProjectBundle';

export default function ReviewProjectPanel({ workspace, project, onImported }: {
  workspace: WorkspaceDocument;
  project: WorkspaceProject;
  onImported: (next: WorkspaceDocument) => void;
}) {
  const projectId = project.id;
  const [items, setItems] = useState<LocalReview[]>([]);
  const [plans, setPlans] = useState<LocalPlan[]>([]);
  const [recovery, setRecovery] = useState<string[]>([]);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    let request = 0;
    async function refresh(event?: StorageEvent) {
      const key = event?.key;
      if (key && ![PLAN_PREFIX, COLLECTION_PREFIX, REVIEW_PREFIX].some((prefix) => key.startsWith(prefix))) return;
      setLoading(true);
      const current = ++request;
      try {
        const [reviews, saved] = await Promise.all([
          listReviews(localStorage), listSavedPlans(localStorage, projectId),
        ]);
        if (request === current) {
          setItems(reviews.records.filter((item) => item.projectId === projectId));
          setPlans(saved.records);
          setRecovery(saved.recovery);
          setError(reviews.unreadable > 0);
        }
      } catch {
        if (request === current) {
          setItems([]);
          setPlans([]);
          setRecovery([]);
          setError(true);
        }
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
  }, [projectId, revision]);
  return (
    <section
      className="my-5 rounded-xl border p-4"
      style={{ borderColor: 'var(--hub-line)', background: 'var(--hub-panel)', color: 'var(--hub-ink)' }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <h3 className="font-semibold">Design reviews · {items.length}</h3>
        <div className="flex flex-wrap gap-2">
          <Link className="hub-primary" href={{ pathname: '/report', query: { project: projectId } }}>Project report ↗</Link>
          <Link className="hub-secondary" href={{ pathname: '/workbench', query: { project: projectId } }}>
          Open workbench ↗
          </Link>
        </div>
      </div>
      <p className="my-2 text-sm" style={{ color: 'var(--hub-muted)' }}>
        Plans and reviews stay in this browser. Move them with a project bundle. Workspace backups and cloud sync exclude them.
      </p>
      {error && <p role="alert">Some local records could not be verified. Check browser storage before exporting a bundle.</p>}
      {items.map(({ key, file: { revision: r } }) => (
        <Link
          className="block py-2 text-sm underline break-words"
          key={key}
          href={{ pathname: '/workbench', query: { review: key } }}
        >
          {r.title} · {r.decision} · {r.id.slice(0, 8)}
        </Link>
      ))}
      <ProjectPlans projectId={projectId} plans={plans} recovery={recovery} onDelete={() => setRevision((value) => value + 1)} />
      <ProjectBundle workspace={workspace} project={project} items={items} plans={plans} loading={loading} onImported={onImported} />
    </section>
  );
}
