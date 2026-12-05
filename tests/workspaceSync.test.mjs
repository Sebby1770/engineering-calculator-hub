import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkspaceDocument } from '../src/lib/workspace.ts';
import {
  canonicalJsonStringify,
  isPristineWorkspace,
  isWorkspaceRevision,
  parseWorkspaceSyncMetadata,
  summarizeWorkspaceRestore,
  workspaceDocumentsMatch,
  workspaceSyncFingerprint,
} from '../src/lib/workspaceSync.ts';

test('canonical JSON comparison ignores object key order', () => {
  assert.equal(
    canonicalJsonStringify({ z: 1, nested: { b: true, a: 'first' } }),
    canonicalJsonStringify({ nested: { a: 'first', b: true }, z: 1 }),
  );
});

test('workspace sync ignores device-local navigation but detects content changes', () => {
  const first = createWorkspaceDocument();
  const second = structuredClone(first);
  second.activeProjectId = 'another-device-selection';

  assert.equal(workspaceDocumentsMatch(first, second), true);
  second.projects[0].name = 'Changed design';
  assert.equal(workspaceDocumentsMatch(first, second), false);
  assert.notEqual(workspaceSyncFingerprint(first), workspaceSyncFingerprint(second));
});

test('pristine workspaces are distinguished from meaningful empty projects', () => {
  const pristine = createWorkspaceDocument();
  assert.equal(isPristineWorkspace(pristine), true);

  const renamed = structuredClone(pristine);
  renamed.projects[0].name = 'Motor sizing study';
  assert.equal(isPristineWorkspace(renamed), false);
});

test('workspace revisions reject unsafe and non-integral values', () => {
  assert.equal(isWorkspaceRevision(0), true);
  assert.equal(isWorkspaceRevision(1, false), true);
  assert.equal(isWorkspaceRevision(-1), false);
  assert.equal(isWorkspaceRevision(1.5), false);
  assert.equal(isWorkspaceRevision('1'), false);
  assert.equal(isWorkspaceRevision(Number.MAX_SAFE_INTEGER), false);
});

test('sync metadata parser fails closed', () => {
  assert.deepEqual(
    parseWorkspaceSyncMetadata({
      revision: 4,
      lastSyncedWorkspaceUpdatedAt: '2026-08-09T23:00:00.000Z',
      serverUpdatedAt: '2026-08-10T00:00:00.000Z',
    }),
    {
      revision: 4,
      lastSyncedWorkspaceUpdatedAt: '2026-08-09T23:00:00.000Z',
      serverUpdatedAt: '2026-08-10T00:00:00.000Z',
    },
  );
  assert.equal(parseWorkspaceSyncMetadata({ revision: '4' }), null);
  assert.equal(parseWorkspaceSyncMetadata({ revision: 4, lastSyncedWorkspaceUpdatedAt: '', serverUpdatedAt: 'never' }), null);
});

test('restore preview compares project metadata and calculation identities towards the archived version', () => {
  const base = createWorkspaceDocument();
  const project = base.projects[0];
  const entry = {
    id: 'capture', calculatorSlug: 'beam', calculatorTitle: 'Beam', result: '12 N',
    note: '', createdAt: project.createdAt, formula: 'F = ma',
  };
  project.entries = [entry, { ...entry, id: 'local-only' }];
  base.projects.push({ ...project, id: 'local-project', entries: [entry] });
  const archive = structuredClone(base);
  archive.projects = [
    { ...project, name: 'Earlier project name', status: 'reviewed', entries: [
      { ...entry, note: 'Bearing load' }, { ...entry, id: 'archived-only' },
    ] },
    { ...project, id: 'archived-project', entries: [entry] },
  ];
  const diff = summarizeWorkspaceRestore(base, archive);
  assert.deepEqual(diff.projects, { added: 1, removed: 1, updated: 1 });
  assert.deepEqual(diff.calculations, { added: 2, removed: 2, updated: 1 });
  assert.deepEqual(diff.details[0].metadata, ['name', 'review status']);
  assert.equal(diff.details[0].previousName, project.name);
  assert.equal(diff.projectOrderChanged, false);
});

test('preview ignores local navigation and autosave timestamps and recognizes reordered projects', () => {
  const base = createWorkspaceDocument();
  base.projects.push({ ...base.projects[0], id: 'second' });
  const archive = structuredClone(base);
  archive.activeProjectId = 'second';
  archive.projects[0].updatedAt = '2026-01-01T00:00:00Z';
  archive.updatedAt = archive.projects[0].updatedAt;
  archive.projects.reverse();
  const diff = summarizeWorkspaceRestore(base, archive);
  assert.equal(diff.projectOrderChanged, true);
  assert.deepEqual(diff.details, []);
});

test('preview flags ambiguous imported identities rather than merging duplicate records', () => {
  const archive = createWorkspaceDocument();
  archive.projects.push(archive.projects[0]);
  assert.equal(summarizeWorkspaceRestore(createWorkspaceDocument(), archive), null);
});
