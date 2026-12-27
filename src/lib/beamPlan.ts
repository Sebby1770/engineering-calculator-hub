export const BEAM_VERSION = '1.0.0';
export const BEAM_FILE_MAX_BYTES = 32_000;
export const MAX_POINT_LOADS = 12;
export const MAX_DISTRIBUTED_LOADS = 8;
export type PointLoad = { atM: number; loadKn: number };
export type DistributedLoad = { startM: number; endM: number; knPerM: number };
export type BeamPlan = {
  name: string;
  support: 'simple' | 'cantilever';
  spanM: number;
  widthMm: number;
  depthMm: number;
  modulusGpa: number;
  allowableMpa: number;
  deflectionRatio: number;
  points: PointLoad[];
  distributed: DistributedLoad[];
};
export type BeamDocument = { plan: BeamPlan; comparison: BeamPlan | null };
export type BeamStation = {
  atM: number;
  shearKn: number;
  momentKnm: number;
  deflectionMm: number;
  slopeRad: number;
};
type Peak = { atM: number; value: number };
export type BeamResult = {
  status: 'pass' | 'limit' | 'fail';
  leftKn: number;
  rightKn: number;
  fixedKnm: number;
  totalKn: number;
  stressMpa: number;
  limitMm: number;
  inertiaMm4: number;
  peakMoment: Peak;
  peakShear: Peak;
  peakDeflection: Peak;
  checks: { label: 'Bending stress' | 'Deflection'; unit: 'MPa' | 'mm'; margin: number }[];
  stations: BeamStation[];
  at: (atM: number, side?: 'left' | 'right') => BeamStation;
};
export function exampleBeam(): BeamPlan {
  return {
    name: 'Workshop beam',
    support: 'simple',
    spanM: 4,
    widthMm: 60,
    depthMm: 100,
    modulusGpa: 200,
    allowableMpa: 150,
    deflectionRatio: 360,
    points: [{ atM: 2, loadKn: 10 }],
    distributed: [],
  };
}

function within(x: number, min: number, max: number) {
  return Number.isFinite(x) && x >= min && x <= max;
}

// Keep relative positions when the span is edited. Preserve absolute positions
// during incomplete edits, and keep endpoints exactly attached to their supports.
export function resizeBeam(plan: BeamPlan, spanM: number): BeamPlan {
  const resize = within(plan.spanM, 0.05, 100) && within(spanM, 0.05, 100) && plan.spanM !== spanM;
  const scale = (x: number) => (resize ? (x / plan.spanM) * spanM : x);
  return {
    ...plan,
    spanM,
    points: plan.points.map((p) => ({ ...p, atM: scale(p.atM) })),
    distributed: plan.distributed.map((q) => ({ ...q, startM: scale(q.startM), endM: scale(q.endM) })),
  };
}

function exact(value: unknown, fields: string[]) {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((key) => Object.hasOwn(value, key))
  );
}

function validate(plan: BeamPlan) {
  if (
    !exact(plan, [
      'name',
      'support',
      'spanM',
      'widthMm',
      'depthMm',
      'modulusGpa',
      'allowableMpa',
      'deflectionRatio',
      'points',
      'distributed',
    ])
  )
    throw new Error('Check the beam plan for missing or unexpected fields.');
  if (
    typeof plan.name !== 'string' ||
    !plan.name.trim() ||
    plan.name.length > 80 ||
    /[\p{Cc}\p{Bidi_Control}]/u.test(plan.name)
  )
    throw new Error('Enter a beam name of 1 to 80 characters.');
  if (plan.support !== 'simple' && plan.support !== 'cantilever')
    throw new Error('Select simple supports or a cantilever.');
  if (!within(plan.spanM, 0.05, 100)) throw new Error('Enter a span from 0.05 to 100 m.');
  if (!within(plan.widthMm, 1, 5000) || !within(plan.depthMm, 1, 5000))
    throw new Error('Enter width and depth from 1 to 5,000 mm.');
  if (!within(plan.modulusGpa, 0.001, 1000))
    throw new Error('Enter an elastic modulus from 0.001 to 1,000 GPa.');
  if (!within(plan.allowableMpa, 0.001, 10000))
    throw new Error('Enter an allowable stress from 0.001 to 10,000 MPa.');
  if (!within(plan.deflectionRatio, 1, 10000)) throw new Error('Enter a deflection ratio from 1 to 10,000.');
  if (!Array.isArray(plan.points) || plan.points.length > MAX_POINT_LOADS)
    throw new Error(`Use up to ${MAX_POINT_LOADS} point loads.`);
  if (!Array.isArray(plan.distributed) || plan.distributed.length > MAX_DISTRIBUTED_LOADS)
    throw new Error(`Use up to ${MAX_DISTRIBUTED_LOADS} distributed loads.`);
  let loaded = false;
  for (const [i, p] of plan.points.entries()) {
    if (!exact(p, ['atM', 'loadKn']) || !within(p.atM, 0, plan.spanM))
      throw new Error(`Place point load ${i + 1} between 0 and ${plan.spanM} m.`);
    if (!within(p.loadKn, 0, 1e6)) throw new Error(`Enter point load ${i + 1} from 0 to 1,000,000 kN.`);
    loaded ||= p.loadKn > 0;
  }
  for (const [i, q] of plan.distributed.entries()) {
    if (
      !exact(q, ['startM', 'endM', 'knPerM']) ||
      !within(q.startM, 0, plan.spanM) ||
      !within(q.endM, 0, plan.spanM) ||
      q.startM >= q.endM
    )
      throw new Error(`Set distributed load ${i + 1} within the span, with start before end.`);
    if (!within(q.knPerM, 0, 1e6))
      throw new Error(`Enter distributed load ${i + 1} from 0 to 1,000,000 kN/m.`);
    loaded ||= q.knPerM > 0;
  }
  if (!loaded) throw new Error('Enter at least one positive load.');
}

