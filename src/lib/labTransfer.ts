import { stageCopy, readCopy } from './tabCopy.ts';
import { planners, type PlanKind } from './savedPlans.ts';

export type LabSource = { kind: PlanKind; text: string; caseIndex: number };

const KEY = 'engcalc.lab.transfer.';
const missing = 'This copy is unavailable in this tab. Reopen the original design or import its JSON file.';
export function stageDesign(storage: Storage, source: LabSource) {
  return stageCopy(storage, KEY, JSON.stringify(source));
}

export function readDesign(storage: Storage, id: string): LabSource {
  const raw = readCopy(storage, KEY, id);
  let source;
  try {
    source = JSON.parse(raw);
  } catch {
    throw new Error(missing);
  }
  if (
    !source ||
    typeof source.kind !== 'string' ||
    !Object.hasOwn(planners, source.kind) ||
    typeof source.text !== 'string' ||
    !Number.isInteger(source.caseIndex) ||
    source.caseIndex < 0
  )
    throw new Error(missing);
  return source;
}
