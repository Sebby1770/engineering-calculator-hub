import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createWorkspaceDocument, createWorkspaceProject, linkWorkflowEvidence, projectDocument,
  tryAddCalculation, workspaceTemplates, WORKSPACE_STORAGE_KEY,
} from '../src/lib/workspace.ts';
import { encodeRow, exampleRow } from '../src/lib/rowCapacity.ts';
import { listSavedPlans, PLAN_PREFIX, savePlan } from '../src/lib/savedPlans.ts';
import { defaultDesignInputs, evaluateDesign } from '../src/lib/designEngine.ts';
import {
  COLLECTION_PREFIX, createRevision, listReviews, saveReview, seal,
} from '../src/lib/designReview.ts';
import {
  MAX_BUNDLE_BYTES, encodeProjectBundle, importProjectBundle, readProjectBundle,
} from '../src/lib/projectBundle.ts';

function device(current = createWorkspaceDocument()) {
  const records = new Map([[WORKSPACE_STORAGE_KEY, JSON.stringify(current)]]);
  return {
    get length() { return records.size; },
    key: (i) => [...records.keys()][i],
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
    read: () => JSON.parse(records.get(WORKSPACE_STORAGE_KEY)),
    snapshot: () => [...records],
  };
}

function exampleProject() {
  const project = createWorkspaceProject('test', workspaceTemplates[0]);
  const [step] = project.workflow;
  const saved = tryAddCalculation(projectDocument(project), {
    calculatorSlug: step.calculatorSlug, calculatorTitle: 'Divider', result: '3 V', formula: 'V',
  }).document.projects[0];
  const linked = linkWorkflowEvidence(saved, step.id, saved.entries[0].id);
  linked.status = 'reviewed';
  linked.entries[0].reviewStatus = 'reviewed';
  linked.entries[0].note = 'Project note';
  return linked;
}

async function revision(project, parentId = '', template = 'rack') {
  const inputs = defaultDesignInputs(template);
  const proposal = template === 'rack' ? { ...inputs, powerKw: 90, flowKgS: 1.9 } : { ...inputs, teeth2: 60 };
  const units = {};
  const sources = { [Object.keys(inputs)[0]]: { source: 'Private test', owner: 'Engineer', date: '2026-03-01' } };
  const review = createRevision({
    template, title: 'Private review', rationale: 'Private rationale', alternative: '', reviewer: 'Private reviewer',
    baseline: { result: evaluateDesign(template, inputs), sources, units },
    candidate: { result: evaluateDesign(template, proposal), sources, units },
    issues: '', decision: 'request changes',
  }, parentId);
  return { key: crypto.randomUUID(), projectId: project.id, file: await seal(review) };
}

test('a single file restores linked calculations and both workbench models on a clean device', async () => {
  const original = exampleProject();
  const first = await revision(original);
  const child = await revision(original, first.file.revision.id);
  const drive = await revision(original, '', 'drive');
  const text = await encodeProjectBundle(original, [child, drive, first]);
  const { manifest } = await readProjectBundle(text);
  assert.equal(manifest.project.bytes, Buffer.byteLength(JSON.stringify(original)));
  assert.equal(manifest.reviews[0].sha256, child.file.sha256);
  assert.deepEqual(manifest.outsideParents, []);
  const storage = device();
  const previous = storage.read();
  const next = await importProjectBundle(storage, previous, text);
  assert.deepEqual(storage.read().projects[0], previous.projects[0]);
  const imported = next.projects[1];
  assert.equal(imported.id, next.activeProjectId);
  assert.notEqual(imported.id, original.id);
  assert.equal(imported.status, 'draft');
  assert.equal(imported.entries[0].reviewStatus, 'draft');
  assert.equal(imported.workflow[0].evidenceId, imported.entries[0].id);
  assert.notEqual(imported.entries[0].id, original.entries[0].id);
  assert.doesNotMatch(JSON.stringify(storage.read()), /Private/);
  const { records, unreadable } = await listReviews(storage);
  assert.equal(unreadable, 0);
  assert.equal(records.length, 3);
  for (const source of [child, drive, first]) {
    const saved = records.find((item) => item.file.revision.id === source.file.revision.id);
    assert.deepEqual(saved.file, source.file);
    assert.notEqual(saved.key, source.key);
    assert.equal(saved.projectId, imported.id);
  }
  assert.equal(child.file.revision.candidate.result.checks.find((c) => c.id === 'rangeAir').margin, -2.5);

  const second = await importProjectBundle(storage, next, text);
  const twice = (await listReviews(storage)).records;
  assert.equal(new Set(twice.map((record) => record.key)).size, 6);
  assert.equal(twice.filter((record) => record.projectId === second.activeProjectId).length, 3);
  assert.notEqual(second.activeProjectId, imported.id);
});

