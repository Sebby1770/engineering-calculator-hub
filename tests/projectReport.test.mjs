import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { decodeMission, encodeMission, evaluateMission } from '../src/lib/batteryMission.ts';
import { contentSha256 } from '../src/lib/designReview.ts';
import { readProjectBundle } from '../src/lib/projectBundle.ts';
import {
  changedInputs,
  checksCsv,
  formulaEvidence,
  formatValue,
  reportItems,
  scenarioLabel,
  selectedCases,
  signedValue,
} from '../src/lib/projectReport.ts';
import { verifyPlan } from '../src/lib/savedPlans.ts';
import { decodeSensor, evaluateSensor } from '../src/lib/sensorPlan.ts';

const fixture = (name) => readFile(new URL(`../public/examples/${name}.json`, import.meta.url), 'utf8');
const example = async (name) => readProjectBundle(await fixture(name));

test('the hall defaults to the saved plans and review candidate, and sorts a copy of each check list', async () => {
  const bundle = await example('compute-hall');
  const before = structuredClone(bundle);
  const items = reportItems(bundle.plans, bundle.reviews);
  const initial = structuredClone(items);
  const saved = selectedCases(items, []);
  assert.deepEqual(
    saved.map(({ item, index, scenario }) => [item.kind, scenarioLabel(item, index), scenario.status]),
    [
      ['capacity', 'Saved', 'pass'],
      ['facility', 'Saved', 'pass'],
      ['battery', 'Saved', 'pass'],
      ['review', 'Candidate', 'fail'],
    ],
  );
  assert.equal(saved[1].checks.find((c) => c.label === 'Power feed').margin, 20);
  assert.deepEqual(saved[3].checks[0], {
    label: 'Air at minimum capture',
    unit: 'kW',
    margin: -2.5,
    status: 'fail',
  });
  assert.equal(saved[3].item.sha256, bundle.reviews[0].sha256);
  const choices = [1, 1, 1, 1];
  const alternatives = selectedCases(items, choices);
  assert.deepEqual(
    alternatives.map(({ item, index, scenario }) => [scenarioLabel(item, index), scenario.status]),
    [
      ['Pinned 1', 'limit'],
      ['Pinned 1', 'fail'],
      ['Pinned 1', 'fail'],
      ['Baseline', 'pass'],
    ],
  );
  assert.equal(alternatives[0].checks[0].margin, 0);
  assert.equal(alternatives[1].checks[0].margin, -10);
  assert.equal(alternatives[2].checks[0].unit, 'Wh');
  assert.ok(alternatives[3].checks.every((check) => check.margin > 0));
  assert.deepEqual(selectedCases(items, [-1, 2, NaN, 1.5]), saved);
  checksCsv(bundle.project.name, items, choices);
  assert.deepEqual(choices, [1, 1, 1, 1]);
  assert.deepEqual(items, initial);
  assert.deepEqual(bundle, before);
});

test('rover selections replay the voltage floor and ADC rail independently', async () => {
  const { plans, reviews } = await example('rover-field-trial');
  const items = reportItems(plans, reviews);
  const [battery, sensor] = selectedCases(items, [0, 0]);
  const power = decodeMission(plans.find((p) => p.kind === 'battery').text);
  const input = decodeSensor(plans.find((p) => p.kind === 'sensor').text);
  assert.equal(battery.checks.length, 3);
  assert.equal(sensor.checks.length, 4);
  assert.equal(battery.checks[0].label, 'Converter input');
  assert.equal(battery.checks[0].margin, evaluateMission(power.plan).supply.marginV);
  assert.equal(sensor.checks[0].label, 'ADC rails');
  assert.equal(sensor.checks[0].margin, evaluateSensor(input.plan).railMarginV);
  assert.equal(signedValue(battery.checks[0].margin), '-0.238');
  assert.equal(signedValue(sensor.checks[0].margin), '-0.57');
  assert.deepEqual(
    selectedCases(items, [1, 0]).map((r) => r.scenario.status),
    ['pass', 'fail'],
  );
  assert.deepEqual(
    selectedCases(items, [0, 1]).map((r) => r.scenario.status),
    ['fail', 'pass'],
  );
  assert.ok(selectedCases(items, [1, 1]).every((r) => r.checks.every((c) => c.margin > 0)));
});

test('input comparisons identify the edits behind each change of outcome, in either direction', async () => {
  const hall = await example('compute-hall');
  const rover = await example('rover-field-trial');
  const items = [...reportItems(hall.plans, hall.reviews), ...reportItems(rover.plans, rover.reviews)];
  const edits = items.map(({ scenarios: [saved, other] }) => {
    assert.deepEqual(changedInputs(saved, saved), []);
    const changes = changedInputs(saved, other);
    assert.deepEqual(
      changedInputs(other, saved),
      changes.map(({ label, from, to }) => ({ label, from: to, to: from })),
    );
    return changes.map(({ label, from, to }) => [label, from, to]);
  });
  assert.deepEqual(edits, [
    [['Rack R04 · selection', 'Base', 'Upgrade']],
    [['Row A / Rack R01 · selection', 'Base', 'Upgrade']],
    [['Rounds', '4', '5']],
    [
      ['Rack power', '90 kW', '60 kW'],
      ['Water flow allocation', '1.9 kg/s', '1.6 kg/s'],
    ],
    [['Wire resistance', '120 mΩ', '106 mΩ']],
    [
      ['Upper resistor', '10 kΩ', '18 kΩ'],
      ['Shunt capacitor', '1 nF', '0.82 nF'],
    ],
  ]);
});

