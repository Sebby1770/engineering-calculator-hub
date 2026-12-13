import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultDesignInputs, evaluateDesign } from '../src/lib/designEngine.ts';
import {
  createRevision,
  seal,
  replay,
  redactReview,
  saveReview,
  listReviews,
  REVIEW_PREFIX,
} from '../src/lib/designReview.ts';

function example(template = 'rack') {
  const inputs = defaultDesignInputs(template);
  const candidate = template === 'rack' ? { ...inputs, powerKw: 90, flowKgS: 1.9 } : { ...inputs, teeth2: 60 };
  const field = Object.keys(inputs)[0];
  const evidence = {
    units: template === 'rack' ? { powerKw: 'W' } : {},
    sources: { [field]: { owner: 'Private name', source: 'Private lab', date: '2026-03-05' } },
  };
  return createRevision({
    template,
    title: 'Private rack',
    decision: 'request changes',
    reviewer: 'Private reviewer',
    baseline: { ...evidence, result: evaluateDesign(template, inputs) },
    candidate: { ...evidence, result: evaluateDesign(template, candidate) },
    rationale: 'Private rationale',
    alternative: 'Private vendor',
    issues: 'Private note',
  });
}

const read = async (revision) => replay(JSON.stringify(await seal(revision)));
function memory() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i],
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
  };
}

for (const t of ['rack', 'drive']) {
  test(t + ' replays both runs, their original inputs, links, warnings and outcome', async () => {
    const r = example(t);
    const file = await read(r);
    assert.deepEqual(file.revision, r);
    assert.equal(file.revision.candidate.result.status, 'fail');
    assert.equal(file.revision.baseline.result.status, 'pass');
    assert.equal(file.sha256.length, 64);
    const reordered = Object.fromEntries(Object.entries(r).reverse());
    assert.equal((await seal(reordered)).sha256, file.sha256);
  });
}
test('integrity check rejects a changed note, and numeric replay rejects rehashed changes', async () => {
  const file = await seal(example());
  file.revision.issues = 'overwritten';
  await assert.rejects(replay(JSON.stringify(file)), /Checksum/);
  for (const mutate of [
    (r) => (r.checks[0].margin += 1),
    (r) => (r.status = 'pass'),
    (r) => (r.inputs.powerKw = 60),
    (r) => (r.metrics[0].value *= 1000),
    (r) => r.links.pop(),
    (r) => (r.warnings = []),
    (r) => (r.reasons = []),
  ]) {
    const r = example();
    mutate(r.candidate.result);
    await assert.rejects(read(r), /Replay failed/);
  }
});
test('new versions, incomplete evidence, unsupported units and invalid files cannot be imported', async () => {
  for (const mutate of [
    (r) => (r.schema = 2),
    (r) => (r.engine = '99'),
    (r) => (r.unitRegistry = '99'),
    (r) => (r.candidate.result.ruleVersion = 'old'),
    (r) => (r.candidate.result.equationVersion = 'other'),
    (r) => (r.candidate.units.powerKw = 'kg'),
    (r) => (r.candidate.result.inputs = {}),
    (r) => (r.candidate.sources.powerKw.source = 42),
    (r) => (r.title = {}),
    (r) => (r.reviewer = ''),
    (r) => (r.candidate.result.inputs.powerKw = -1),
  ]) {
    const r = example();
    mutate(r);
    await assert.rejects(read(r));
  }
  for (const invalid of ['{', 'null', '{}', ' '.repeat(256001)]) await assert.rejects(replay(invalid));
});
test('redaction removes all private text while preserving the numerical cases and revision', async () => {
  const r = example();
  const redacted = (await read(redactReview(r))).revision;
  assert.equal(redacted.id, r.id);
  assert.equal(redacted.decision, 'draft');
  assert.deepEqual(redacted.candidate.result, r.candidate.result);
  assert.doesNotMatch(JSON.stringify(redacted), /Private/);
  assert.match(JSON.stringify(r), /Private/);
});
test('two concurrent branches, import as copy, retry and failed writes preserve history', async () => {
  const storage = memory();
  const original = await seal(example());
  const parent = await saveReview(storage, original, 'A');
  const a = await seal({ ...example(), parentId: parent.file.revision.id });
  const b = await seal({ ...example(), parentId: parent.file.revision.id });
  const [left] = await Promise.all([saveReview(storage, a, 'A'), saveReview(storage, b, 'A')]);
  await saveReview(storage, a, 'A', left.key);
  assert.equal(storage.length, 3);
  await assert.rejects(saveReview(storage, b, 'A', left.key), /different revision/);
  await saveReview(storage, original, 'B');
  const put = storage.setItem;
  storage.setItem = () => {
    throw Error('Quota exceeded');
  };
  await assert.rejects(saveReview(storage, original, 'A'), /Quota/);
  storage.setItem = put;
  storage.setItem(REVIEW_PREFIX + 'bad', '{');
  const { records, unreadable } = await listReviews(storage);
  assert.equal(records.length, 4);
  assert.equal(unreadable, 1);
  assert.equal(records.filter((x) => x.file.revision.parentId === original.revision.id).length, 2);
  assert.equal(records.find((x) => x.key === parent.key).file.sha256, original.sha256);
});

test('the published redacted walkthrough replays and exposes the air shortfall', async () => {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(new URL('../docs/demo/rack-review.json', import.meta.url), 'utf8');
  const { revision } = await replay(raw);
  assert.equal(revision.redacted, true);
  assert.equal(revision.candidate.result.nominalStatus, 'pass');
  assert.equal(revision.candidate.result.rangeStatus, 'fail');
  assert.equal(revision.candidate.result.checks.find((check) => check.id === 'rangeAir').margin, -2.5);
});
