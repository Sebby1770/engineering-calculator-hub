import assert from 'node:assert/strict';
import test from 'node:test';
import { stageDesign, readDesign } from '../src/lib/labTransfer.ts';
import { encodeSensor, sensorExamples } from '../src/lib/sensorPlan.ts';
import { prepareModel } from '../src/lib/labModels.ts';

const source = { kind: 'sensor', text: encodeSensor(sensorExamples[0], sensorExamples[1]), caseIndex: 1 };
const unrelated = 'unrelated.key';
function tab() {
  const entries = new Map([[unrelated, 'keep']]);
  const storage = {
    get length() {
      return entries.size;
    },
    key: (i) => [...entries.keys()][i] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  const copyKey = (id) => [...entries.keys()].find((key) => key.endsWith(id));
  return { storage, entries, copyKey };
}

test('each staged copy has an opaque tab-local reference and retains the exact pinned case', (t) => {
  t.mock.method(Date, 'now', () => 1_800_000_000_000);
  const { storage } = tab();
  const first = stageDesign(storage, source);
  const second = stageDesign(storage, { ...source, caseIndex: 0 });
  assert.match(first, /^\d{13}-[0-9a-f-]{36}$/);
  assert.notEqual(first, second);
  assert.deepEqual(readDesign(storage, first), source);
  assert.equal(prepareModel(readDesign(storage, first)).baseline.status, 'fail');
  assert.equal(prepareModel(readDesign(storage, second)).baseline.status, 'pass');
  assert.throws(() => readDesign(tab().storage, first), /unavailable/i);
  assert.equal(readDesign(storage, first).caseIndex, 1, 'Opening another copy does not consume the first');
});

test('reading a copy past one hour removes it, and new transfers sweep unused expired copies', (t) => {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now);
  const { storage, entries, copyKey } = tab();
  const first = stageDesign(storage, source);
  const stale = stageDesign(storage, source);
  now += 3_599_999;
  const fresh = stageDesign(storage, source);
  assert.deepEqual(readDesign(storage, first), source);
  now += 2;
  assert.throws(() => readDesign(storage, first), /unavailable/i);
  assert.equal(copyKey(first), undefined);
  const latest = stageDesign(storage, source);
  assert.equal(copyKey(stale), undefined);
  assert.deepEqual(readDesign(storage, fresh), source);
  assert.deepEqual(readDesign(storage, latest), source);
  assert.equal(entries.size, 3);
  assert.equal(entries.get(unrelated), 'keep');
});

test('the eighth copy remains accessible until a ninth write succeeds, preserving unrelated session values', (t) => {
  let now = 1_800_000_000_000;
  t.mock.method(Date, 'now', () => now++);
  const { storage, entries } = tab();
  const ids = Array.from({ length: 8 }, () => stageDesign(storage, source));
  const before = new Map(entries);
  const blocked = {
    ...storage,
    setItem() {
      throw new Error('quota');
    },
  };
  assert.throws(() => stageDesign(blocked, source), /quota/);
  assert.deepEqual(entries, before);
  for (let i = 0; i < 4; i++) ids.push(stageDesign(storage, source));
  for (const id of ids.slice(0, 4)) assert.throws(() => readDesign(storage, id), /unavailable/i);
  for (const id of ids.slice(4)) assert.deepEqual(readDesign(storage, id), source);
  assert.equal(entries.size, 9);
  assert.equal(entries.get(unrelated), 'keep');
});

test('malformed references and damaged session envelopes fail without reading another design', () => {
  const { storage, copyKey } = tab();
  const id = stageDesign(storage, source);
  const other = stageDesign(storage, source);
  for (const bad of ['', 'other', '../' + id, id + '!', unrelated, source.text])
    assert.throws(() => readDesign(storage, bad), /unavailable/i);
  const key = copyKey(id);
  for (const raw of [
    '{',
    'null',
    '{}',
    ...[
      { kind: 'constructor' },
      { kind: '__proto__' },
      { text: 5 },
      { caseIndex: -1 },
      { caseIndex: 1.1 },
      { caseIndex: '1' },
      { kind: ['sensor'] },
    ].map((change) => JSON.stringify({ ...source, ...change })),
  ]) {
    storage.setItem(key, raw);
    assert.throws(() => readDesign(storage, id), /unavailable/i);
  }
  assert.deepEqual(readDesign(storage, other), source);
  assert.equal(storage.getItem(unrelated), 'keep');
});
