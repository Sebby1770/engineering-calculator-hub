// Optional, device-local counters. No free text, identifiers or event history.
export const PILOT_STORAGE = 'engcalc.pilot-counts.v1';
export const pilotEvents = ['comparisons', 'exports', 'replays', 'additionalProjects'] as const;
export type PilotEvent = (typeof pilotEvents)[number];
export type PilotCounts = Record<PilotEvent, number>;
const empty: PilotCounts = { comparisons: 0, exports: 0, replays: 0, additionalProjects: 0 };

export function readCounts(storage: Storage): PilotCounts | null {
  const raw = storage.getItem(PILOT_STORAGE);
  if (raw === null) return null;
  const values = JSON.parse(raw);
  if (
    !values ||
    Object.keys(values).length !== pilotEvents.length ||
    !pilotEvents.every((k) => Number.isSafeInteger(values[k]) && values[k] >= 0)
  )
    return null;
  return values;
}

export function setCounting(storage: Storage, active: boolean) {
  if (active) storage.setItem(PILOT_STORAGE, JSON.stringify(empty));
  else storage.removeItem(PILOT_STORAGE);
}

export function countAction(event: PilotEvent, store?: Storage) {
  try {
    const storage = store ?? window.localStorage;
    const counts = readCounts(storage);
    if (counts && pilotEvents.includes(event) && counts[event] < Number.MAX_SAFE_INTEGER) {
      storage.setItem(PILOT_STORAGE, JSON.stringify({ ...counts, [event]: counts[event] + 1 }));
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('engcalc:pilot-counts'));
    }
  } catch {
    // Optional measurement must never block a calculation, transfer or save.
  }
}
