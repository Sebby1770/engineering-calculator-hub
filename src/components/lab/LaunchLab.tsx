'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { stageDesign } from '@/lib/labTransfer';
import { planners, type PlanKind } from '@/lib/savedPlans';

export default function LaunchLab({
  kind,
  encode,
  caseIndex = 0,
  disabled = false,
}: {
  kind: PlanKind;
  encode: () => string;
  caseIndex?: number;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState('');
  function launch() {
    try {
      const id = stageDesign(sessionStorage, { kind, text: encode(), caseIndex });
      // Restore unsaved planner edits, including all pins, on browser Back.
      const url = new URL(window.location.href);
      if (url.pathname.replace(/\/$/, '').endsWith(planners[kind].pathname)) {
        const project = url.searchParams.get('project');
        url.search = '';
        if (project) url.searchParams.set('project', project);
        url.searchParams.set('lab', id);
        window.history.replaceState(window.history.state, '', url);
      }
      setError('');
      router.push('/lab?study=' + id);
    } catch (err) {
      setError(
        err instanceof Error && !(err instanceof DOMException)
          ? err.message
          : 'Tab storage unavailable. Download the plan and open the file in Design Lab.',
      );
    }
  }
  return (
    <>
      <button
        className="hub-secondary disabled:opacity-50 no-print"
        type="button"
        disabled={disabled}
        onClick={launch}
      >
        Test ranges
      </button>
      {error && (
        <span role="alert" className="basis-full text-sm">
          {error}
        </span>
      )}
    </>
  );
}
