import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEAM_FILE_MAX_BYTES,
  BEAM_VERSION,
  MAX_POINT_LOADS,
  MAX_DISTRIBUTED_LOADS,
  decodeBeam,
  encodeBeam,
  evaluateBeam,
  exampleBeam,
  minimumDepth,
  resizeBeam,
} from '../src/lib/beamPlan.ts';

function near(actual, expected, tolerance = 1e-11) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `${actual} ≉ ${expected}`,
  );
}
function solve(inputs = {}) {
  const result = evaluateBeam({ ...exampleBeam(), ...inputs });
  assert.notEqual(result.status, 'invalid', result.error);
  return result;
}

// All textbook cases use metres, kN and kN m². The example section
// has I = 5,000,000 mm⁴, E = 200 GPa, so EI = 1,000 kN m².
const EI = 1000;

test('central point load reproduces PL³/48EI and a 107 mm depth passes both checks', () => {
  const plan = exampleBeam(),
    r = solve(plan);
  assert.equal(r.status, 'fail');
  assert.equal(r.inertiaMm4, 5_000_000);
  assert.deepEqual([r.totalKn, r.leftKn, r.rightKn, r.fixedKnm], [10, 5, 5, 0]);
  assert.deepEqual(r.peakMoment, { atM: 2, value: 10 });
  assert.deepEqual(r.peakShear, { atM: 0, value: 5 });
  assert.equal(r.peakDeflection.atM, 2);
  near(r.peakDeflection.value, ((10 * 4 ** 3) / (48 * EI)) * 1000);
  near(r.at(0).slopeRad, (10 * 4 ** 2) / (16 * EI));
  near(r.at(4).slopeRad, -r.at(0).slopeRad);
  assert.equal(r.stressMpa, 100);
  near(r.limitMm, 4000 / 360);
  assert.deepEqual(r.checks[0], { label: 'Bending stress', unit: 'MPa', margin: 50 });
  near(r.checks[1].margin, -20 / 9);
  const depthMm = minimumDepth(plan);
  assert.equal(depthMm, 107);
  assert.equal(solve({ depthMm: 106 }).status, 'fail');
  const fixed = solve({ depthMm });
  assert.equal(fixed.status, 'pass');
  near(fixed.peakDeflection.value, 10.883971691878028);
  near(fixed.stressMpa, 87.34387282732116);
  assert.equal(minimumDepth({ ...plan, depthMm: 115.5 }), 107);
  assert.deepEqual(plan, exampleBeam());
});

test('off-centre force has different shear, moment and deflection critical stations', () => {
  const L = 4,
    a = 0.937,
    P = 11;
  const r = solve({ points: [{ atM: a, loadKn: P }] });
  const x = L - Math.sqrt((L * L - a * a) / 3);
  near(r.peakMoment.atM, a);
  near(r.peakMoment.value, (P * a * (L - a)) / L);
  near(r.peakDeflection.atM, x);
  near(r.at(x).slopeRad, 0);
  near(r.peakDeflection.value, (1000 * P * a * (L - x) * (L * L - a * a - (L - x) ** 2)) / (6 * L * EI));
  assert.ok(r.stations.some((s) => s.atM === r.peakDeflection.atM));
  const mirror = solve({ points: [{ atM: L - a, loadKn: P }] });
  near(mirror.peakDeflection.value, r.peakDeflection.value);
  near(mirror.peakDeflection.atM, L - x);
  near(mirror.peakShear.value, -r.peakShear.value);
  near(mirror.at(3.9).slopeRad, -r.at(0.1).slopeRad);
});

