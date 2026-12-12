import assert from 'node:assert/strict';
import test from 'node:test';
import { countAction, pilotEvents, readCounts, setCounting } from '../src/lib/pilotCounts.ts';

test('pilot counts require explicit opt-in and store only the four counters until disabled', () => {
  const data = new Map();
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
  countAction('exports', storage);
  assert.equal(data.size, 0);
  setCounting(storage, true);
  for (const key of pilotEvents) countAction(key, storage);
  countAction('replays', storage);
  countAction('unexpected text', storage);
  assert.deepEqual(readCounts(storage), { comparisons: 1, exports: 1, replays: 2, additionalProjects: 1 });
  assert.equal(data.size, 1);
  setCounting(storage, false);
  assert.equal(data.size, 0);
  assert.doesNotThrow(() =>
    countAction('exports', {
      getItem: () => {
        throw Error('blocked');
      },
    }),
  );
});
