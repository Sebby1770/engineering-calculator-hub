import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { contentSha256 } from '../src/lib/designReview.ts';
import { encodeProjectBundle, MAX_BUNDLE_BYTES } from '../src/lib/projectBundle.ts';
import { createWorkspaceProject } from '../src/lib/workspace.ts';
import { selectedCases } from '../src/lib/projectReport.ts';
import {
  DECISION_FORMAT,
  MAX_DECISION_BYTES,
  encodeDecisionReport,
  readReportFile,
} from '../src/lib/decisionReport.ts';

const fixture = (name) => readFile(new URL('../public/examples/' + name + '.json', import.meta.url), 'utf8');
const fields = {
  reviewer: 'Project team',
  outcome: 'hold',
  notes: 'Check the replacement converter under load.\nMeasure voltage at its input.',
  assumptions: 'Steady 24 V and 106 mΩ loop resistance.',
};

test('opening a project without a decision preserves the original bundle bytes and case order', async () => {
  const source = await fixture('compute-hall');
  const opened = await readReportFile(source);
  assert.equal(opened.text, source);
  assert.equal(opened.decision, undefined);
  assert.deepEqual(
    opened.records.map((r) => r.kind),
    ['capacity', 'facility', 'battery', 'review'],
  );
  const selected = [0, 1, 1, 1];
  const { text, decision } = await encodeDecisionReport(source, selected, fields, true);
  assert.equal(JSON.parse(text).format, DECISION_FORMAT);
  const restored = await readReportFile(text);
  assert.deepEqual(restored.decision, decision);
  assert.equal(restored.decision.partial, true);
  assert.deepEqual(restored.decision.choices, selected);
  assert.deepEqual(restored.decision.review, fields);
  assert.equal(restored.text, source);
  assert.deepEqual(restored.bundle, opened.bundle);
  assert.deepEqual(restored.records, opened.records);
  assert.equal(restored.records.at(-1).scenarios[1].status, 'pass');
});

test('a decision restores the exact cases, with margins computed from source inputs', async () => {
  const source = await fixture('rover-field-trial');
  const { text } = await encodeDecisionReport(source, [1, 0], fields);
  const read = await readReportFile(text);
  const checks = selectedCases(read.records, read.decision.choices);
  assert.deepEqual(
    checks.map((c) => c.scenario.status),
    ['pass', 'fail'],
  );
  assert.equal(checks[0].scenario.inputs['Wire resistance'], '106 mΩ');
  assert.equal(checks[1].checks[0].margin.toFixed(3), '-0.570');
  assert.equal(JSON.parse(text).cases[0].sha256, read.bundle.plans[0].sha256);
  assert.equal(selectedCases(read.records, [])[0].scenario.status, 'fail');
  const next = await encodeDecisionReport(read.text, [0, 1], read.decision.review);
  assert.equal(JSON.parse(next.text).bundle, source);
});

test('v1 workspaces with no plans can carry project-level notes', async () => {
  const source = await encodeProjectBundle(createWorkspaceProject('Early concepts'), []);
  const { text } = await encodeDecisionReport(source, [], fields);
  const opened = await readReportFile(text);
  assert.equal(opened.text, source);
  assert.deepEqual(opened.decision.choices, []);
  assert.deepEqual(opened.decision.review, fields);
});

test('changed fields, choices, bundle formatting and timestamps fail the outer checksum', async () => {
  const { text } = await encodeDecisionReport(await fixture('rover-field-trial'), [1, 0], fields);
  for (const change of [
    (obj) => (obj.review.reviewer = 'Edited'),
    (obj) => (obj.cases[0].index = 0),
    (obj) => (obj.bundle += ' '),
    (obj) => (obj.partial = true),
    (obj) => (obj.createdAt = '2010-01-01T00:00:00.000Z'),
  ]) {
    const obj = JSON.parse(text);
    change(obj);
    await assert.rejects(readReportFile(JSON.stringify(obj)), /checksum/);
  }
});

test('a matching outer checksum cannot bypass bundled verification, identity, order, choice bounds or schema', async () => {
  const { text } = await encodeDecisionReport(await fixture('rover-field-trial'), [1, 0], fields);
  for (const change of [
    (obj) => obj.cases.reverse(),
    (obj) => obj.cases.pop(),
    (obj) => obj.cases.push({ ...obj.cases[1] }),
    (obj) => (obj.cases[0].kind = 'facility'),
    (obj) => (obj.cases[0].id = obj.cases[1].id),
    (obj) => (obj.cases[0].sha256 = obj.cases[1].sha256),
    (obj) => (obj.cases[0].index = '1'),
    (obj) => (obj.cases[0].index = 2),
    (obj) => (obj.cases[1].status = 'pass'),
    (obj) => (obj.review.outcome = 'approved'),
    (obj) => (obj.review.reviewer = 'Reviewer\u202e'),
    (obj) => (obj.review.notes = 'x'.repeat(1801)),
    (obj) => (obj.review.private = 'extra'),
    (obj) => (obj.createdAt = '2024-02-31T19:21:13.000Z'),
    (obj) => (obj.bundle = obj.bundle.replace('Pressure transducer', 'Other')),
    (obj) => (obj.bundle = text),
    (obj) => (obj.format = 'engcalc.decision.v2'),
    (obj) => (obj.unverified = true),
  ]) {
    const obj = JSON.parse(text);
    delete obj.sha256;
    change(obj);
    obj.sha256 = await contentSha256(obj);
    await assert.rejects(readReportFile(JSON.stringify(obj)));
  }
});

test('export rejects missing selections or invalid notes and enforces both byte limits', async () => {
  const source = await fixture('rover-field-trial');
  for (const choices of [[-1, 0], [1.1, 0], [0], [], [0, 0, 0], Array(2)]) {
    await assert.rejects(encodeDecisionReport(source, choices, fields), /selected cases/);
  }
  for (const invalid of [
    { reviewer: 'abc\nname' },
    { notes: 'bad\0text' },
    { outcome: 'constructor' },
    { assumptions: 42 },
    { reviewer: 'a'.repeat(121) },
    { assumptions: 'a'.repeat(1801) },
  ]) {
    await assert.rejects(encodeDecisionReport(source, [1, 0], { ...fields, ...invalid }));
  }
  await assert.rejects(readReportFile(source + ' '.repeat(MAX_BUNDLE_BYTES)), /2 MB/);
  await assert.rejects(readReportFile('米'.repeat(MAX_DECISION_BYTES / 3 + 1)), /4.2 MB/);
  await assert.rejects(readReportFile('{'), /valid JSON/);
});