test('full-span uniform load matches the classical simply supported and cantilever solutions', () => {
  const L = 6.2,
    q = 4.1;
  const input = { spanM: L, points: [], distributed: [{ startM: 0, endM: L, knPerM: q }] };
  const r = solve(input);
  near(r.leftKn, (q * L) / 2);
  near(r.rightKn, (q * L) / 2);
  near(r.peakMoment.atM, L / 2);
  near(r.peakMoment.value, (q * L ** 2) / 8);
  near(r.at(0).slopeRad, (q * L ** 3) / (24 * EI));
  near(r.peakDeflection.value, (1000 * 5 * q * L ** 4) / (384 * EI));
  near(r.peakDeflection.atM, L / 2);
  const c = solve({ ...input, support: 'cantilever' });
  near(c.leftKn, q * L);
  near(c.fixedKnm, (q * L ** 2) / 2);
  near(c.peakMoment.value, (-q * L ** 2) / 2);
  near(c.peakMoment.atM, 0);
  near(c.peakDeflection.value, (1000 * q * L ** 4) / (8 * EI));
  near(c.at(L).slopeRad, (q * L ** 3) / (6 * EI));
  near(c.at(0).slopeRad, 0);
  near(c.at(L).shearKn, 0);
  near(c.at(L).momentKnm, 0);
});

test('free-end and inboard cantilever forces give the correct rotation and unloaded tail', () => {
  const L = 4,
    P = 3;
  for (const a of [L, 2.45]) {
    const r = solve({ support: 'cantilever', points: [{ atM: a, loadKn: P }] });
    near(r.leftKn, P);
    near(r.fixedKnm, P * a);
    near(r.peakMoment.value, -P * a);
    near(r.at(a).deflectionMm, (1000 * P * a ** 3) / (3 * EI));
    near(r.at(L).slopeRad, (P * a ** 2) / (2 * EI));
    near(r.at(a, 'left').shearKn, P);
    near(r.at(a, 'right').shearKn, 0);
    near(r.at(a).momentKnm, 0);
    near(r.peakDeflection.atM, L);
    near(r.peakDeflection.value, r.at(a).deflectionMm + 1000 * r.at(a).slopeRad * (L - a));
  }
});

test('an asymmetric partial uniform load peaks at an interior zero of shear', () => {
  const q = 13,
    s = 1.2,
    e = 3.7,
    L = 4;
  const r = solve({ points: [], distributed: [{ knPerM: q, startM: s, endM: e }] });
  const A = q * (e - s) * (1 - (s + e) / (2 * L));
  const x = s + A / q;
  near(r.leftKn, A);
  near(r.peakMoment.atM, x);
  near(r.at(x).shearKn, 0);
  near(r.peakMoment.value, A * x - (q * (x - s) ** 2) / 2);
  near(r.at(r.peakDeflection.atM).slopeRad, 0);
  assert.ok(r.stations.some((s) => s.atM === r.peakMoment.atM));
  assert.ok(r.stations.some((s) => s.atM === r.peakDeflection.atM));
  assert.ok(r.stations.every((s, i, all) => !i || all[i - 1].atM <= s.atM));
});

test('coincident loads share a single jump, support forces bypass the beam', () => {
  const r = solve({
    points: [
      { atM: 0, loadKn: 12 },
      { atM: 2, loadKn: 7 },
      { atM: 2, loadKn: 3 },
      { atM: 4, loadKn: 1 },
    ],
  });
  assert.equal(r.leftKn, 17);
  assert.equal(r.rightKn, 6);
  assert.deepEqual(
    r.stations.filter((s) => s.atM === 2).map((s) => s.shearKn),
    [5, -5],
  );
  assert.equal(r.at(0, 'left').shearKn, 0);
  assert.equal(r.at(4, 'right').shearKn, 0);
  assert.equal(r.at(0).shearKn, 5);
  assert.equal(r.at(4).shearKn, -5);
  assert.equal(r.at(2).shearKn, -5);
  assert.deepEqual(r.peakDeflection, solve().peakDeflection);
  const onlySupports = solve({
    points: [
      { atM: 0, loadKn: 6 },
      { atM: 4, loadKn: 8 },
    ],
  });
  assert.equal(onlySupports.stressMpa, 0);
  assert.equal(onlySupports.peakDeflection.value, 0);
  assert.equal(onlySupports.peakShear.value, 0);
  for (const x of [NaN, Infinity, -0.01, 4.01]) assert.throws(() => r.at(x), RangeError);
});

