import type { WorkspaceDocument } from '@/lib/workspace';

export const WORKSPACE_SYNC_METADATA_PREFIX = 'engcalc.workspace.sync.v1';
export const MAX_WORKSPACE_REVISION = Number.MAX_SAFE_INTEGER - 1;

export interface WorkspaceSyncMetadata {
  revision: number;
  lastSyncedWorkspaceUpdatedAt: string;
  serverUpdatedAt: string | null;
}

function normalizeJson(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map((item) => normalizeJson(item));
  if (typeof value !== 'object') return null;

  const normalized: Record<string, unknown> = {};
  for (const key of Object.keys(value).sort()) {
    const item = (value as Record<string, unknown>)[key];
    if (item !== undefined) normalized[key] = normalizeJson(item);
  }
  return normalized;
}

// PostgreSQL jsonb may return object keys in a different order from the
// browser. Canonical ordering prevents false conflicts after a lost response.
export function canonicalJsonStringify(value: unknown) {
  return JSON.stringify(normalizeJson(value));
}

// The selected project is device-local navigation state. It must not create a
// cloud revision or a cross-device conflict merely because a user browsed.
export function workspaceSyncFingerprint(document: WorkspaceDocument) {
  return canonicalJsonStringify({
    schemaVersion: document.schemaVersion,
    updatedAt: document.updatedAt,
    projects: document.projects,
  });
}

export function workspaceDocumentsMatch(
  first: WorkspaceDocument,
  second: WorkspaceDocument,
) {
  return workspaceSyncFingerprint(first) === workspaceSyncFingerprint(second);
}

export function isPristineWorkspace(document: WorkspaceDocument) {
  if (document.projects.length !== 1) return false;
  const project = document.projects[0];
  return (
    project.name === 'My first design' &&
    project.description === 'Collect related calculations, assumptions, and design decisions here.' &&
    (project.status === undefined || project.status === 'draft') &&
    project.reviewedBy === undefined &&
    project.reviewedAt === undefined &&
    project.workflow === undefined &&
    project.entries.length === 0
  );
}

export function isWorkspaceRevision(value: unknown, allowZero = true): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value <= MAX_WORKSPACE_REVISION &&
    value >= (allowZero ? 0 : 1)
  );
}

export function workspaceSyncMetadataKey(userId: string) {
  return `${WORKSPACE_SYNC_METADATA_PREFIX}:${userId}`;
}

export function parseWorkspaceSyncMetadata(value: unknown): WorkspaceSyncMetadata | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const candidate = value as Record<string, unknown>;
  if (
    !isWorkspaceRevision(candidate.revision) ||
    typeof candidate.lastSyncedWorkspaceUpdatedAt !== 'string' ||
    !Number.isFinite(Date.parse(candidate.lastSyncedWorkspaceUpdatedAt)) ||
    (candidate.serverUpdatedAt !== null &&
      (typeof candidate.serverUpdatedAt !== 'string' ||
        !Number.isFinite(Date.parse(candidate.serverUpdatedAt))))
  ) {
    return null;
  }
  return {
    revision: candidate.revision,
    lastSyncedWorkspaceUpdatedAt: candidate.lastSyncedWorkspaceUpdatedAt,
    serverUpdatedAt: candidate.serverUpdatedAt,
  };
}

type RestoreChange = 'added' | 'removed' | 'updated';
type RestoreCounts = Record<RestoreChange, number>;

interface RestoreProject {
  id: string;
  name: string;
  previousName?: string;
  status: RestoreChange;
  metadata: string[];
  calculations: RestoreCounts;
}

function emptyCounts(): RestoreCounts {
  return { added: 0, removed: 0, updated: 0 };
}

function uniqueById<T extends { id: string }>(items: T[]) {
  const map = new Map(items.map(item => [item.id, item]));
  return map.size === items.length ? map : null;
}

// Compare shared IDs only, so a newly added first item is not also a reorder.
function orderChanged<T>(before: Map<string, T>, after: Map<string, T>) {
  const oldOrder = [...before.keys()].filter(id => after.has(id));
  const newOrder = [...after.keys()].filter(id => before.has(id));
  return oldOrder.some((id, index) => id !== newOrder[index]);
}

export function summarizeWorkspaceRestore(local: WorkspaceDocument, archive: WorkspaceDocument) {
  const before = uniqueById(local.projects);
  const after = uniqueById(archive.projects);
  if (!before || !after) return null;
  const projects = emptyCounts();
  const calculations = emptyCounts();
  const details: RestoreProject[] = [];

  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const current = before.get(id);
    const restored = after.get(id);
    const previousEntries = uniqueById(current?.entries ?? []);
    const nextEntries = uniqueById(restored?.entries ?? []);
    if (!previousEntries || !nextEntries) return null;
    const counts = emptyCounts();
    for (const [entryId, entry] of nextEntries) {
      const previous = previousEntries.get(entryId);
      if (!previous) counts.added++;
      else if (canonicalJsonStringify(entry) !== canonicalJsonStringify(previous)) counts.updated++;
    }
    for (const entryId of previousEntries.keys()) {
      if (!nextEntries.has(entryId)) counts.removed++;
    }

    const metadata: string[] = [];
    if (current && restored) {
      if (current.name !== restored.name) metadata.push('name');
      if (current.description !== restored.description) metadata.push('description');
      if ((current.status ?? 'draft') !== (restored.status ?? 'draft')) metadata.push('review status');
      if (current.reviewedBy !== restored.reviewedBy || current.reviewedAt !== restored.reviewedAt) metadata.push('review record');
      if (current.createdAt !== restored.createdAt) metadata.push('creation date');
      if (canonicalJsonStringify(current.workflow ?? []) !== canonicalJsonStringify(restored.workflow ?? [])) metadata.push('workflow');
      if (orderChanged(previousEntries, nextEntries)) metadata.push('calculation order');
      if (!metadata.length && !counts.added && !counts.removed && !counts.updated) continue;
    }
    const status = !current ? 'added' : !restored ? 'removed' : 'updated';
    projects[status]++;
    calculations.added += counts.added;
    calculations.removed += counts.removed;
    calculations.updated += counts.updated;
    details.push({
      id, name: (restored ?? current)!.name, previousName: current && restored && restored.name !== current.name ? current.name : undefined,
      status, metadata, calculations: counts,
    });
  }
  return { projects, calculations, details, projectOrderChanged: orderChanged(before, after) };
}
