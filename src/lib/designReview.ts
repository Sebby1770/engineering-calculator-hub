import {
  DESIGN_ENGINE_VERSION,
  designFields,
  evaluateDesign,
  type DesignTemplate,
  type DesignResult,
} from './designEngine.ts';
import { isWorkspaceDocument, WORKSPACE_STORAGE_KEY } from './workspace.ts';

export type Attribution = { owner: string; date: string; source: string };
export type Case = { result: DesignResult; units: Record<string, string>; sources: Record<string, Attribution> };
export type ReviewContent = {
  template: DesignTemplate;
  title: string;
  baseline: Case;
  candidate: Case;
  rationale: string;
  alternative: string;
  issues: string;
  decision: 'draft' | 'request changes' | 'reviewed';
  reviewer: string;
};
export type Revision = ReviewContent & {
  schema: 1;
  engine: string;
  unitRegistry: string;
  id: string;
  parentId: string;
  createdAt: string;
  redacted: boolean;
};
export type Transfer = { revision: Revision; sha256: string };
export type LocalReview = { file: Transfer; projectId: string; key: string };
export const MAX_REVIEW_BYTES = 256_000;
export const REVIEW_PREFIX = 'engcalc.design.v1.';
export const COLLECTION_PREFIX = 'engcalc.review-collection.v1.';
export const MAX_COLLECTION_REVIEWS = 32;
const unitRegistry = '1.0.0';
const invalid = 'Invalid review file. Your saved work is unchanged.';
function requireValid(check: unknown, message = invalid): asserts check {
  if (!check) throw new Error(message);
}
const isText = (v: unknown, max = 1200): v is string => typeof v === 'string' && v.length <= max;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function canonical(value: unknown, depth = 0): string {
  requireValid(depth < 24);
  if (Array.isArray(value)) return '[' + value.map((v) => canonical(v, depth + 1)).join(',') + ']';
  if (isObject(value))
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ':' + canonical(value[k], depth + 1))
        .join(',') +
      '}'
    );
  requireValid(value !== undefined && (typeof value !== 'number' || Number.isFinite(value)));
  return JSON.stringify(value);
}

export async function contentSha256(value: unknown): Promise<string> {
  const data = new TextEncoder().encode(canonical(value));
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function seal(revision: Revision): Promise<Transfer> {
  return { revision, sha256: await contentSha256(revision) };
}

export function createRevision(content: ReviewContent, parentId = ''): Revision {
  return {
    ...content,
    id: crypto.randomUUID(),
    parentId,
    createdAt: new Date().toISOString(),
    engine: DESIGN_ENGINE_VERSION,
    unitRegistry,
    schema: 1,
    redacted: false,
  };
}

export function redactReview(record: Revision): Revision {
  const strip = (c: Case) => ({ ...c, sources: {} });
  return {
    ...record,
    baseline: strip(record.baseline),
    candidate: strip(record.candidate),
    title: 'Redacted design review',
    rationale: '',
    alternative: '',
    issues: '',
    reviewer: '',
    decision: 'draft',
    redacted: true,
    parentId: '',
  };
}

function matches(actual: unknown, expected: unknown): boolean {
  if (typeof actual === 'number' && typeof expected === 'number') {
    return Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected));
  }
  if (Array.isArray(expected))
    return (
      Array.isArray(actual) && actual.length === expected.length && expected.every((v, i) => matches(actual[i], v))
    );
  if (isObject(expected))
    return (
      isObject(actual) &&
      Object.keys(expected).length === Object.keys(actual).length &&
      Object.entries(expected).every(([key, value]) => Object.hasOwn(actual, key) && matches(actual[key], value))
    );
  return actual === expected;
}