// Independent Macaulay integration of the section moment. Each term is
// evaluated relative to the left support, with an initial slope from y(L)=0
// for a simply supported beam. No Gauss nodes or influence functions.
function integrated({ points, distributed, spanM: L, support }) {
  let total = 0,
    torque = 0;
  for (const { loadKn: P, atM: a } of points) {
    total += P;
    torque += P * a;
  }
  for (const { knPerM: q, startM: s, endM: e } of distributed) {
    total += q * (e - s);
    torque += (q * (e ** 2 - s ** 2)) / 2;
  }
  const fixed = support === 'simple' ? 0 : torque;
  const A = total - (torque - fixed) / L;
  function field(x) {
    let shear = A,
      moment = A * x - fixed,
      slope = fixed * x - (A * x * x) / 2,
      y = (fixed * x * x) / 2 - (A * x ** 3) / 6;
    for (const { loadKn: P, atM: a } of points) {
      if (x < a) continue;
      const u = x - a;
      shear -= P;
      moment -= P * u;
      slope += (P * u ** 2) / 2;
      y += (P * u ** 3) / 6;
    }
    for (const { knPerM: q, startM: s, endM: e } of distributed) {
      const u = Math.max(0, x - s),
        v = Math.max(0, x - e);
      shear -= q * (u - v);
      moment -= (q * (u ** 2 - v ** 2)) / 2;
      slope += (q * (u ** 3 - v ** 3)) / 6;
      y += (q * (u ** 4 - v ** 4)) / 24;
    }
    return { shear, moment, slope, y };
  }
  const initial = support === 'simple' ? -field(L).y / L : 0;
  return (x) => {
    const { shear, moment, slope, y } = field(x);
    return {
      shearKn: shear,
      momentKnm: moment,
      slopeRad: (slope + initial) / EI,
      deflectionMm: ((y + initial * x) * 1000) / EI,
    };
  };
}

test('mixed point loads and overlapping strips agree with independent section integration', () => {
  const spanM = 7.45;
  for (const support of ['simple', 'cantilever']) {
    const input = {
      support,
      spanM,
      points: [
        { atM: 0.23, loadKn: 8.6 },
        { atM: 5.7, loadKn: 0 },
        { atM: 6.8, loadKn: 4.4 },
      ],
      distributed: [
        { startM: 0, endM: 3.7, knPerM: 0.83 },
        { startM: 2.1, endM: 5.45, knPerM: 10.2 },
        { startM: 3.1, endM: spanM, knPerM: 1.7 },
      ],
    };
    const r = solve(input),
      reference = integrated(input);
    const stations = [0.23, 2.1, 3.1, 3.7, 5.45, 6.8, r.peakMoment.atM, r.peakDeflection.atM];
    for (let i = 0; i <= 300; i++) stations.push(spanM * (i / 300));
    for (const x of stations) {
      const actual = r.at(x);
      const expected = reference(x);
      for (const key of Object.keys(expected)) near(actual[key], expected[key]);
      assert.ok(Math.abs(expected.shearKn) <= Math.abs(r.peakShear.value) + 1e-10);
      assert.ok(Math.abs(expected.momentKnm) <= Math.abs(r.peakMoment.value) + 1e-10);
      assert.ok(expected.deflectionMm <= r.peakDeflection.value + 1e-10);
    }
    near(r.leftKn + r.rightKn, r.totalKn);
    near(r.leftKn, reference(0).shearKn);
    near(r.fixedKnm, -reference(0).momentKnm);
    near(r.rightKn, -reference(spanM).shearKn);
    if (support === 'simple') near(reference(r.peakDeflection.atM).slopeRad, 0);
  }
});

