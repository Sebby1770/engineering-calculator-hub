import { chainStep, decodeChain, encodeChain } from './chain.ts';
import { readCopy, stageCopy } from './tabCopy.ts';

const KEY = 'engcalc.chain.transfer.';

export function stageFirstStep(storage: Storage, slug: string, values: Record<string, string>) {
  const text = encodeChain([chainStep(slug, values)]);
  return stageCopy(storage, KEY, text);
}

export function readFirstStep(storage: Storage, id: string) {
  const steps = decodeChain(readCopy(storage, KEY, id));
  if (steps.length !== 1) throw new Error('A calculator copy must have one step.');
  return steps[0];
}
