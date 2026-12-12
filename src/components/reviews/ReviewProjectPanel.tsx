'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { listReviews, type LocalReview } from '@/lib/designReview';

export default function ReviewProjectPanel({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<LocalReview[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      try {
        const { records, unreadable } = await listReviews(localStorage);
        if (!cancelled) {
          setItems(records.filter((item) => item.projectId === projectId));
          setError(unreadable > 0);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    }
    refresh();
    window.addEventListener('storage', refresh);
    return () => {
      cancelled = true;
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
        Local to this browser. Export each review separately from your project to take it with you.
      </p>
      {error && <p role="alert">Some local reviews could not be verified. Original records were preserved.</p>}
      {items.map(({ key, file: { revision: r } }) => (
        <Link
          className="block py-2 text-sm underline break-words"
          key={key}
          href={{ pathname: '/workbench', query: { review: key } }}
        >
          {r.title} · {r.decision} · {r.id.slice(0, 8)}
        </Link>
      ))}
    </section>
  );
}
