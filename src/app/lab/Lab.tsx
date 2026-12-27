'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { planners, type PlanKind } from '@/lib/savedPlans';
import { readDesign } from '@/lib/labTransfer';
import { examples, exampleSource, prepareModel } from '@/lib/labModels';
import {
  decodeStudy,
  encodeStudy,
  FILE_LIMIT,
  mapGrid,
  nearest,
  prepareScan,
  sampleGrid,
  selectTarget,
  studyCsv,
  type Study,
  type Target,
  type Request,
} from '@/lib/designLab';
import { initialPreferences, tradeoffs, shortlistCsv, type Preferences } from '@/lib/labTradeoffs';
import { Shortlist } from './Tradeoffs';
import Inspector from './Inspector';
import { OperatingMap, MarginProfile } from './Map';
import { RangeDialog, Reserve } from './Controls';
import ToolIcon from '@/components/ui/ToolIcon';

type Ready = { preferences: Preferences; study: Study; target: Target; index: number; example?: PlanKind };
function download(name: string, text: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    new Blob([text], { type: name.endsWith('csv') ? 'text/csv;charset=utf-8' : 'application/json' }),
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

function example(kind: PlanKind): Request {
  return { scan: prepareScan(prepareModel(exampleSource(kind))) };
}

export default function Lab() {
  const [ready, setReady] = useState<Ready>();
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('Loading inputs…');
  const [editing, setEditing] = useState(false);
  const [run, setRun] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const { study, target, index, preferences } = ready ?? {};
  const update = (preferences: Preferences) => setReady((r) => (r ? { ...r, preferences } : r));
  const cells = useMemo(() => (study && target ? mapGrid(study, target) : []), [study, target]);
  const trade = useMemo(
    () => (study && preferences ? tradeoffs(study, cells, preferences) : undefined),
    [study, cells, preferences],
  );
  const current = index === undefined ? undefined : cells[index];

  async function start(load: () => Request | Promise<Request>, kind?: PlanKind, initial = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setError('');
    setProgress('Checking inputs…');
    try {
      const { scan, target: selectedTarget, selected, preferences } = await load();
      if (signal.aborted) return;
      const total = scan.xs.length * scan.ys.length;
      const study = await sampleGrid(scan, signal, (n) =>
        setProgress('Evaluating ' + n + ' of ' + total + ' combinations…'),
      );
      if (signal.aborted) return;
      const target = selectTarget(study, selectedTarget);
      const closest = selected ?? nearest(study, mapGrid(study, target)).index;
      if (!initial) {
        const url = new URL(location.href);
        url.search = '';
        if (kind) url.searchParams.set('example', kind);
        history.replaceState(history.state, '', url);
      }
      setReady({
        study,
        target,
        preferences: preferences ?? initialPreferences(study),
        index: closest,
        example: kind,
      });
      setRun((n) => n + 1);
    } catch (err) {
      if (!signal.aborted)
        setError(err instanceof Error ? err.message : 'Cannot read this design. Try a planner JSON file.');
    } finally {
      if (!signal.aborted) setProgress('');
    }
  }
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const id = q.get('study');
    const kind = examples.find(({ kind }) => kind === q.get('example'))?.kind ?? 'battery';
    if (id !== null)
      void start(
        () => ({ scan: prepareScan(prepareModel(readDesign(sessionStorage, id))) }),
        undefined,
        true,
      );
    else
      void start(
        () => {
          const request = example(kind);
          const point = q.get('point');
          if (
            point &&
            /^\d{1,3}$/.test(point) &&
            Number(point) < request.scan.xs.length * request.scan.ys.length
          )
            request.selected = Number(point);
          return request;
        },
        kind,
        true,
      );
    return () => request.current?.abort();
  }, []);

  function select(index: number) {
    setReady((r) => (r ? { ...r, index } : r));
  }
  function exportData(format: 'csv' | 'json') {
    if (!ready) return;
    try {
      const { study, target, index } = ready;
      const text =
        format === 'csv'
          ? studyCsv(study, target, cells)
          : encodeStudy(study, target, index, ready.preferences);
      download(study.model.source.kind + '-study.' + format, text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not export this study.');
    }
  }
  return (
    <div className="hub-wrap lab">
      <header className="lab-line lab-head">
        <div>
          <h1>Design lab</h1>
          <p>Change two inputs and see which combinations clear every limit.</p>
        </div>
        <div className="lab-actions no-print">
          <input
            type="file"
            hidden
            ref={input}
            aria-label="Choose a planner or study file"
            accept=".json,application/json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file)
                void start(async () => {
                  if (file.size > FILE_LIMIT) throw new Error('Choose a file up to 600 KB.');
                  return decodeStudy(await file.text());
                });
            }}
          />
          <button className="hub-secondary" onClick={() => input.current?.click()}>
            Open<span className="lab-extra"> JSON</span>
          </button>
          <button className="hub-secondary" disabled={!ready || !!progress} onClick={() => window.print()}>
            Print
          </button>
          <button className="hub-secondary" disabled={!ready || !!progress} onClick={() => exportData('csv')}>
            <span className="lab-extra">Results </span>CSV ↓
          </button>
          <button className="hub-primary" disabled={!ready || !!progress} onClick={() => exportData('json')}>
            Study <span className="lab-extra">JSON </span>↓
          </button>
        </div>
      </header>
      <div className="lab-line lab-top">
        <div className="lab-examples no-print" role="group" aria-label="Design lab examples">
          {examples.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              aria-pressed={ready?.example === kind}
              onClick={() => void start(() => example(kind), kind)}
            >
              {label}
            </button>
          ))}
        </div>
        {study && (
          <div className="lab-origin">
            {planners[study.model.source.kind].name} · <b>{study.model.name}</b>
            {study.model.source.caseIndex > 0 && ' · Pinned ' + study.model.source.caseIndex}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="lab-error">
          {error} {ready && 'The previous study is still open.'}
        </p>
      )}
      {progress && (
        <div className="lab-pending" role="status">
          {progress}{' '}
          {ready && (
            <button
              className="lab-link"
              onClick={() => {
                request.current?.abort();
                setProgress('');
              }}
            >
              Cancel
            </button>
          )}
        </div>
      )}
      {ready && study && target && current && trade && preferences && (
        <div aria-busy={!!progress} key={run}>
          <div className="lab-line trade-bar no-print">
            <div role="group" aria-label="Study view" className="trade-switch">
              <button
                onClick={() => update({ ...preferences, view: 'map' })}
                aria-pressed={preferences.view === 'map'}
              >
                <ToolIcon name="grid" size={16} /> Operating map
              </button>
              <button
                onClick={() => update({ ...preferences, view: 'trade' })}
                aria-pressed={preferences.view === 'trade'}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 18 18"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path d="M2 1v15h15M4 12l4-6 4-2 4-1" />
                  <circle cx="8" cy="6" r="1.6" fill="currentColor" />
                </svg>
                Trade-offs
              </button>
            </div>
            {preferences.pins.length > 0 && (
              <a className="lab-link" href="#lab-shortlist">
                Compare shortlist ({preferences.pins.length}) ↓
              </a>
            )}
          </div>
          <div className="lab-content">
            <OperatingMap
              {...{ study, cells, target, current, select, trade, preferences, update }}
              configure={() => setEditing(true)}
            />
            <Inspector {...{ study, current, target, preferences, update }} reportError={setError} />
            <MarginProfile {...{ study, cells, target, current, select }} />
            <Reserve {...{ study, target }} update={(target) => setReady({ ...ready, target })} />
          </div>
          {preferences.pins.length > 0 && (
            <Shortlist
              {...{ study, current, cells, trade, preferences, update, target, select }}
              download={() =>
                download(
                  study.model.source.kind + '-shortlist.csv',
                  shortlistCsv(study, target, cells, preferences),
                )
              }
            />
          )}
          <section className="lab-notes">
            <div>
              <h2>How to read the map</h2>
              <p>
                Every cell is a separate model run. A fit requires positive margins on all checks and a result
                above any extra reserve. Zero is at the limit. Untested values between points can behave
                differently.
              </p>
              <p>{study.model.note}</p>
            </div>
            <div>
              <h2>Choosing a point</h2>
              <p>
                <b>Nearest fit</b> measures distance from the original in grid steps. <b>Widest buffer</b>{' '}
                finds the centre of the largest square of passing samples and breaks ties by that distance.
                Trade-offs compares only the sampled inputs. Hold one at its original value to find the best
                tested fit for the other. A finer step may reveal a closer fit.
              </p>
              <p>
                Open a planner file here or choose <b>Test ranges</b> inside a planner. Study files include
                the original inputs and comparisons. Review them before sharing.
              </p>
            </div>
          </section>
          {editing && (
            <RangeDialog
              study={study}
              close={() => setEditing(false)}
              apply={(scan) => {
                setEditing(false);
                const sameAxes = scan.x.key === study.x.key && scan.y.key === study.y.key;
                const next = sameAxes ? preferences : initialPreferences(scan);
                void start(() => ({
                  scan,
                  preferences: { ...next, view: preferences.view, pins: [] },
                }));
              }}
            />
          )}
        </div>
      )}
      <div className="lab-foot no-print">
        <Link href="/report">
          Compare saved designs <ToolIcon name="arrow" size={15} />
        </Link>
        <Link href="/verification">
          Check the equations <ToolIcon name="arrow" size={15} />
        </Link>
      </div>
    </div>
  );
}