export async function replay(text: string): Promise<Transfer> {
  requireValid(
    new TextEncoder().encode(text).length <= MAX_REVIEW_BYTES,
    'Review exceeds 256 KB. Use a single revision.',
  );
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(invalid);
  }
  requireValid(isObject(parsed) && isObject(parsed.revision) && isText(parsed.sha256, 64));
  const r = parsed.revision as Revision;
  requireValid(
    r.schema === 1 && r.engine === DESIGN_ENGINE_VERSION && r.unitRegistry === unitRegistry,
    'Replay unavailable for this schema, engine or unit registry. Keep the original file for a compatible release.',
  );
  requireValid(r.template === 'rack' || r.template === 'drive', 'Unknown design template. Replay unavailable.');
  requireValid((await seal(r)).sha256 === parsed.sha256, 'Checksum mismatch. The file changed after export.');
  requireValid(
    Object.keys(parsed).length === 2 &&
      Object.keys(r).length === 16 &&
      isText(r.id, 60) &&
      /^[a-f0-9-]{36}$/.test(r.id) &&
      isText(r.parentId, 60) &&
      (!r.parentId || /^[a-f0-9-]{36}$/.test(r.parentId)) &&
      isText(r.createdAt, 30) &&
      Number.isFinite(Date.parse(r.createdAt)) &&
      isText(r.title, 100) &&
      r.title.trim() &&
      isText(r.reviewer, 120) &&
      isText(r.rationale) &&
      isText(r.alternative) &&
      isText(r.issues) &&
      typeof r.redacted === 'boolean' &&
      ['draft', 'request changes', 'reviewed'].includes(r.decision),
  );
  requireValid(
    r.decision === 'draft' || (r.reviewer.trim() && r.rationale.trim()),
    'A review needs attribution and a rationale.',
  );
  requireValid(
    !r.redacted ||
      (r.decision === 'draft' &&
        !r.reviewer &&
        !r.rationale &&
        !r.alternative &&
        !r.issues &&
        !r.parentId &&
        r.title === 'Redacted design review'),
  );
  for (const c of [r.baseline, r.candidate]) {
    requireValid(
      isObject(c) &&
        Object.keys(c).length === 3 &&
        isObject(c.result) &&
        isObject(c.result.inputs) &&
        isObject(c.units) &&
        isObject(c.sources),
    );
    const fields = designFields[r.template];
    requireValid(
      Object.keys(c.result.inputs).length === fields.length &&
        fields.every((f) => Number.isFinite(c.result.inputs[f.id])),
    );
    requireValid(
      Object.entries(c.units).every(([id, unit]) => fields.find((f) => f.id === id)?.units.includes(unit)),
    );
    requireValid(!r.redacted || !Object.keys(c.sources).length);
    for (const [id, a] of Object.entries(c.sources)) {
      requireValid(
        fields.some((f) => f.id === id) &&
          isObject(a) &&
          Object.keys(a).length === 3 &&
          isText(a.owner, 120) &&
          isText(a.date, 10) &&
          (!a.date || /^\d{4}-\d{2}-\d{2}$/.test(a.date)) &&
          isText(a.source, 300),
      );
    }
    const verified = evaluateDesign(r.template, c.result.inputs);
    requireValid(
      c.result.equationVersion === verified.equationVersion && c.result.ruleVersion === verified.ruleVersion,
      'Replay unavailable for this equation or rule version.',
    );
    requireValid(
      verified.status !== 'invalid' && matches(c.result, verified),
      'Replay failed. The stored results, limits, links or warnings differ from the model.',
    );
  }
  return { revision: r, sha256: parsed.sha256 };
}

export async function saveReview(
  storage: Storage,
  file: Transfer,
  projectId: string,
  key = crypto.randomUUID(),
): Promise<LocalReview> {
  const verified = await replay(JSON.stringify(file));
  const record = { key, projectId, file: verified };
  const name = REVIEW_PREFIX + key;
  const existing = storage.getItem(name);
  if (existing !== null && existing !== JSON.stringify(record))
    throw new Error('A different revision already exists. Save a new copy.');
  storage.setItem(name, JSON.stringify(record));
  return record;
}

export async function listReviews(storage: Storage) {
  const records: LocalReview[] = [];
  let unreadable = 0;
  const allKeys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
  const keys = allKeys.filter((k): k is string => !!k?.startsWith(REVIEW_PREFIX));
  await Promise.all(
    keys.map(async (name) => {
      try {
        const item = JSON.parse(storage.getItem(name) ?? '');
        requireValid(isText(item.key, 60) && name === REVIEW_PREFIX + item.key && isText(item.projectId, 200));
        const file = await replay(JSON.stringify(item.file));
        records.push({ file, projectId: item.projectId, key: item.key });
      } catch {
        unreadable++;
      }
    }),
  );
  // A bundle's review collection becomes visible only when its new project exists.
  // An interrupted import can leave unreferenced bytes but never a partial review list.
  const collections = allKeys.filter((k): k is string => !!k?.startsWith(COLLECTION_PREFIX));
  if (collections.length) {
    let workspace: unknown;
    try {
      workspace = JSON.parse(storage.getItem(WORKSPACE_STORAGE_KEY) ?? 'null');
    } catch {
      // Leave standalone reviews accessible while the workspace is in recovery.
    }
    if (isWorkspaceDocument(workspace)) {
      for (const { id } of workspace.projects) {
        const collection = COLLECTION_PREFIX + id;
        if (!collections.includes(collection)) continue;
        try {
          const { items, sha256 } = JSON.parse(storage.getItem(collection) ?? 'null');
          requireValid(Array.isArray(items) && items.length > 0 && items.length <= MAX_COLLECTION_REVIEWS);
          requireValid(await contentSha256(items) === sha256);
          const verified = await Promise.all(items.map(async (item) => {
            requireValid(isText(item.key, 60) && item.projectId === id);
            return { key: item.key, projectId: id, file: await replay(JSON.stringify(item.file)) };
          }));
          requireValid(new Set(verified.map((item) => item.key)).size === verified.length);
          records.push(...verified);
        } catch {
          unreadable++;
        }
      }
    } else if (workspace !== null) unreadable++;
  }
  records.sort((a, b) => b.file.revision.createdAt.localeCompare(a.file.revision.createdAt));
  return { records, unreadable };
}
