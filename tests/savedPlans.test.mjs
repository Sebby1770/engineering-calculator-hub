import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWorkspaceDocument, createWorkspaceProject, WORKSPACE_STORAGE_KEY } from '../src/lib/workspace.ts';
import { encodeRow, exampleRow } from '../src/lib/rowCapacity.ts';
import { encodeMission, missions } from '../src/lib/batteryMission.ts';
import { encodeBeam, exampleBeam } from '../src/lib/beamPlan.ts';
import { encodeSensor, exampleSensor } from '../src/lib/sensorPlan.ts';
import { encodeFacility, exampleFacility } from '../src/lib/facility.ts';
import { contentSha256 } from '../src/lib/designReview.ts';
import {
  listSavedPlans, loadSavedPlan, planKey, projectPlanKeys, removeSavedPlan, savePlan,
} from '../src/lib/savedPlans.ts';
import {
  BUNDLE_FORMAT, PLAN_BUNDLE_FORMAT, encodeProjectBundle, importProjectBundle, readProjectBundle,
} from '../src/lib/projectBundle.ts';

function device() {
  const workspace = createWorkspaceDocument();
  const [project] = workspace.projects;
  const other = createWorkspaceProject('Separate project');
  workspace.projects.push(other);
  const records = new Map([[WORKSPACE_STORAGE_KEY, JSON.stringify(workspace)]]);
  const storage = {
    get length() { return records.size; },
    key: (i) => [...records.keys()][i],
    getItem: (key) => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  };
  return { storage, workspace, project, other };
}

const samples = {
  beam: encodeBeam({ ...exampleBeam(), depthMm: 160 }, exampleBeam()),
  sensor: encodeSensor({ ...exampleSensor(), maxV: 6 }, exampleSensor()),
  capacity: encodeRow({ ...exampleRow(), airKw: 156 }, [exampleRow()]),
  battery: encodeMission(missions[0], missions[1]),
  facility: encodeFacility({ ...exampleFacility(), reservePct: 10 }, [exampleFacility()]),
};

test('all five planners round-trip pinned inputs through a new project without changing backup or cloud data', async () => {
  const { storage, project, workspace, other } = device();
  for (const [kind, text] of Object.entries(samples)) {
    await savePlan(storage, project.id, kind, 'Test · ' + kind, text);
  }
  assert.deepEqual((await listSavedPlans(storage, other.id)).records, []);
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), JSON.stringify(workspace));
  const { records } = await listSavedPlans(storage, project.id);
  assert.equal(records.length, 5);
  const text = await encodeProjectBundle(project, [], 0, false, records);
  assert.equal(JSON.parse(text).format, PLAN_BUNDLE_FORMAT);
  const { manifest, plans } = await readProjectBundle(text);
  assert.deepEqual(plans, records.map(({ snapshot }) => snapshot));
  for (const [i, plan] of plans.entries()) {
    assert.equal(manifest.plans[i].bytes, Buffer.byteLength(plan.text));
    assert.equal(manifest.plans[i].sha256, plan.sha256);
  }
  const copy = await importProjectBundle(storage, workspace, text);
  assert.notEqual(copy.activeProjectId, project.id);
  assert.doesNotMatch(JSON.stringify(copy), /Test · |airKw|capacityAh/);
  for (const { snapshot } of records) {
    const { id, kind } = snapshot;
    const opened = await loadSavedPlan(storage, copy.activeProjectId, id, kind);
    assert.equal(opened.text, samples[kind]);
    await assert.rejects(loadSavedPlan(storage, other.id, id, kind), /unavailable/);
    removeSavedPlan(storage, { projectId: copy.activeProjectId, snapshot });
    await assert.rejects(loadSavedPlan(storage, copy.activeProjectId, id, kind), /unavailable/);
    assert.deepEqual(await loadSavedPlan(storage, project.id, id, kind), snapshot);
  }
  assert.deepEqual(projectPlanKeys(storage, copy.activeProjectId), []);
  const legacy = JSON.parse(await encodeProjectBundle(project, [], 0, false, []));
  assert.equal(legacy.format, BUNDLE_FORMAT);
  assert.deepEqual(Object.keys(legacy), ['format', 'manifest', 'sha256', 'project', 'reviews']);
  assert.equal('plans' in legacy.manifest, false);
});

