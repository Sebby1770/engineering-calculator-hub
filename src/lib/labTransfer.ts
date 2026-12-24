import { planners, type PlanKind } from './savedPlans.ts';

export type LabSource = { kind: PlanKind; text: string; caseIndex: number };

// Only an opaque, per-tab reference travels in a URL. Bound the collection so
// comparing a number of large facilities doesn't exhaust session storage.
const KEY = 'engcalc.lab.transfer.';
const LIMIT = 8;
const LIFE = 60 * 60 * 1000;
const missing = 'This copy is unavailable in this tab. Reopen the original design or import its JSON file.';
export function stageDesign(storage: Storage, source: LabSource) {
  const created = Date.now();
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
    .filter((key): key is string => !!key?.startsWith(KEY))
    .sort();
  const id = created + '-' + crypto.randomUUID();
  storage.setItem(KEY + id, JSON.stringify(source));
  for (const [i, key] of keys.entries()) {
    if (i <= keys.length - LIMIT || Number(key.slice(KEY.length).split('-')[0]) < created - LIFE)
      storage.removeItem(key);
  }
  return id;
}

export function readDesign(storage: Storage, id: string): LabSource {
  if (!/^\d{13}-[a-f0-9-]{36}$/.test(id)) throw new Error(missing);
  const key = KEY + id;
  if (Number(id.slice(0, 13)) < Date.now() - LIFE) {
    storage.removeItem(key);
    throw new Error(missing);
  }
  const raw = storage.getItem(key);
  if (!raw) throw new Error(missing);
  let source;
  try {
    source = JSON.parse(raw);
  } catch {
    throw new Error(missing);
  }
  if (
    !source ||
    typeof source.kind !== 'string' ||
    !Object.hasOwn(planners, source.kind) ||
    typeof source.text !== 'string' ||
    !Number.isInteger(source.caseIndex) ||
    source.caseIndex < 0
  )
    throw new Error(missing);
  return source;
}
