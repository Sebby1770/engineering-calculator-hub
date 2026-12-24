import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleFacility, evaluateFacility, encodeFacility } from '../src/lib/facility.ts';
import { inventoryCsv, inventoryFields, previewInventory, INVENTORY_BYTES } from '../src/lib/facilityCsv.ts';

const doc = { plan: exampleFacility(), comparisons: [exampleFacility()] };
const source = inventoryCsv(doc.plan);
const lines = source.trimEnd().split('\r\n');
const header = lines[0],
  one = lines[1],
  two = lines[2];
const change = (line, key, value) =>
  line
    .split(',')
    .map((cell, i) => (inventoryFields[i] === key ? value : cell))
    .join(',');
const read = (...records) => previewInventory([header, ...records].join('\n'), doc);

test('full inventory round-trip preserves row settings, exact limits, pinned data and plan order', () => {
  const prior = structuredClone(doc);
  const result = previewInventory(source, doc);
  assert.deepEqual(result.plan, doc.plan);
  assert.equal(result.lost, 0);
  assert.deepEqual(result.result, evaluateFacility(doc.plan));
  assert.equal(result.result.shared[0].margin, -10);
  const update = source.replace(/,1\r\n/, ',0\r\n');
  const preview = previewInventory(update, doc);
  assert.equal(preview.result.totalKw, 1680);
  assert.equal(preview.result.shared[0].margin, 20);
  assert.equal(preview.result.status, 'pass');
  assert.deepEqual(preview.rows[0].edited, ['R01']);
  assert.deepEqual(preview.rows[1].edited, []);
  assert.deepEqual(doc, prior);
  assert.deepEqual(JSON.parse(encodeFacility(preview.plan, doc.comparisons)).comparisons, prior.comparisons);
});

test('BOM, reordered columns, quoted headers, clipboard tabs, scientific notation and row grouping', () => {
  const records = [one, lines[9], two];
  for (const delim of ['\t', ',']) {
    const text = [
      header
        .split(',')
        .map((f) => '"' + f + '"')
        .join(','),
      ...records,
    ]
      .map((r) => r.split(',').reverse().join(delim))
      .join('\r');
    const preview = previewInventory('\uFEFF' + text.replace('1.9', '19e-1'), doc);
    assert.equal(preview.separator, delim);
    assert.equal(preview.lost, 21);
    assert.deepEqual(
      preview.plan.rows.map((row) => row.plan.name),
      ['Row A', 'Row B'],
    );
    assert.equal(preview.removed[0].plan.name, 'Row C');
    assert.deepEqual(preview.plan.rows[0].plan.racks, doc.plan.rows[0].plan.racks.slice(0, 2));
  }
});

test('quoted IDs and labels with formula operators and apostrophes stay text and round-trip exactly', () => {
  const plan = exampleFacility();
  const row = plan.rows[0].plan;
  row.name = ' =1+SUM("a","b")';
  const labels = ['@something', '+8', '-12', "'=123", "'literal", "''", ' ＋1', 'R "2", west'];
  row.racks.forEach((rack, i) => {
    rack.id = labels[i];
  });
  const csv = inventoryCsv(plan);
  assert.ok(csv.includes('"\' =1+SUM(""a"",""b"")"'));
  for (const escaped of [
    "'@something",
    "'+8",
    "'-12",
    "''=123",
    "''literal",
    "'''",
    "' ＋1",
    'R ""2"", west',
  ])
    assert.ok(csv.includes('"' + escaped + '"'), escaped);
  assert.deepEqual(previewInventory(csv, doc).plan, plan);
});

test('columns are checked by exact name and unit, including duplicates and extra cells', () => {
  for (const [key, value] of [
    ['water_kg_s', 'water_l_min'],
    ['upgrade_kw', 'base_kw'],
    ['water_branch', ''],
    ['air_kw', 'air_W'],
  ])
    assert.throws(
      () => previewInventory(source.replace(header, change(header, key, value)), doc),
      /Line 1.*Missing/,
    );
  assert.throws(() => previewInventory(source.replace(header, header + ',status'), doc), /Too many cells/);
  for (const [value, reason] of [
    [one + ',', /Too many cells/],
    [one.slice(0, -2), /Expected 15/],
    ['"Row A', /Unclosed quote/],
    ['"a"bad,', /after a closing/],
    ['ra"ck', /Quote the entire/],
  ])
    assert.throws(() => read(value), reason);
  assert.throws(() => read(one, '', two), /Line 3/);
});