test('failed saves, damaged snapshots and stale delete requests preserve original bytes and other records', async () => {
  const { storage, project } = device();
  const save = (title, text = samples.battery, kind = 'battery') => savePlan(storage, project.id, kind, title, text);
  await Promise.all([save('First'), save('Second')]);
  const { records } = await listSavedPlans(storage, project.id);
  assert.equal(records.length, 2);
  const [bad, good] = records;
  const key = planKey(project.id, bad.snapshot.id);
  const broken = JSON.stringify({ ...bad.snapshot, title: 'Unexpected change' });
  storage.setItem(key, broken);
  assert.throws(() => removeSavedPlan(storage, bad), /changed/);
  await assert.rejects(loadSavedPlan(storage, project.id, bad.snapshot.id, 'battery'), /checksum/);
  await assert.rejects(loadSavedPlan(storage, project.id, good.snapshot.id, 'capacity'), /different planner/);
  await assert.rejects(savePlan(storage, 'removed', 'battery', 'Lost', samples.battery), /unavailable/);
  for (const title of [' ', 'x'.repeat(121), 'bad\u202Ename', 'bad\0name']) await assert.rejects(save(title), /snapshot name/);
  await assert.rejects(save('Wrong kind', samples.capacity));
  await assert.rejects(save('Unknown', samples.capacity, 'constructor'));
  await assert.rejects(save('Invalid JSON', '{'));
  await assert.rejects(save('Too large', ' '.repeat(64_001)));
  storage.setItem = () => { throw new DOMException('Storage is full', 'QuotaExceededError'); };
  await assert.rejects(save('Third'), { name: 'QuotaExceededError' });
  assert.deepEqual(await listSavedPlans(storage, project.id), { records: [good], recovery: [broken] });
  assert.equal(storage.getItem(key), broken);
});

test('a missing, switched or malformed workspace cannot silently adopt or overwrite plans', async () => {
  const { storage, workspace, project } = device();
  const pending = savePlan(storage, project.id, 'capacity', 'Original', samples.capacity);
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(createWorkspaceDocument()));
  await assert.rejects(pending, /unavailable/);
  assert.equal(storage.length, 1);
  storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(workspace));
  const { snapshot } = await savePlan(storage, project.id, 'capacity', 'Original', samples.capacity);
  for (const raw of ['{}', '{', 'null']) {
    storage.setItem(WORKSPACE_STORAGE_KEY, raw);
    await assert.rejects(savePlan(storage, project.id, 'capacity', 'Second', samples.capacity));
    await assert.rejects(loadSavedPlan(storage, project.id, snapshot.id, 'capacity'));
    assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), raw);
    assert.equal(storage.length, 2);
  }
});

test('forged and oversized plan selections fail before publishing a draft', async () => {
  const { storage, project, workspace, other } = device();
  await savePlan(storage, project.id, 'facility', 'Hall A', samples.facility);
  const { records } = await listSavedPlans(storage, project.id);
  const encode = (plans) => encodeProjectBundle(project, [], 0, false, plans);
  await assert.rejects(encode([{ ...records[0], projectId: other.id }]), /this project/);
  await assert.rejects(encode([...records, ...records]), /one copy/);
  await assert.rejects(encode(Array(33).fill(records[0])), /32/);
  const subset = await encodeProjectBundle(project, [], 0, false, records, 2);
  assert.equal((await readProjectBundle(subset)).manifest.omittedPlans, 2);
  const text = await encode(records);
  for (const mutate of [
    (file) => file.format = BUNDLE_FORMAT,
    (file) => file.manifest.plans[0].bytes++,
    (file) => file.manifest.omittedPlans++,
    (file) => file.plans.pop(),
    (file) => file.plans[0].extra = true,
    (file) => file.plans[0].createdAt = '2026',
    (file) => file.plans[0].kind = 'battery',
    (file) => file.plans[0].title = 'Changed',
    (file) => file.plans[0].id = '../other-key',
    (file) => file.plans[0].text = samples.capacity,
  ]) {
    const file = JSON.parse(text);
    mutate(file);
    await assert.rejects(importProjectBundle(storage, workspace, JSON.stringify(file)));
  }
  // A matching digest cannot bypass a planner's validation, even if the manifest is also resealed.
  const forged = JSON.parse(text);
  const invalid = JSON.parse(samples.facility);
  invalid.plan.power.units = -1;
  const payload = forged.plans[0];
  delete payload.sha256;
  payload.text = JSON.stringify(invalid);
  payload.sha256 = await contentSha256(payload);
  forged.manifest.plans[0].sha256 = payload.sha256;
  forged.manifest.plans[0].bytes = Buffer.byteLength(payload.text);
  forged.sha256 = await contentSha256(forged.manifest);
  await assert.rejects(importProjectBundle(storage, workspace, JSON.stringify(forged)), /Power|modules/);
  assert.equal(storage.length, 2);
  assert.equal(storage.getItem(WORKSPACE_STORAGE_KEY), JSON.stringify(workspace));
});
