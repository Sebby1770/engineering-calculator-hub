import { Decimal } from 'decimal.js';
import { runChain, type ChainRun, type ChainStep } from './chain.ts';

export type ChainAxis = { index: number; id: string; label: string; unit?: string };

export function chainAxes(steps: ChainStep[], runs: ChainRun[]) {
  return runs.flatMap((run, index) =>
    run.fields.flatMap(({ id, label, unit, quantityKind, options }) => {
      if (
        options ||
        typeof steps[index].inputs[id] !== 'string' ||
        !run.values[id] ||
        quantityKind === 'count' ||
        quantityKind === 'resolution'
      )
        return [];
      return [{ index, id, label, unit }];
    }),
  );
}

export function chainTargets(steps: ChainStep[], runs: ChainRun[], input: ChainAxis) {
  const reachable = new Set([input.index]);
  steps.forEach(({ inputs }, i) => {
    if (Object.values(inputs).some((v) => typeof v !== 'string' && reachable.has(v.step - 1)))
      reachable.add(i);
  });
  return Array.from(reachable)
    .reverse()
    .flatMap((index) =>
      (runs[index].result?.outputs ?? []).flatMap(({ id, label, unit, numericValue }) =>
        Number.isFinite(numericValue) ? [{ index, id, label, unit }] : [],
      ),
    );
}

// Sample actual runs, including rule checks and unit conversions. A point may
// only be applied when the entire workflow is valid, even on a parallel branch.
export function chainStudy(steps: ChainStep[], input: ChainAxis, output: ChainAxis) {
  const start = steps[input.index].inputs[input.id];
  if (typeof start !== 'string') throw new Error('Choose a manual input.');
  const base = new Decimal(start);
  if (!base.isFinite() || base.isZero()) throw new Error('Choose a nonzero input.');
  return Array.from({ length: 21 }, (_, i) => {
    const x = base.times(80 + 2 * i).div(100);
    const next = steps.map((step, j) =>
      input.index === j ? { slug: step.slug, inputs: { ...step.inputs, [input.id]: x.toString() } } : step,
    );
    const runs = runChain(next);
    const issue = runs.findIndex((run) => run.error);
    const y = runs[output.index]?.result?.outputs.find((item) => item.id === output.id)?.numericValue;
    const error =
      issue !== -1
        ? `Step ${issue + 1} · ${runs[issue].error}`
        : y === undefined
          ? 'Output unavailable for this sample.'
          : undefined;
    return { x: x.toNumber(), y: error ? undefined : y, error, steps: next };
  });
}
