import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  decodeStudy,
  encodeStudy,
  FILE_LIMIT,
  mapGrid,
  marginOf,
  nearest,
  prepareScan,
  sampleGrid,
  selectTarget,
  studyCsv,
} from '../src/lib/designLab.ts';
import { exampleSource, prepareModel } from '../src/lib/labModels.ts';
import { decodeMission, encodeMission, evaluateMission, missions } from '../src/lib/batteryMission.ts';
import { decodeBeam } from '../src/lib/beamPlan.ts';
import { decodeSensor, encodeSensor, sensorExamples } from '../src/lib/sensorPlan.ts';
import {
  decodeFacility,
  encodeFacility,
  exampleFacility,
  fixedRackStudy,
  evaluateFacility,
} from '../src/lib/facility.ts';
import { decodeRow, encodeRow, exampleRow } from '../src/lib/rowCapacity.ts';

const range = (key, start, step, count = 3) => ({ key, start, step, count });
const builtIn = (kind) => prepareModel(exampleSource(kind));
const passing = (cell) => cell.verdict === 'pass';
const coords = (p) => [p.x, p.y];

const native = {
  battery: decodeMission,
  beam: decodeBeam,
  sensor: decodeSensor,
  facility: decodeFacility,
  capacity: decodeRow,
};

// Freeze representative engineering outcomes. Check both the study import and
// the planner handoff so the same inputs can be independently evaluated again.
for (const [kind, focus, shape, pass, limit, closest, widest] of [
  ['beam', 'Deflection', [11, 9], 49, 0, [110, 10], [130, 6, 2]],
  ['battery', 'Converter input', [11, 9], 41, 0, [100, 320], [60, 240, 2]],
  ['sensor', 'ADC rails', [11, 9], 15, 0, [16, 0.8], [18, 0.6, 1]],
  ['capacity', 'Row air', [9, 9], 35, 2, [3, 150], [2, 150, 1]],
  ['facility', 'Power feed', [11, 9], 20, 0, [900, 0], [950, 1, 1]],
]) {
  test(
    kind + ' example replays from planner inputs, compares fit choices and restores a selected study',
    async () => {
      const source = exampleSource(kind);
      const { scan } = decodeStudy(source.text);
      assert.deepEqual(scan.model.source, source);
      assert.deepEqual([scan.xs.length, scan.ys.length], shape);
      const study = await sampleGrid(scan);
      const target = selectTarget(study);
      assert.equal(target.metric.label, focus);
      const cells = mapGrid(study, target);
      assert.equal(cells.length, shape[0] * shape[1]);
      assert.deepEqual(
        cells.map(coords),
        scan.ys.flatMap((y) => scan.xs.map((x) => [x, y])),
      );
      assert.equal(cells.filter((c) => c.verdict === 'limit').length, limit);
      const matches = cells.filter(passing);
      assert.equal(matches.length, pass);
      const fit = nearest(study, matches);
      assert.deepEqual(coords(fit), closest);
      const best = nearest(study, matches, undefined, true);
      assert.deepEqual([...coords(best), best.buffer], widest);
      const original = cells.find((p) => p.x === scan.x.value && p.y === scan.y.value);
      assert.deepEqual(original.checks, scan.model.baseline.checks);
      assert.equal(original.status, scan.model.baseline.status);
      assert.deepEqual(
        prepareModel({ ...source, text: scan.model.original() }).baseline,
        scan.model.baseline,
      );
      const chosen = scan.model.encode(scan.x.key, fit.x, scan.y.key, fit.y);
      const document = native[kind](chosen);
      assert.deepEqual(document.comparison ?? document.comparisons[0], native[kind](source.text).plan);
      assert.deepEqual(prepareModel({ ...source, text: chosen }).baseline.checks, fit.checks);
      const stricter = { ...target, minimum: 0.125 };
      const file = encodeStudy(study, stricter, fit.index);
      assert.equal(Object.hasOwn(JSON.parse(file), 'points'), false);
      const restored = decodeStudy(file);
      assert.deepEqual(restored.scan.model.source, source);
      assert.equal(restored.selected, fit.index);
      const replay = await sampleGrid(restored.scan);
      assert.deepEqual(selectTarget(replay, restored.target), stricter);
      assert.deepEqual(mapGrid(replay, restored.target), mapGrid(study, stricter));
    },
  );
}

