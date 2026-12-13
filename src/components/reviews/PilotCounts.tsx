'use client';

import { useEffect, useState } from 'react';
import { readCounts, setCounting, type PilotCounts as Counts } from '@/lib/pilotCounts';

export default function PilotCounts() {
  const [counts, setCounts] = useState<Counts | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  function refresh() {
    try {
      setCounts(readCounts(localStorage));
    } catch {
      setUnavailable(true);
    }
  }
  useEffect(() => {
    refresh();
    window.addEventListener('engcalc:pilot-counts', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('engcalc:pilot-counts', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return (
    <details>
      <summary>Optional pilot counts · {counts ? 'On' : 'Off'}</summary>
      <p>
        Count actions on this device for an observed study. No inputs, names, dates or notes are counted. Nothing
        is sent to a server. Turning this off deletes the counts.
      </p>
      {counts && (
        <p role="status">
          Saved comparisons {counts.comparisons} · File downloads {counts.exports} · Successful replays{' '}
          {counts.replays} · Additional projects started {counts.additionalProjects}
        </p>
      )}
      <button
        className="wb-btn mt-3"
        onClick={() => {
          try {
            setCounting(localStorage, !counts);
            setUnavailable(false);
            refresh();
          } catch {
            setUnavailable(true);
          }
        }}
      >
        {counts ? 'Turn off and delete counts' : 'Start local counts'}
      </button>
      {unavailable && <p role="alert">Browser storage is unavailable.</p>}
    </details>
  );
}