test('small signed margins remain distinct from exact boundaries', () => {
  assert.equal(signedValue(20), '+20');
  assert.equal(signedValue(-10), '-10');
  assert.equal(signedValue(-0), '0');
  assert.equal(signedValue(1e-7), '+1.000e-7');
  assert.equal(signedValue(-1e-7), '-1.000e-7');
  assert.equal(formatValue(NaN), '—');
});

test('CSV retains unrounded margins, case labels and source identity and protects formula-like text', async () => {
  const { plans, reviews } = await example('compute-hall');
  const items = reportItems(plans, reviews);
  items[1].title = '  +Budget, "winter"';
  const choices = [1, 1, 1, 0];
  const [header, ...rows] = checksCsv('=2+3', items, choices).trimEnd().split('\r\n');
  assert.match(header, /"Source ID","Source checksum"$/);
  assert.equal(
    rows.length,
    selectedCases(items, choices).reduce((sum, r) => sum + r.checks.length, 0),
  );
  for (const { item, index, checks } of selectedCases(items, choices)) {
    const group = rows.filter((line) => line.endsWith(`,"${item.id}","${item.sha256}"`));
    assert.equal(group.length, checks.length);
    assert.ok(
      group.every(
        (line) => line.startsWith(`"'=2+3",`) && line.includes(`,"${scenarioLabel(item, index)}",`),
      ),
    );
    for (const check of checks)
      assert.ok(
        group.some((line) =>
          line.includes(`,"${check.label}",${check.margin},"${check.unit}","${check.status}",`),
        ),
      );
  }
  const deficit = rows.find((line) => line.includes('"Power feed"'));
  assert.ok(deficit.includes(`"'  +Budget, ""winter"""`));
  assert.ok(deficit.includes('"Power feed",-10,"kW","fail"'));
  assert.ok(rows.some((line) => line.includes('"Row air",0,"kW","limit"')));
});

test('an unreachable supply reports its error without inventing margins or hiding a valid baseline', async () => {
  const { plans } = await example('rover-field-trial');
  const source = plans.find((p) => p.kind === 'battery');
  const { plan, comparison } = decodeMission(source.text);
  const impossible = { ...plan, supply: { ...plan.supply, wireMohm: 1000 } };
  const expected = evaluateMission(impossible);
  assert.equal(expected.status, 'invalid');
  const { id, title, createdAt, kind } = source;
  const payload = { id, title, createdAt, kind, text: encodeMission(impossible, comparison) };
  const snapshot = await verifyPlan({ ...payload, sha256: await contentSha256(payload) });
  const items = reportItems([snapshot], []);
  const [record] = selectedCases(items, []);
  assert.equal(record.scenario.status, 'invalid');
  assert.equal(record.scenario.error, expected.error);
  assert.deepEqual(record.checks, []);
  const lines = checksCsv('Trial', items, []).trimEnd().split('\r\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith(`,"","","invalid","${id}","${snapshot.sha256}"`));
  assert.equal(selectedCases(items, [1])[0].scenario.status, 'pass');
});

test('formula evidence verifies both runs and distinguishes historical records from changed calculations', async () => {
  const { project } = await example('compute-hall');
  const entry = project.entries[0];
  const valid = formulaEvidence(entry);
  assert.equal(valid.state, 'Replayed');
  assert.equal(valid.summary, entry.comparison.candidate.summary);
  assert.equal(valid.baseline, entry.comparison.baseline.summary);
  for (const side of ['candidate', 'baseline']) {
    const changed = structuredClone(entry);
    changed.comparison[side].outputs[0].value = 'changed';
    const invalid = formulaEvidence(changed);
    assert.equal(invalid.state, 'Check record');
    assert.equal(invalid.summary, entry.result);
    assert.match(invalid.warning, /could not reproduce/i);
  }
  assert.equal(
    formulaEvidence({ ...entry, comparison: undefined, ruleVersion: undefined }).state,
    'Historical',
  );
  assert.equal(formulaEvidence({ ...entry, calculatorSlug: 'retired' }).state, 'Historical');
});

test('bundle verification rejects corrupted case inputs, reviews and project metadata before reporting', async () => {
  const file = await fixture('compute-hall');
  for (const alter of [
    (b) => (b.plans[0].title += ' edited'),
    (b) => (b.reviews[0].revision.title += ' edited'),
    (b) => (b.project.name += ' edited'),
    (b) => b.manifest.plans[0].bytes++,
  ]) {
    const data = JSON.parse(file);
    alter(data);
    await assert.rejects(readProjectBundle(JSON.stringify(data)), /checksum/i);
  }
  await assert.rejects(readProjectBundle('{'), /invalid project bundle/i);
});