test('strict reserve changes only the study, and never overrides a failing physical limit', async () => {
  const study = await sampleGrid(
    prepareScan(builtIn('capacity'), range('count', 3, 1), range('air', 150, 5)),
  );
  const target = selectTarget(study);
  const original = structuredClone(study.points);
  const cells = mapGrid(study, { ...target, minimum: 5 });
  // Column 4 is a 600 kW row and needs 150 kW of air cooling. Column 5
  // still exceeds the water budget, even when it passes the air target.
  assert.deepEqual(
    cells.map((c) => c.verdict),
    ['pass', 'fail', 'fail', 'pass', 'limit', 'fail', 'pass', 'pass', 'fail'],
  );
  assert.deepEqual([cells[1].margin, cells[4].margin, cells[7].margin], [0, 5, 10]);
  assert.equal(cells[4].status, 'pass');
  assert.equal(cells[1].status, 'limit');
  assert.deepEqual(study.points, original);
  assert.equal(mapGrid(study, target)[4].verdict, 'pass');
  assert.equal(marginOf(cells[1], { label: 'Row air', unit: 'W' }), undefined);
  for (const minimum of [NaN, -1, Infinity, '1']) assert.throws(() => mapGrid(study, { ...target, minimum }));
  assert.throws(() => selectTarget(study, { metric: { label: 'Row air', unit: 'W' }, minimum: 1 }));
  assert.equal(nearest(study, mapGrid(study, { ...target, minimum: 1e9 }).filter(passing)), undefined);
});

test('changing axes checks inactive groups, separate module controls, whole counts and source invariants', async () => {
  const plan = exampleFacility();
  plan.water.push({ id: 'W3', units: 2, capacity: 12 });
  const source = { kind: 'facility', caseIndex: 0, text: encodeFacility(plan, []) };
  const model = prepareModel(source);
  assert.ok(!model.axes.some((axis) => axis.key === 'water2'));
  const scan = prepareScan(model, range('units', 1, 1), range('power', 850, 5));
  const study = await sampleGrid(scan);
  const target = selectTarget(study);
  // 1710 kW requires more than 855 kW per online module in N−1.
  assert.deepEqual(
    mapGrid(study, target).map((c) => c.margin),
    [-1710, -860, -10, -1710, -855, 0, -1710, -850, 10],
  );
  assert.equal(study.points[5].status, 'limit');
  const file = encodeStudy(study, target, 5);
  const { scan: restored } = decodeStudy(file);
  assert.deepEqual([restored.horizontal, restored.vertical], [scan.horizontal, scan.vertical]);
  const saved = decodeFacility(model.encode('water0', 35, 'air0', 300));
  assert.deepEqual(saved.comparisons, [plan]);
  assert.deepEqual(
    saved.plan.water.map((g) => g.capacity),
    [35, 13, 12],
  );
  assert.equal(saved.plan.air[0].capacity, 300);
  assert.equal(source.text, encodeFacility(plan, []));
});

test('a physical transfer boundary and an impossible load stay separate in the grid and CSV', async () => {
  const plan = {
    ...missions[0],
    cycles: 1,
    voltageV: 24,
    currentLimitA: 20,
    efficiencyPct: 100,
    supply: { wireMohm: 1000, boardMohm: 0, contactMohm: 0, minInputV: 0 },
    stages: [{ name: 'Peak', minutes: 10, loadW: 143 }],
  };
  const model = prepareModel({ kind: 'battery', text: encodeMission(plan), caseIndex: 0 });
  const study = await sampleGrid(prepareScan(model, range('wire', 1000, 1, 2), range('load0', 143, 1)));
  const target = selectTarget(study);
  const cells = mapGrid(study, target);
  assert.deepEqual(
    cells.map((c) => c.verdict),
    ['pass', 'pass', 'limit', 'invalid', 'invalid', 'invalid'],
  );
  assert.equal(marginOf(cells[2], { label: 'Power transfer', unit: 'W' }), 0);
  assert.ok(!study.metrics.some((m) => m.label === 'Power transfer'));
  assert.equal(cells[2].margin, 12);
  assert.equal(cells[3].margin, undefined);
  assert.deepEqual(cells[3].checks, []);
  assert.match(cells[3].error, /more power/);
  const csv = studyCsv(study, target, cells).trimEnd().split('\r\n');
  assert.equal(csv.length, cells.length + 1);
  assert.match(csv[3], /Power transfer 0 W/);
  assert.match(csv[4], /,"invalid","invalid",.*,"","","",.*more power/);
  const unreachable = await sampleGrid(
    prepareScan(model, range('wire', 1000, 1, 2), range('load0', 145, 1, 2)),
  );
  const empty = selectTarget(unreachable);
  assert.deepEqual(unreachable.metrics, []);
  assert.ok(mapGrid(unreachable, empty).every((c) => c.verdict === 'invalid' && c.buffer === 0));
  assert.throws(() => selectTarget(unreachable, { ...empty, minimum: 1 }));
  assert.throws(() => selectTarget(unreachable, target));
});