test('a narrow strip close to a bearing preserves the small reaction and displacements', () => {
  const L = 4,
    d = 2 ** -31;
  const nearRight = solve({ points: [], distributed: [{ startM: L - d, endM: L, knPerM: 1e6 }] });
  const nearLeft = solve({ points: [], distributed: [{ startM: 0, endM: d, knPerM: 1e6 }] });
  const reaction = (1e6 * d * d) / (2 * L);
  near(nearRight.leftKn / reaction, 1);
  near(nearRight.peakDeflection.value / nearLeft.peakDeflection.value, 1);
  near(nearRight.peakMoment.value / nearLeft.peakMoment.value, 1);
  near(nearRight.peakDeflection.atM + nearLeft.peakDeflection.atM, L);
});

test('exact limits, small shortfalls, stress sizing and impossibility', () => {
  const atLimit = { ...exampleBeam(), allowableMpa: 100, deflectionRatio: 300 };
  assert.equal(solve(atLimit).status, 'limit');
  assert.deepEqual(
    solve(atLimit).checks.map((c) => c.margin),
    [0, 0],
  );
  assert.equal(minimumDepth(atLimit), 101);
  assert.equal(solve({ ...atLimit, deflectionRatio: 300 + 1e-9 }).status, 'fail');
  assert.equal(solve({ ...atLimit, allowableMpa: 100 - 1e-9 }).status, 'fail');
  assert.equal(solve({ ...atLimit, allowableMpa: 100 + 1e-9, deflectionRatio: 300 - 1e-9 }).status, 'pass');
  assert.equal(minimumDepth({ ...atLimit, allowableMpa: 25 }), 201);
  assert.equal(minimumDepth({ ...atLimit, allowableMpa: 0.001 }), null);
  assert.equal(minimumDepth({ ...atLimit, points: [{ atM: 0, loadKn: 1 }] }), 1);
  const fractional = { ...atLimit, widthMm: 60.7, depthMm: 105.1, modulusGpa: 183.2, allowableMpa: 112.5 };
  const target = minimumDepth(fractional);
  assert.ok(Number.isInteger(target));
  assert.equal(solve({ ...fractional, depthMm: target }).status, 'pass');
  assert.notEqual(solve({ ...fractional, depthMm: target - 1 }).status, 'pass');
});

test('resizing and editing preserve load positions relative to span and solved snapshots', () => {
  const plan = {
    ...exampleBeam(),
    points: [
      { atM: 2, loadKn: 10 },
      { atM: 4, loadKn: 2 },
    ],
    distributed: [{ startM: 1, endM: 4, knPerM: 6 }],
  };
  const result = solve(plan),
    original = result.at(2);
  const changed = resizeBeam(plan, 6);
  assert.deepEqual(changed.points, [
    { atM: 3, loadKn: 10 },
    { atM: 6, loadKn: 2 },
  ]);
  assert.deepEqual(changed.distributed, [{ startM: 1.5, endM: 6, knPerM: 6 }]);
  assert.equal(plan.spanM, 4);
  assert.deepEqual(resizeBeam(plan, NaN).points, plan.points);
  assert.deepEqual(resizeBeam({ ...plan, spanM: 0 }, 4), plan);
  plan.points[0].loadKn = 0;
  plan.distributed[0].endM = 2;
  assert.deepEqual(result.at(2), original);
  assert.equal(changed.points[0].loadKn, 10);
  assert.equal(changed.distributed[0].endM, 6);
});

test('the maximum supported layout stays finite within the model domain', () => {
  const r = solve({
    support: 'cantilever',
    spanM: 100,
    modulusGpa: 0.001,
    widthMm: 1,
    depthMm: 1,
    points: Array.from({ length: MAX_POINT_LOADS }, () => ({ atM: 100, loadKn: 1e6 })),
    distributed: Array.from({ length: MAX_DISTRIBUTED_LOADS }, () => ({ startM: 0, endM: 100, knPerM: 1e6 })),
  });
  assert.equal(r.status, 'fail');
  assert.ok(r.stations.every((s) => Object.values(s).every(Number.isFinite)));
  assert.ok(r.checks.every((c) => Number.isFinite(c.margin)));
});