test('omissions are explicit and redaction applies only to workbench info', async () => {
  const project = exampleProject();
  const parent = await revision(project);
  const child = await revision(project, parent.file.revision.id);
  const selected = await readProjectBundle(await encodeProjectBundle(project, [child], 2));
  assert.equal(selected.manifest.omitted, 2);
  assert.deepEqual(selected.manifest.outsideParents, [parent.file.revision.id]);
  const redacted = await encodeProjectBundle(project, [child], 2, true);
  assert.doesNotMatch(redacted, /Private/);
  assert.match(redacted, /Project note/);
  const result = await readProjectBundle(redacted);
  assert.deepEqual(result.manifest.outsideParents, []);
  assert.equal(result.reviews[0].revision.redacted, true);
  assert.equal(result.reviews[0].revision.decision, 'draft');
  assert.equal(result.reviews[0].revision.id, child.file.revision.id);
  assert.equal(child.file.revision.redacted, false);
});

test('invalid manifests, damaged reviews and unsupported data never change local work', async () => {
  const storage = device();
  const project = exampleProject();
  const review = await revision(project);
  const text = await encodeProjectBundle(project, [review]);
  const before = storage.snapshot();
  for (const mutate of [
    (record) => record.format = 'vNext',
    (record) => record.project.workflow[0].evidenceId = 'missing',
    (record) => record.project.name = 'Renamed',
    (record) => record.manifest.omitted++,
    (record) => record.reviews.pop(),
    (record) => record.reviews[0].revision.title = 'Replacement',
    (record) => record.reviews[0].revision.engine = '100',
  ]) {
    const changed = JSON.parse(text);
    mutate(changed);
    await assert.rejects(importProjectBundle(storage, storage.read(), JSON.stringify(changed)));
    assert.deepEqual(storage.snapshot(), before);
  }
  const forged = JSON.parse(text);
  forged.reviews[0].revision.candidate.result.status = 'pass';
  forged.reviews[0] = await seal(forged.reviews[0].revision);
  await assert.rejects(importProjectBundle(storage, storage.read(), JSON.stringify(forged)), /Replay failed/);
  assert.deepEqual(storage.snapshot(), before);
  await assert.rejects(readProjectBundle(' '.repeat(MAX_BUNDLE_BYTES + 1)), /2 MB/);
  await assert.rejects(readProjectBundle('{'), /Invalid/);
  await assert.rejects(encodeProjectBundle(project, Array(33).fill(review)), /32/);
  await assert.rejects(encodeProjectBundle(project, [review, review]), /one copy/);
  await assert.rejects(encodeProjectBundle(project, [{ ...review, projectId: 'other' }]), /this project/);
  const cycle = await seal({ ...review.file.revision, parentId: review.file.revision.id });
  await assert.rejects(encodeProjectBundle(project, [{ ...review, file: cycle }]), /links back/);
});