test('several bad records report exact physical lines and invalid fields, with no partial import', () => {
  const damaged = [
    one,
    change(two, 'water_branch', 'W8'),
    change(lines[3], 'air_zone', 'A8'),
    change(lines[4], 'upgraded', 'true'),
    change(lines[5], 'capture_max_pct', 74),
  ];
  const prior = structuredClone(doc);
  assert.throws(
    () => read(...damaged),
    /Line 3. water_branch.*\nLine 4. air_zone.*\nLine 5. upgraded.*\nLine 6. capture_min_pct/,
  );
  assert.throws(() => read(one, one), /Line 3. Duplicate rack_id/);
  assert.throws(() => read(one, change(two, 'rack_id', 'R01 ')), /Duplicate rack_id/);
  assert.throws(() => read(one, change(two, 'row', 'Row A ')), /row differs from line 2/);
  assert.throws(() => read(one, change(two, 'row_air_kw', '101')), /row_air_kw differs from line 2/);
  assert.throws(() => read(one, change(two, 'water_branch', 'W2')), /water_branch differs/);
  assert.deepEqual(doc, prior);
});

test('ingress rejects malformed numbers, precision loss, controls, labels and invalid assumptions', () => {
  for (const value of [
    '',
    '1e-500',
    '1e999',
    '9.000000000000000001',
    '1e-999999999999999999999',
    '-1',
    'Infinity',
    '0x44',
    'NaN',
    '"2,5"',
    '2 W',
    '=1+2',
  ])
    assert.throws(() => read(change(one, 'base_kw', value)), /base_kw/);
  for (const [key, value] of [
    ['rack_id', ''],
    ['row', ' '],
    ['row', '\u202Efoo'],
    ['rack_id', 'X'.repeat(33)],
    ['row', 'X'.repeat(81)],
    ['cp_kj_kg_k', '0'],
    ['rise_k', '0'],
    ['capture_max_pct', '101'],
  ])
    assert.throws(() => read(change(one, key, value)), new RegExp(key));
  assert.throws(() => read(change(one, 'upgrade_kw', '1e308'), change(two, 'upgrade_kw', '1e308')), /range/);
  assert.throws(() => inventoryCsv({ ...doc.plan, rows: [] }), /rows/);
  assert.throws(() => previewInventory('対象'.repeat(INVENTORY_BYTES / 4), doc), /256 KB/);
});

test('changes distinguish removed racks, added rows, reassignment and at-limit issues', () => {
  const repatched = change(change(one, 'water_branch', 'W2'), 'row_air_kw', '22.5');
  const preview = read(repatched, change(two, 'row', 'Added'));
  assert.equal(preview.result.rows[0].status, 'limit');
  assert.deepEqual(preview.rows[0].settings, ['water_branch', 'row_air_kw']);
  assert.equal(preview.rows[0].missing.length, 7);
  assert.deepEqual(preview.rows[1].added, ['R02']);
  assert.equal(preview.lost, 23);
  assert.equal(preview.removed.length, 2);
  assert.equal(read(change(one, 'air_kw', '1')).result.rows[0].racks[0].status, 'fail');
});

test('capacity envelope accepts eight rows of 32 racks while rejecting each count overflow', () => {
  const row = Array.from({ length: 32 }, (_, i) => change(one, 'rack_id', 'M' + i));
  const hall = Array.from({ length: 8 }, (_, i) => row.map((r) => change(r, 'row', 'Row ' + i))).flat();
  const preview = read(...hall);
  assert.equal(preview.plan.rows.length, 8);
  assert.equal(preview.result.totalKw, 256 * 90);
  assert.equal(preview.result.status, 'fail');
  assert.throws(() => read(...hall, one), /256 rack/);
  assert.throws(() => read(...row, one), /32 racks/);
  assert.throws(() => read(...hall.slice(0, -1), one), /eight different rows/);
  assert.throws(() => read(), /header/);
});

test('the public example sheet reproduces the current hall without omissions', () => {
  const template = readFileSync(new URL('../public/examples/rack-inventory.csv', import.meta.url), 'utf8');
  const preview = previewInventory(template, doc);
  assert.deepEqual(preview.plan, doc.plan);
  assert.equal(preview.result.shared[0].margin, -10);
});
