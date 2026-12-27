import { isWorkspaceDocument, WORKSPACE_STORAGE_KEY } from './workspace.ts';

export const PLAN_PREFIX = 'engcalc.plan.v1.';
export const planners = {
  capacity: { name: 'Row capacity', pathname: '/capacity' },
  facility: { name: 'Facility', pathname: '/facility' },
  battery: { name: 'Battery mission', pathname: '/battery' },
  beam: { name: 'Beam planner', pathname: '/beam' },
  sensor: { name: 'Sensor signal chain', pathname: '/sensor' },
};
export type PlanKind = keyof typeof planners;
export type SavedPlan = Readonly<{
  id: string;
  kind: PlanKind;
  title: string;
  createdAt: string;
  text: string;
  sha256: string;
}>;
export type LocalPlan = { projectId: string; snapshot: SavedPlan };

const invalid = 'Invalid plan snapshot. Keep the original file for recovery.';
const missing = 'This plan is unavailable in this browser. Open the project or import its bundle.';
const validId = (id: unknown) => typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

// Each planner owns validation of its portable inputs, pinned scenarios, versions and byte limit.
// Loading a project without plans should not load all simulation engines.
async function validatePlan({ kind, text, title }: Pick<SavedPlan, 'kind' | 'text' | 'title'>) {
  if (typeof title !== 'string' || !title.trim() || title.length > 120 || /[\p{Cc}\p{Bidi_Control}]/u.test(title)) {
    throw new Error('Enter a snapshot name of 1 to 120 characters without control characters.');
  }
  if (typeof text !== 'string') throw new Error(invalid);
  switch (kind) {
    case 'capacity': (await import('./rowCapacity.ts')).decodeRow(text); break;
    case 'facility': (await import('./facility.ts')).decodeFacility(text); break;
    case 'beam': (await import('./beamPlan.ts')).decodeBeam(text); break;
    case 'sensor': (await import('./sensorPlan.ts')).decodeSensor(text); break;
    case 'battery': (await import('./batteryMission.ts')).decodeMission(text); break;
    default: throw new Error(invalid);
  }
}

export async function verifyPlan(value: unknown): Promise<SavedPlan> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 6) {
    throw new Error(invalid);
  }
  const { id, createdAt, kind, title, text, sha256 } = value as SavedPlan;
  if (!validId(id) || typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
    new Date(createdAt).toISOString() !== createdAt || typeof sha256 !== 'string') throw new Error(invalid);
  const payload = { id, createdAt, kind, title, text };
  await validatePlan(payload);
  const { contentSha256 } = await import('./designReview.ts');
  if (sha256 !== await contentSha256(payload)) throw new Error('Plan checksum mismatch. Keep the original file.');
  return { ...payload, sha256 };
}

function currentProject(storage: Storage, projectId: string) {
  const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
  if (!raw) throw new Error(missing);
  const workspace: unknown = JSON.parse(raw);
  if (!isWorkspaceDocument(workspace)) throw new Error('Open Workspace to recover your projects.');
  const project = workspace.projects.find(({ id }) => id === projectId);
  if (!project) throw new Error('This project is unavailable. Check the local workspace and try again.');
  return project;
}

// One key per immutable snapshot isolates damaged records and avoids read-modify-write races.
// Project IDs are quoted so prefixes never overlap, including after legacy workspace imports.
function prefix(projectId: string) {
  return PLAN_PREFIX + JSON.stringify(projectId) + '.';
}

export function planKey(projectId: string, id: string) {
  if (!validId(id)) throw new Error(invalid);
  return prefix(projectId) + id;
}

export function projectPlanKeys(storage: Storage, projectId: string) {
  const start = prefix(projectId);
  return Array.from({ length: storage.length }, (_, i) => storage.key(i))
    .filter((key): key is string => !!key?.startsWith(start));
}

export async function savePlan(
  storage: Storage, projectId: string, kind: PlanKind, title: string, text: string,
) {
  const payload = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), kind, title: title.trim(), text };
  await validatePlan(payload);
  const { contentSha256 } = await import('./designReview.ts');
  const snapshot = { ...payload, sha256: await contentSha256(payload) };
  const key = planKey(projectId, snapshot.id);
  // Recheck membership after asynchronous validation. A stale picker must not create an orphan.
  const project = currentProject(storage, projectId);
  if (storage.getItem(key) !== null) throw new Error('Plan ID conflict. Save a new snapshot.');
  storage.setItem(key, JSON.stringify(snapshot));
  return { project, snapshot };
}

async function readSnapshot(storage: Storage, projectId: string, key: string) {
  const raw = storage.getItem(key);
  if (raw === null) throw new Error(missing);
  const snapshot = await verifyPlan(JSON.parse(raw));
  if (key !== planKey(projectId, snapshot.id)) throw new Error(invalid);
  return snapshot;
}

export async function loadSavedPlan(storage: Storage, projectId: string, id: string, kind: PlanKind) {
  currentProject(storage, projectId);
  const snapshot = await readSnapshot(storage, projectId, planKey(projectId, id));
  if (kind !== snapshot.kind) throw new Error('This snapshot belongs to a different planner. Open it from Workspace.');
  return snapshot;
}

export async function listSavedPlans(storage: Storage, projectId: string) {
  currentProject(storage, projectId);
  const records: LocalPlan[] = [];
  const recovery: string[] = [];
  await Promise.all(projectPlanKeys(storage, projectId).map(async (key) => {
    try {
      records.push({ projectId, snapshot: await readSnapshot(storage, projectId, key) });
    } catch {
      const original = storage.getItem(key);
      if (original !== null) recovery.push(original);
    }
  }));
  records.sort((a, b) => b.snapshot.createdAt.localeCompare(a.snapshot.createdAt));
  return { records, recovery };
}

export function removeSavedPlan(storage: Storage, { projectId, snapshot }: LocalPlan) {
  currentProject(storage, projectId);
  const key = planKey(projectId, snapshot.id);
  if (storage.getItem(key) !== JSON.stringify(snapshot)) throw new Error('The saved plan changed. Refresh before deleting.');
  storage.removeItem(key);
}
