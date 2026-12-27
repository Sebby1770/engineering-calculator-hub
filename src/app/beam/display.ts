import type { BeamPlan, BeamResult } from '@/lib/beamPlan';

export type Design = {
  plan: BeamPlan;
  result: BeamResult;
};

export function format(n: number, precision = 4) {
  if (Math.abs(n) >= 1e6 || (n !== 0 && Math.abs(n) < 0.001)) {
    return Number(n.toPrecision(precision)).toExponential().replace('e+', 'e');
  }
  return String(Number(n.toPrecision(precision)));
}

export function verdict(result: BeamResult) {
  return { pass: 'Within limits', limit: 'At limit', fail: 'Over limit' }[result.status];
}

export function describe(plan: BeamPlan) {
  return `${plan.support === 'simple' ? 'Simply supported' : 'Cantilever'} · ${plan.spanM} m · ${plan.widthMm} × ${plan.depthMm} mm`;
}

export function download(name: string, type: string, data: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([data], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1500);
}