test('sampled stages and decimal axes reproduce the underlying planners without binary step drift', async () => {
  const s = prepareScan(builtIn('sensor'), range('capNf', 0.1, 0.1, 6), range('bits', 10, 2));
  assert.deepEqual(s.xs, [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
  const invalid = await sampleGrid(prepareScan(s.model, range('minV', 4, 1), range('maxV', 5, 1)));
  assert.deepEqual(invalid.points.filter((p) => p.status === 'invalid').map(coords), [
    [5, 5],
    [6, 5],
    [6, 6],
  ]);
  const model = prepareModel({ kind: 'battery', text: encodeMission(missions[0]), caseIndex: 0 });
  const study = await sampleGrid(prepareScan(model, range('cycles', 3, 1), range('load1', 0, 50)));
  for (const p of study.points) {
    const mission = structuredClone(missions[0]);
    mission.cycles = p.x;
    mission.stages[1].loadW = p.y;
    const res = evaluateMission(mission);
    assert.equal(p.status, res.status);
    assert.equal(marginOf(p, { label: 'Pack energy', unit: 'Wh' }), res.marginWh);
  }
});

test('pinned cases remain the study source and the baseline for a modified planner copy', async () => {
  const row = exampleRow();
  const pinned = {
    ...row,
    name: 'Pinned racks',
    airKw: 160,
    racks: row.racks.map((r, i) => ({ ...r, upgraded: i === 7 })),
  };
  const facility = exampleFacility();
  for (const [kind, text, caseIndex, expected] of [
    ['battery', encodeMission(missions[0], missions[3]), 1, missions[3]],
    ['sensor', encodeSensor(sensorExamples[0], sensorExamples[2]), 1, sensorExamples[2]],
    ['capacity', encodeRow(row, [row, pinned]), 2, pinned],
    [
      'facility',
      encodeFacility(facility, [{ ...facility, contingency: false }]),
      1,
      { ...facility, contingency: false },
    ],
  ]) {
    const source = { kind, text, caseIndex };
    const model = prepareModel(source);
    assert.deepEqual(native[kind](model.original()).plan, expected);
    const [x, y] = model.axes;
    const scan = prepareScan(model, { ...x.initial, count: 2 }, { ...y.initial, count: 2 });
    const study = await sampleGrid(scan);
    const request = decodeStudy(encodeStudy(study, selectTarget(study), 1));
    assert.deepEqual(request.scan.model.source, source);
    const chosen = native[kind](request.scan.model.encode(x.key, scan.xs[1], y.key, scan.ys[0]));
    assert.deepEqual(chosen.comparison ?? chosen.comparisons[0], expected);
    if (kind === 'capacity') {
      const edited = decodeRow(model.encode('count', 2, 'water', 15));
      assert.deepEqual(
        edited.plan.racks.filter((r) => r.upgraded).map((r) => r.id),
        ['R01', 'R08'],
      );
    }
    for (const index of [-1, 0.5, caseIndex + 1])
      assert.throws(() => prepareModel({ ...source, caseIndex: index }));
  }
});

test('passing radius matches a brute-force square search, including holes and rectangular edges', () => {
  const metric = { label: 'Margin', unit: 'kW' };
  function probe(width, height, isPass) {
    const xs = Array.from({ length: width }, (_, i) => i),
      ys = Array.from({ length: height }, (_, i) => i);
    const points = ys.flatMap((y) =>
      xs.map((x) => {
        const status = isPass(x, y) ? 'pass' : ['fail', 'invalid', 'limit'][(x + y) % 3];
        return { x, y, status, checks: [] };
      }),
    );
    const cells = mapGrid({ xs, ys, points }, { metric, minimum: 0 });
    for (const cell of cells) {
      let best = 0;
      for (let r = 1; r <= Math.max(width, height); r++) {
        const square = points.filter((p) => Math.abs(p.x - cell.x) <= r && Math.abs(p.y - cell.y) <= r);
        if (square.length !== (2 * r + 1) ** 2 || square.some((p) => p.status !== 'pass')) break;
        best = r;
      }
      assert.equal(cell.buffer, best);
    }
  }
  for (let mask = 0; mask < 2 ** 9; mask++) probe(3, 3, (x, y) => !!(mask & (1 << (y * 3 + x))));
  for (const [width, height] of [
    [2, 15],
    [15, 2],
    [7, 10],
    [15, 15],
  ]) {
    probe(width, height, () => true);
    probe(width, height, (x, y) => x !== 2 || y !== 3);
    probe(width, height, (x, y) => (5 * x + 3 * y) % 17 !== 1);
  }
});

test('nearest fit uses grid steps, breaks equal distances horizontally and keeps the sample order stable', () => {
  const scan = prepareScan(builtIn('sensor'), range('capNf', 0.1, 0.1, 6), range('topKohm', 1, 2));
  const anchor = { x: 0.3, y: 1 };
  const cells = [
    { index: 3, x: 0.4, y: 1, buffer: 0 },
    { index: 8, x: 0.3, y: 3, buffer: 0 },
    { index: 4, x: 0.5, y: 1, buffer: 1 },
  ];
  assert.equal(nearest(scan, cells, anchor).index, 3);
  assert.equal(nearest(scan, cells.slice(1), anchor).index, 8);
  assert.equal(nearest(scan, cells, anchor, true).index, 4);
  const left = { index: 1, x: 0.2, y: 1, buffer: 0 };
  assert.equal(nearest(scan, [...cells, left], anchor).index, 1);
  assert.deepEqual(
    cells.map((c) => c.index),
    [3, 8, 4],
  );
});

test('range validation rejects duplicate axes, unsupported values, repeated samples and noninteger counts', () => {
  const model = builtIn('capacity');
  const [count, air] = model.axes.map((axis) => axis.initial);
  for (const bad of [
    { ...count, count: 1 },
    { ...count, count: 2.5 },
    { ...count, count: 16 },
    { ...count, start: 0.5 },
    { ...count, start: -1 },
    { ...count, start: 7, count: 3 },
    { ...count, step: 1.5 },
    { ...count, step: 0 },
    { ...count, step: -1 },
    { ...count, step: Infinity },
    { ...count, start: NaN },
    { ...count, key: 'arbitrary' },
    air,
    null,
  ])
    assert.throws(() => prepareScan(model, bad, air));
  assert.throws(() => prepareScan(model, count, range('air', 150, Number.EPSILON)));
  assert.throws(() => model.run('air', 5, 'air', 10));
  assert.throws(() => model.encode('count', 1, 'watts', 2));
  assert.throws(() => prepareScan(builtIn('sensor'), range('bits', 2.25, 1), range('maxV', 1, 1)));
  assert.throws(() => prepareModel({ kind: '__proto__', caseIndex: 0, text: '{}' }));
});

test('invalid study data cannot supply computed results or point to an unavailable check', async () => {
  const study = await sampleGrid(
    prepareScan(builtIn('sensor'), range('bits', 12, 1, 2), range('minV', 0, 0.1, 2)),
  );
  const text = encodeStudy(study, selectTarget(study), 2);
  for (const modify of [
    (d) => (d.points = []),
    (d) => d.version++,
    (d) => (d.schema = 'other'),
    (d) => delete d.target,
    (d) => (d.target.metric.unit = 3),
    (d) => (d.target.minimum = -1),
    (d) => (d.target.minimum = '3'),
    (d) => (d.source.kind = 'facility'),
    (d) => (d.source.text = '{}'),
    (d) => (d.source.caseIndex = 2),
    (d) => (d.source.extras = true),
    (d) => (d.vertical.count = 16),
    (d) => (d.horizontal.step = '1'),
    (d) => (d.vertical = d.horizontal),
    (d) => (d.horizontal.minimum = 0),
    (d) => (d.selected = 4),
    (d) => (d.selected = -1),
    (d) => (d.selected = 1.5),
  ]) {
    const data = JSON.parse(text);
    modify(data);
    assert.throws(() => decodeStudy(JSON.stringify(data)));
  }
  for (const bad of [null, 'null', '', '[]', '{', 'a'.repeat(FILE_LIMIT + 1)])
    assert.throws(() => decodeStudy(bad));
  const missing = JSON.parse(text);
  missing.target.metric.label = 'Nonexistent';
  const request = decodeStudy(JSON.stringify(missing));
  assert.throws(() => selectTarget(study, request.target));
  const oversized = {
    ...study,
    model: { ...study.model, source: { ...study.model.source, text: '表'.repeat(FILE_LIMIT / 2) } },
  };
  assert.throws(() => encodeStudy(oversized, selectTarget(study), 0));
});

test('cancellation rejects before the first model run, mid-scan and after the last point', async () => {
  const base = prepareScan(builtIn('sensor'), range('bits', 10, 1, 2), range('maxV', 4, 1, 2));
  for (const stop of [0, 2, 4]) {
    const controller = new AbortController();
    let calls = 0;
    const model = {
      ...base.model,
      run(...args) {
        if (++calls === stop) controller.abort();
        return base.model.run(...args);
      },
    };
    if (!stop) controller.abort();
    await assert.rejects(sampleGrid({ ...base, model }, controller.signal), { name: 'AbortError' });
    assert.equal(calls, stop);
  }
});

test('CSV escapes formula-like names and labels while preserving signed numeric margins and raw verdicts', async () => {
  const plan = exampleRow();
  plan.name = ' =SUM("a",1)';
  plan.racks[0].id = '@Bad, "rack"';
  plan.racks[0].airKw = 0;
  const model = prepareModel({ kind: 'capacity', text: encodeRow(plan, []), caseIndex: 0 });
  const study = await sampleGrid(prepareScan(model, range('count', 1, 1, 2), range('air', 150, 5, 2)));
  const target = selectTarget(study, { metric: { label: '@Bad, "rack" · air', unit: 'kW' }, minimum: 0 });
  const csv = studyCsv(study, target, mapGrid(study, target));
  assert.ok(csv.endsWith('\r\n'));
  const rows = csv.trimEnd().split('\r\n');
  assert.equal(rows.length, 5);
  for (const line of rows.slice(1)) {
    assert.ok(line.startsWith('"\' =SUM(""a"",1)","capacity"'));
    assert.ok(line.includes('"fail","fail","\'@Bad, ""rack"" · air","kW",0,-22.5,'));
    assert.ok(line.includes('"\'@Bad, ""rack"" · air -22.5 kW"'));
  }
});

test('the published reserve study replays its selected point from raw inputs', async () => {
  const { scan, selected, target } = decodeStudy(
    readFileSync(new URL('../public/examples/rover-reserve.json', import.meta.url), 'utf8'),
  );
  const study = await sampleGrid(scan);
  const cells = mapGrid(study, selectTarget(study, target));
  const matches = cells.filter(passing);
  assert.equal(matches.length, 28);
  assert.equal(selected, nearest(study, matches).index);
  assert.deepEqual(coords(cells[selected]), [80, 280]);
  assert.ok(cells[selected].margin > 0.65);
});

test('fixed rack sampling agrees with full facility evaluation and isolates edits', () => {
  const input = exampleFacility();
  const plant = structuredClone(input);
  const sample = fixedRackStudy(input.rows);
  input.rows[0].plan.racks[0].baseKw = 5000;
  sample(plant).rows[0].racks[0].powerKw = 0;
  for (const contingency of [false, true]) {
    for (const reservePct of [-1, 0, 5, 99, 100]) {
      const plan = { ...plant, contingency, reservePct };
      assert.deepEqual(sample(plan), evaluateFacility(plan));
    }
  }
  const broken = { ...plant, air: [] };
  assert.deepEqual(sample(broken), evaluateFacility(broken));
});