function checkSize(text: string) {
  if (
    typeof text !== 'string' ||
    text.length > BEAM_FILE_MAX_BYTES ||
    new TextEncoder().encode(text).length > BEAM_FILE_MAX_BYTES
  )
    throw new Error('Choose a beam JSON file up to 32 KB.');
}
export function encodeBeam(plan: BeamPlan, comparison: BeamPlan | null = null): string {
  validate(plan);
  if (comparison !== null) validate(comparison);
  const text = JSON.stringify({ schema: 'beam-plan', version: BEAM_VERSION, plan, comparison }, null, 2);
  checkSize(text);
  return text;
}
export function decodeBeam(text: string): BeamDocument {
  checkSize(text);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Choose a valid beam JSON file.');
  }
  if (
    !exact(data, ['schema', 'version', 'plan', 'comparison']) ||
    data.schema !== 'beam-plan' ||
    data.version !== BEAM_VERSION
  )
    throw new Error('Unsupported beam file or model version.');
  validate(data.plan);
  if (data.comparison !== null) validate(data.comparison);
  return { plan: data.plan, comparison: data.comparison };
}

// Each node carries half of the integral's weight on the unit interval.
// Splitting the strip at the cut keeps the point-load response cubic or
// lower in the load position, so two Gauss nodes integrate it exactly.
const gaussNodes = [0.5 - 0.5 / Math.sqrt(3), 0.5 + 0.5 / Math.sqrt(3)];

function response(plan: BeamPlan, ei: number): BeamResult['at'] {
  const { spanM: L, support } = plan;
  // Keep a solved response independent of later edits to the input arrays.
  const points = plan.points.map((p) => ({ ...p }));
  const distributed = plan.distributed.map((q) => ({ ...q }));
  return (x, side = x === L ? 'left' : 'right') => {
    if (!within(x, 0, L)) throw new RangeError('Station must lie within the beam span.');
    let shearKn = 0,
      momentKnm = 0,
      eiDeflection = 0,
      eiSlope = 0;

    // P acts at distances a, b from the left and right ends, respectively.
    // "before" means the cut is immediately to the left of the force or earlier.
    function point(P: number, a: number, b: number, before: boolean) {
      if (support === 'cantilever') {
        if (before) {
          shearKn += P;
          momentKnm -= P * (a - x);
        }
        const near = Math.min(x, a),
          far = Math.max(x, a);
        eiDeflection += (P * near ** 2 * (3 * far - near)) / 6;
        eiSlope += before ? (P * x * (2 * a - x)) / 2 : (P * a * a) / 2;
      } else {
        // Mirror the right half of the influence function. This form of
        // L² − b² − x² avoids cancellation near either support.
        const z = before ? x : L - x;
        const distance = before ? a : b;
        const reaction = (P * (before ? b : a)) / L;
        const sign = before ? 1 : -1;
        const factor = 2 * a * b + (distance - z) * (distance + z);
        shearKn += sign * reaction;
        momentKnm += reaction * z;
        eiDeflection += (reaction * z * factor) / 6;
        eiSlope += (sign * reaction * (factor - 2 * z * z)) / 6;
      }
    }
    function strip(start: number, end: number, q: number, before: boolean) {
      const length = end - start;
      if (length <= 0) return;
      for (const t of gaussNodes)
        point((q * length) / 2, start + t * length, L - end + (1 - t) * length, before);
    }
    for (const p of points) point(p.loadKn, p.atM, L - p.atM, x < p.atM || (x === p.atM && side === 'left'));
    for (const q of distributed) {
      strip(q.startM, Math.min(x, q.endM), q.knPerM, false);
      strip(Math.max(x, q.startM), q.endM, q.knPerM, true);
    }
    if ((x === 0 && side === 'left') || (x === L && side === 'right')) {
      shearKn = 0;
      momentKnm = 0;
    }
    return { atM: x, shearKn, momentKnm, deflectionMm: (eiDeflection * 1000) / ei, slopeRad: eiSlope / ei };
  };
}