test('interrupted imports, quota errors and stale writes expose no partial copy', async () => {
  const project = exampleProject();
  const original = await revision(project);
  const storage = device(projectDocument(project));
  await saveReview(storage, original.file, project.id);
  const text = await encodeProjectBundle(project, [original]);
  const before = storage.snapshot();
  const put = storage.setItem;
  for (const failAt of [COLLECTION_PREFIX, WORKSPACE_STORAGE_KEY]) {
    storage.setItem = (key, value) => {
      if (key.startsWith(failAt)) throw new Error('Quota exceeded');
      put(key, value);
    };
    await assert.rejects(importProjectBundle(storage, storage.read(), text), /Quota|storage/);
    assert.deepEqual(storage.snapshot(), before);
  }
  storage.setItem = put;
  const stale = storage.read();
  const changed = storage.read();
  changed.projects[0].name = 'Other tab';
  put(WORKSPACE_STORAGE_KEY, JSON.stringify(changed));
  await assert.rejects(importProjectBundle(storage, stale, text), /changed/);
  assert.deepEqual(storage.read(), changed);
  assert.equal(storage.length, 2);

  // Simulate interruption after staging but before the workspace switch.
  put(COLLECTION_PREFIX + 'interrupted', JSON.stringify([{ ...original, projectId: 'interrupted' }]));
  assert.equal((await listReviews(storage)).records.length, 1);
  const results = await Promise.allSettled([
    importProjectBundle(storage, changed, text), importProjectBundle(storage, changed, text),
  ]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(storage.read().projects.length, 2);
  assert.equal((await listReviews(storage)).records.length, 2);
});

test('a damaged collection stays intact and isolated from standalone reviews', async () => {
  const storage = device();
  const project = exampleProject();
  const parent = await revision(project);
  const child = await revision(project, parent.file.revision.id);
  await saveReview(storage, parent.file, project.id);
  const text = await encodeProjectBundle(project, [parent, child]);
  const imported = await importProjectBundle(storage, storage.read(), text);
  const name = COLLECTION_PREFIX + imported.activeProjectId;
  const collection = JSON.parse(storage.getItem(name));
  collection.items.pop();
  storage.setItem(name, JSON.stringify(collection));
  const before = storage.snapshot();
  const { records, unreadable } = await listReviews(storage);
  assert.equal(records.length, 1);
  assert.equal(records[0].projectId, project.id);
  assert.equal(unreadable, 1);
  assert.deepEqual(storage.snapshot(), before);
});

test('a project-only bundle does not create a review store and cannot exceed project capacity', async () => {
  const storage = device();
  const text = await encodeProjectBundle(exampleProject(), []);
  await importProjectBundle(storage, storage.read(), text);
  assert.equal(storage.length, 1);
  const full = storage.read();
  while (full.projects.length < 100) full.projects.push(createWorkspaceProject());
  const atLimit = device(full);
  await assert.rejects(importProjectBundle(atLimit, full, text), /100-project/);
  assert.equal(atLimit.getItem(WORKSPACE_STORAGE_KEY), JSON.stringify(full));
});

test('mixed review and plan bundles roll back every staged record on interruption', async () => {
  const project = exampleProject();
  const review = await revision(project);
  const storage = device(projectDocument(project));
  for (const name of ['Row A', 'Row B']) {
    await savePlan(storage, project.id, 'capacity', name, encodeRow({ ...exampleRow(), name }, []));
  }
  const { records } = await listSavedPlans(storage, project.id);
  const text = await encodeProjectBundle(project, [review], 0, true, records);
  assert.doesNotMatch(text, /Private/);
  const before = storage.snapshot();
  const put = storage.setItem;
  for (const failAt of [PLAN_PREFIX, COLLECTION_PREFIX, WORKSPACE_STORAGE_KEY]) {
    let hits = 0;
    storage.setItem = (key, value) => {
      if (key.startsWith(failAt) && ++hits === (failAt === PLAN_PREFIX ? 2 : 1)) throw new Error('Quota exceeded');
      put(key, value);
    };
    await assert.rejects(importProjectBundle(storage, storage.read(), text), /Quota|storage/);
    assert.deepEqual(storage.snapshot(), before);
  }
  storage.setItem = put;
  const draft = await importProjectBundle(storage, storage.read(), text);
  const { records: imported } = await listSavedPlans(storage, draft.activeProjectId);
  assert.deepEqual(imported.map(({ snapshot }) => snapshot), records.map(({ snapshot }) => snapshot));
  assert.equal((await listReviews(storage)).records[0].projectId, draft.activeProjectId);
});
