import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareModel, exampleSource, examples } from '../src/lib/labModels.ts';
import {
  mapGrid,
  selectTarget,
  sampleGrid,
  prepareScan,
  encodeStudy,
  decodeStudy,
} from '../src/lib/designLab.ts';
import { initialPreferences, shortlistCsv, tradeoffs, dominates } from '../src/lib/labTradeoffs.ts';
import { exampleBeam, encodeBeam, decodeBeam, evaluateBeam } from '../src/lib/beamPlan.ts';

const study = await sampleGrid(prepareScan(prepareModel(exampleSource('beam'))));
const target = selectTarget(study);
const cells = mapGrid(study, target);
const goals = { ...initialPreferences(study), view: 'trade', pins: [49, 50, 96] };
const coordinates = (result) => result.frontier.map(({ x, y }) => [x, y]);

test('a frontier compares section depth and carried load, not surplus stress or deflection', () => {
  const result = tradeoffs(study, cells, goals);
  assert.equal(result.fits.length, 49);
  assert.deepEqual(coordinates(result), [
    [70, 2],
    [80, 4],
    [90, 6],
    [100, 8],
    [110, 10],
    [120, 14],
    [130, 18],
  ]);
  assert.equal(dominates(cells[50], cells[50], goals), false);
  assert.equal(dominates(cells[50], cells[51], goals), true);
  assert.equal(dominates(cells[50], cells[73], goals), false);
  const strict = mapGrid(study, { ...target, minimum: 2 });
  assert.deepEqual(coordinates(tradeoffs(study, strict, goals)), [
    [70, 2],
    [90, 4],
    [100, 6],
    [110, 8],
    [120, 10],
    [130, 14],
    [140, 18],
  ]);
  assert.deepEqual(tradeoffs(study, mapGrid(study, { ...target, minimum: 100 }), goals).frontier, []);
});

test('holding one axis uses its exact source and reports when absent', () => {
  assert.deepEqual(coordinates(tradeoffs(study, cells, { ...goals, x: 'hold' })), [[100, 8]]);
  assert.deepEqual(coordinates(tradeoffs(study, cells, { ...goals, y: 'hold' })), [[110, 10]]);
  const other = tradeoffs({ ...study, x: { ...study.x, value: 100.001 } }, cells, { ...goals, x: 'hold' });
  assert.equal(other.missing, true);
  assert.deepEqual(other.frontier, []);
});

test('all five planners match an independent per-column envelope in all four directions', async () => {
  for (const { kind } of examples) {
    const sample = await sampleGrid(prepareScan(prepareModel(exampleSource(kind))));
    const points = mapGrid(sample, selectTarget(sample));
    for (const x of ['min', 'max'])
      for (const y of ['min', 'max']) {
        const sorted = (values, order) => (order === 'min' ? values : [...values].reverse());
        const expected = [];
        let best = y === 'min' ? Infinity : -Infinity;
        for (const col of sorted(sample.xs, x)) {
          const p = sorted(points, y).find((p) => p.x === col && p.verdict === 'pass');
          if (p && (y === 'min' ? p.y < best : p.y > best)) {
            expected.push(p.index);
            best = p.y;
          }
        }
        const actual = tradeoffs(sample, points, { ...goals, x, y });
        assert.deepEqual(
          actual.frontier.map((p) => p.index),
          sorted(expected, x),
          kind,
        );
      }
  }
});

test('floating equality at a positive reserve remains at limit and off the frontier', async () => {
  const plan = exampleBeam();
  plan.points[0].loadKn = 8.03;
  const model = prepareModel({ kind: 'beam', caseIndex: 0, text: encodeBeam(plan) });
  const s = await sampleGrid(prepareScan(model));
  const metric = { label: 'Bending stress', unit: 'MPa' };
  for (const [minimum, verdict] of [
    [69.7, 'limit'],
    [69.699999, 'pass'],
    [69.700001, 'fail'],
  ]) {
    const points = mapGrid(s, { metric, minimum });
    const centre = points.find((p) => p.x === 100 && p.y === 8.03);
    assert.equal(centre.verdict, verdict);
    assert.equal(tradeoffs(s, points, goals).fits.includes(centre), verdict === 'pass');
  }
});

test('beam span rescales load positions but preserves edited magnitudes in either axis order', () => {
  const plan = { ...exampleBeam(), distributed: [{ startM: 1, endM: 4, knPerM: 2 }] };
  const model = prepareModel({ kind: 'beam', caseIndex: 0, text: encodeBeam(plan) });
  for (const args of [
    ['span', 8, 'udl0', 3],
    ['udl0', 3, 'span', 8],
  ]) {
    const selected = decodeBeam(model.encode(...args));
    assert.deepEqual(selected.comparison, plan);
    assert.deepEqual(selected.plan.distributed, [{ startM: 2, endM: 8, knPerM: 3 }]);
    assert.equal(selected.plan.points[0].atM, 4);
    assert.deepEqual(
      model.run(...args).checks.map((m) => m.margin),
      evaluateBeam(selected.plan).checks.map((m) => m.margin),
    );
  }
});

test('a version 2 shortlist keeps intent only, accepts legacy studies and rejects corrupt state', async () => {
  assert.equal(decodeStudy(encodeStudy(study, target, 49)).preferences, undefined);
  const text = encodeStudy(study, target, 49, goals);
  const parsed = JSON.parse(text);
  assert.equal(parsed.version, 2);
  assert.ok(!('points' in parsed) && !('frontier' in parsed));
  const reopened = decodeStudy(text);
  assert.deepEqual(reopened.preferences, goals);
  assert.deepEqual(mapGrid(await sampleGrid(reopened.scan), reopened.target), cells);
  for (const change of [
    { x: 'best' },
    { y: '__proto__' },
    { x: 'hold', y: 'hold' },
    { view: 'bad' },
    { pins: [0, 0] },
    { pins: [99] },
    { pins: [-1] },
    { pins: [1.2] },
    { pins: ['1'] },
    { pins: [1, 2, 3, 4, 5] },
    { fits: [] },
  ]) {
    assert.throws(() => decodeStudy(JSON.stringify({ ...parsed, preferences: { ...goals, ...change } })));
  }
  const rows = shortlistCsv(study, target, cells, goals).trim().split('\r\n');
  assert.equal(rows.length, 7);
  assert.match(rows[1], /"A",100,"min",10,"max","yes","no","fail","fail"/);
  assert.match(rows[3], /"B",110,"min",10,"max","yes","yes","pass","pass"/);
  assert.ok(rows[4].includes(String(cells[50].margin)));
});