test('invalid fields, shapes and physical inputs fail evaluation, sizing and import', () => {
  const plan = exampleBeam(),
    file = JSON.parse(encodeBeam(plan));
  const point = { atM: 2, loadKn: 4 };
  const strip = { startM: 0, endM: 4, knPerM: 2 };
  for (const invalid of [
    { name: ' ' },
    { name: 'A\u202eB' },
    { name: 'x'.repeat(81) },
    { name: null },
    { support: 'fixed' },
    { spanM: 0.049 },
    { spanM: 100.01 },
    { widthMm: 0 },
    { depthMm: 5001 },
    { modulusGpa: Infinity },
    { modulusGpa: 0.0001 },
    { allowableMpa: 0 },
    { deflectionRatio: 10001 },
    { spanM: '4' },
    { status: 'pass' },
    { points: null },
    { points: [] },
    { distributed: {} },
    { points: [null] },
    { points: [{ atM: 0, loadKn: 0 }] },
    { points: [{ ...point, atM: -1 }] },
    { points: [{ ...point, atM: 4.01 }] },
    { points: [{ ...point, loadKn: 1e6 + 1 }] },
    { points: [{ ...point, loadKn: -1 }] },
    { points: [{ ...point, extra: true }] },
    { points: Array(MAX_POINT_LOADS + 1).fill(point) },
    { distributed: [{ ...strip, startM: 4 }] },
    { distributed: [{ ...strip, startM: 3, endM: 2 }] },
    { distributed: [{ ...strip, endM: 4.01 }] },
    { distributed: [{ ...strip, knPerM: NaN }] },
    { distributed: [{ ...strip, knPerM: -1 }] },
    { distributed: [{ ...strip, extra: true }] },
    { distributed: Array(MAX_DISTRIBUTED_LOADS + 1).fill(strip) },
  ]) {
    const bad = { ...plan, ...invalid };
    const r = evaluateBeam(bad);
    assert.equal(r.status, 'invalid');
    assert.ok(r.error.length > 0);
    assert.equal(minimumDepth(bad), null);
    assert.throws(() => encodeBeam(bad));
    assert.throws(() => decodeBeam(JSON.stringify({ ...file, plan: bad })));
    assert.throws(() => decodeBeam(JSON.stringify({ ...file, comparison: bad })));
  }
});

test('files are bounded, versioned and contain only replayable beam inputs', () => {
  const plan = exampleBeam();
  const comparison = { ...plan, depthMm: 107, distributed: [{ startM: 0.7, endM: 3.95, knPerM: 0.25 }] };
  const text = encodeBeam(plan, comparison),
    file = JSON.parse(text);
  assert.deepEqual(file, { schema: 'beam-plan', version: BEAM_VERSION, plan, comparison });
  assert.deepEqual(decodeBeam(text), { plan, comparison });
  assert.deepEqual(decodeBeam(encodeBeam(plan)), { plan, comparison: null });
  assert.equal(solve(decodeBeam(text).plan).status, 'fail');
  for (const bad of [
    { ...file, version: '9.0.0' },
    { ...file, schema: 'other' },
    { ...file, comparison: undefined },
    { ...file, result: { status: 'pass' } },
    null,
    [],
  ]) {
    assert.throws(() => decodeBeam(JSON.stringify(bad)));
  }
  assert.throws(() => encodeBeam(plan, {}));
  assert.throws(() => decodeBeam('{?'));
  assert.throws(() => decodeBeam(' '.repeat(BEAM_FILE_MAX_BYTES) + text), /32 KB/);
  const wide = encodeBeam({ ...plan, name: 'ℓ'.repeat(80) }).padEnd(BEAM_FILE_MAX_BYTES - 1, ' ');
  assert.throws(() => decodeBeam(wide), /32 KB/);
});