function reactions({ spanM: L, support, points, distributed }: BeamPlan) {
  let totalKn = 0,
    leftKn = 0,
    rightKn = 0,
    fixedKnm = 0;
  function add(force: number, a: number, b: number) {
    totalKn += force;
    if (support === 'simple') {
      leftKn += (force * b) / L;
      rightKn += (force * a) / L;
    } else {
      leftKn += force;
      fixedKnm += force * a;
    }
  }
  for (const p of points) add(p.loadKn, p.atM, L - p.atM);
  for (const q of distributed) {
    const half = (q.endM - q.startM) / 2;
    add(q.knPerM * 2 * half, q.startM + half, L - q.endM + half);
  }
  return { totalKn, leftKn, rightKn, fixedKnm };
}

function extrema(plan: BeamPlan, at: BeamResult['at']) {
  const { spanM: L } = plan;
  const jumps = new Set(plan.points.filter((p) => p.loadKn > 0 && p.atM > 0 && p.atM < L).map((p) => p.atM));
  const cuts = Array.from(
    new Set([0, L, ...jumps, ...plan.distributed.flatMap((q) => [q.startM, q.endM])]),
  ).sort((a, b) => a - b);
  const critical = new Set(cuts);
  // V is affine on each open interval. Inspect both sides of every jump
  // along with internal roots of V = dM/dx.
  for (let i = 1; i < cuts.length; i++) {
    const x0 = cuts[i - 1],
      x1 = cuts[i];
    const v0 = at(x0, 'right').shearKn,
      v1 = at(x1, 'left').shearKn;
    if (v0 > 0 && v1 < 0) critical.add(x0 + (x1 - x0) * (v0 / (v0 - v1)));
  }
  // Downward loads give one sign of curvature. A cantilever peaks at
  // the free end. For simple supports the slope decreases through zero.
  if (plan.support === 'simple') {
    let lo = 0,
      hi = L;
    for (let i = 0; i < 56; i++) {
      const x = (lo + hi) / 2;
      const slope = at(x).slopeRad;
      if (slope === 0) {
        lo = hi = x;
        break;
      }
      if (slope > 0) lo = x;
      else hi = x;
    }
    critical.add((lo + hi) / 2);
  }
  function stationsAt(x: number) {
    return jumps.has(x) ? [at(x, 'left'), at(x, 'right')] : [at(x)];
  }
  const candidates = Array.from(critical)
    .sort((a, b) => a - b)
    .flatMap(stationsAt);
  function peak(field: 'momentKnm' | 'shearKn' | 'deflectionMm'): Peak {
    const best = candidates.reduce((a, b) => (Math.abs(b[field]) > Math.abs(a[field]) ? b : a));
    return { atM: best.atM, value: best[field] };
  }
  // Plot sampling never determines a check or a peak.
  for (let i = 1; i < 200; i++) critical.add(L * (i / 200));
  return {
    peakMoment: peak('momentKnm'),
    peakShear: peak('shearKn'),
    peakDeflection: peak('deflectionMm'),
    stations: Array.from(critical)
      .sort((a, b) => a - b)
      .flatMap(stationsAt),
  };
}

function margin(limit: number, demand: number) {
  return Math.abs(limit - demand) <= 64 * Number.EPSILON * Math.max(limit, demand) ? 0 : limit - demand;
}

function calculate(plan: BeamPlan): BeamResult {
  validate(plan);
  const inertiaMm4 = (plan.widthMm * plan.depthMm ** 3) / 12;
  const at = response(plan, plan.modulusGpa * inertiaMm4 * 1e-6); // EI in kN m²
  const peaks = extrema(plan, at);
  const stressMpa = (Math.abs(peaks.peakMoment.value) * 1e6 * plan.depthMm) / (2 * inertiaMm4);
  const limitMm = (plan.spanM * 1000) / plan.deflectionRatio;
  const checks: BeamResult['checks'] = [
    { label: 'Bending stress', unit: 'MPa', margin: margin(plan.allowableMpa, stressMpa) },
    { label: 'Deflection', unit: 'mm', margin: margin(limitMm, peaks.peakDeflection.value) },
  ];
  const status = checks.some((c) => c.margin < 0)
    ? 'fail'
    : checks.some((c) => c.margin === 0)
      ? 'limit'
      : 'pass';
  return { status, ...reactions(plan), stressMpa, limitMm, inertiaMm4, ...peaks, checks, at };
}

export function evaluateBeam(plan: BeamPlan): BeamResult | { status: 'invalid'; error: string } {
  try {
    return calculate(plan);
  } catch (e) {
    return { status: 'invalid', error: e instanceof Error ? e.message : 'Check the beam inputs.' };
  }
}

// For fixed loads and width, stress scales with h⁻² and deflection with h⁻³.
// Require a strictly positive reserve in both checks, including on a replay.
export function minimumDepth(plan: BeamPlan): number | null {
  const result = evaluateBeam(plan);
  if (result.status === 'invalid') return null;
  const stressDepth = plan.depthMm * Math.sqrt(result.stressMpa / plan.allowableMpa);
  const deflectionDepth = plan.depthMm * Math.cbrt(result.peakDeflection.value / result.limitMm);
  let depth = Math.max(1, Math.floor(Math.max(stressDepth, deflectionDepth)));
  while (depth <= 5000) {
    if (calculate({ ...plan, depthMm: depth }).status === 'pass') return depth;
    depth++;
  }
  return null;
}
