import test from 'node:test';
import assert from 'node:assert/strict';
import { chainTools, runChain } from '../src/lib/chain.ts';
import { calculateFormulaRun, runValues } from '../src/lib/formulaRuns.ts';
import { formulaQueryValues } from '../src/lib/formulaInputs.ts';
import { stageFirstStep, readFirstStep } from '../src/lib/firstStep.ts';
import { readDesign } from '../src/lib/labTransfer.ts';

function store() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key: (n) => [...data.keys()][n],
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
    getItem: (k) => data.get(k) ?? null,
  };
}

test('all 36 formula runs open as equivalent first steps, with bounded tab-local copies', () => {
  const storage = store();
  const ids = [];
  assert.equal(chainTools.length, 36);
  for (const tool of chainTools) {
    const values = formulaQueryValues(tool.fields, new URLSearchParams());
    const run = calculateFormulaRun(tool, values);
    const id = stageFirstStep(storage, tool.slug, runValues(run));
    ids.push(id);
    assert.match(id, /^\d{13}-[a-f0-9-]{36}$/);
    assert.throws(() => readDesign(storage, id));
    assert.throws(() => readFirstStep(store(), id));
    const result = runChain([readFirstStep(storage, id)])[0].result;
    assert.deepEqual(
      result.outputs.map((o) => String(o.value)),
      run.outputs.map((o) => o.value),
      tool.slug,
    );
  }
  assert.equal(storage.length, 8);
  assert.throws(() => readFirstStep(storage, ids[0]));
  assert.throws(() => readFirstStep(storage, 'bad'));
  storage.setItem(storage.key(0), '{}');
  assert.throws(() => readFirstStep(storage, storage.key(0).slice(-50)));
});
