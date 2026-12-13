import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { scorePilot } from '../scripts/score-pilot.mjs';

const worksheet = JSON.parse(readFileSync(new URL('../docs/pilot-blank.json', import.meta.url), 'utf8'));

// Synthetic boundary cases exercise the scorer. The shipped worksheet stays empty.
function testStudy() {
  const study = structuredClone(worksheet);
  for (const [i, pair] of study.pairs.entries()) {
    pair.team = i % 2 ? 'T1' : 'T2';
    const decision = i % 2 ? 'pass' : 'fail';
    pair.sheet = { expected: decision, decision, seconds: 400, bothLimits: true,
      sourceIdentified: true, unaided: true, missedCriticalWarnings: 0 };
    pair.hub = { ...pair.sheet, seconds: [200, 240, 280, 300, 301][i] };
    pair.followUpDays = 14;
    if (i < 3) pair.secondCase = { kind: 'real', day: 14 };
  }
  return study;
}

test('blank worksheet leaves all gates pending without a fabricated score', () => {
  const score = scorePilot(worksheet);
  assert.equal(score.decision, 'pending');
  assert.equal(score.hub.attempts, 0);
  assert.equal(score.medianSavingPct, null);
  assert.equal(score.followUpsPending, 5);
  assert.ok(Object.values(score.gates).every((value) => value === null));
});

test('inclusive thresholds accept four timely outcomes, 30% paired median and three day-14 cases', () => {
  const score = scorePilot(testStudy());
  assert.equal(score.decision, 'continue');
  assert.equal(score.hub.withinFiveMinutes, 4);
  assert.equal(score.repeatCount, 3);
  assert.equal(score.pairedCorrect, 5);
  assert.equal(score.medianSavingPct, 30);
  assert.ok(Object.values(score.gates).every(Boolean));
});

test('incorrect and abandoned reviews count as failures and stay out of paired savings', () => {
  const study = testStudy();
  study.pairs[0].hub.bothLimits = false;
  study.pairs[1].sheet.decision = 'abandoned';
  study.pairs[1].sheet.seconds = null;
  study.pairs[2].hub.unaided = false;
  study.pairs[3].hub.sourceIdentified = false;
  const score = scorePilot(study);
  assert.equal(score.hub.failed, 3);
  assert.equal(score.sheet.failed, 1);
  assert.equal(score.sheet.abandoned, 1);
  assert.equal(score.pairedCorrect, 1);
  assert.equal(score.rows[0].savingPct, null);
  assert.equal(score.medianSavingPct, 24.75);
  assert.equal(score.decision, 'repair');
});

test('the even median averages the middle paired percentages and retains slower Hub attempts', () => {
  const study = testStudy();
  study.pairs[0].sheet.seconds = 100;
  study.pairs[4].sheet.decision = 'abandoned';
  const score = scorePilot(study);
  assert.equal(score.rows[0].savingPct, -100);
  assert.equal(score.pairedCorrect, 4);
  assert.equal(score.medianSavingPct, 27.5);
  assert.equal(score.decision, 'narrow');
});

test('a single false pass pauses immediately and a missed critical warning blocks progression', () => {
  const study = testStudy();
  study.pairs[0].hub.missedCriticalWarnings = 1;
  assert.equal(scorePilot(study).decision, 'repair');
  study.pairs[0].hub.decision = 'pass';
  study.pairs[4].followUpDays = null;
  const score = scorePilot(study);
  assert.equal(score.hub.falsePasses, 1);
  assert.equal(score.gates.zeroFalsePasses, false);
  assert.equal(score.gates.zeroMissedCriticalWarnings, false);
  assert.equal(score.decision, 'pause');
});

test('replayed demos and late real cases do not count, incomplete follow-up stays pending', () => {
  const study = testStudy();
  study.pairs[0].secondCase.kind = 'demo';
  study.pairs[1].followUpDays = 15;
  study.pairs[1].secondCase.day = 15;
  const score = scorePilot(study);
  assert.equal(score.repeatCount, 1);
  assert.equal(score.decision, 'narrow');
  study.pairs[2].secondCase.kind = 'demo';
  assert.equal(scorePilot(study).decision, 'stop expansion');
  study.pairs[4].followUpDays = 13;
  assert.equal(scorePilot(study).decision, 'pending');
});

test('a missing critical-warning score or failing test case blocks a positive conclusion', () => {
  const study = testStudy();
  study.pairs[1].sheet.missedCriticalWarnings = null;
  assert.equal(scorePilot(study).decision, 'pending');
  study.pairs[1].sheet.missedCriticalWarnings = 0;
  for (const pair of study.pairs) {
    pair.hub.expected = 'pass';
    pair.hub.decision = 'pass';
  }
  assert.equal(scorePilot(study).gates.zeroFalsePasses, null);
  assert.equal(scorePilot(study).decision, 'pending');
});

test('rejects duplicate IDs, partial verdicts, nonpositive time, invalid order and impossible dates', () => {
  for (const change of [
    (pair) => { pair.id = 'B'; },
    (pair) => { pair.hub.sourceIdentified = null; },
    (pair) => { pair.sheet.seconds = 0; },
    (pair) => { pair.order = 'hub-first'; },
    (pair) => { pair.secondCase.day = 15; },
  ]) {
    const study = testStudy();
    change(study.pairs[0]);
    assert.throws(() => scorePilot(study));
  }
});
