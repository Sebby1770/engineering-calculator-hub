import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function scoreAttempt(attempt, name) {
  requireValid(attempt && typeof attempt === 'object', `${name} is missing.`);
  const { expected, decision, seconds, bothLimits, sourceIdentified, unaided, missedCriticalWarnings } = attempt;
  requireValid([null, 'pass', 'fail'].includes(expected), `${name} needs a valid answer key.`);
  requireValid([null, 'pass', 'fail', 'abandoned'].includes(decision), `${name} has an invalid decision.`);
  requireValid(seconds === null || (Number.isFinite(seconds) && seconds > 0), `${name} time must be positive.`);
  requireValid(missedCriticalWarnings === null || (Number.isSafeInteger(missedCriticalWarnings) && missedCriticalWarnings >= 0),
    `${name} needs a non-negative count of missed critical warnings.`);
  const criteria = [bothLimits, sourceIdentified, unaided];
  requireValid(criteria.every((v) => v === null || typeof v === 'boolean'), `${name} needs true, false or null criteria.`);

  let verdict = 'unobserved';
  if (decision === 'abandoned') verdict = 'abandoned';
  else if (decision !== null) {
    requireValid(expected && seconds !== null && criteria.every((v) => v !== null),
      `${name} needs the answer key, elapsed seconds and all correctness criteria.`);
    if (expected === 'fail' && decision === 'pass') verdict = 'false pass';
    else verdict = expected === decision && criteria.every(Boolean) ? 'correct' : 'incorrect';
  }
  return { seconds, verdict, missedCriticalWarnings };
}

function scoreRepeat(pair) {
  const { followUpDays, secondCase } = pair;
  requireValid(followUpDays === null || (Number.isSafeInteger(followUpDays) && followUpDays >= 0),
    `${pair.id} has invalid follow-up days.`);
  requireValid(secondCase && [null, 'demo', 'real'].includes(secondCase.kind), `${pair.id} needs a valid second case kind.`);
  if (secondCase.kind === null) requireValid(secondCase.day === null, `${pair.id} needs a second case kind.`);
  else {
    requireValid(Number.isSafeInteger(secondCase.day) && secondCase.day >= 0 &&
      followUpDays !== null && secondCase.day <= followUpDays, `${pair.id} has an invalid second case day.`);
    if (secondCase.kind === 'real' && secondCase.day <= 14) return true;
  }
  return followUpDays >= 14 ? false : null;
}

function median(values) {
  if (!values.length) return null;
  const ordered = values.toSorted((a, b) => a - b);
  const middle = Math.floor(ordered.length / 2);
  return ordered.length % 2 === 1 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
}

function summarise(attempts) {
  const observed = attempts.filter((item) => item.verdict !== 'unobserved');
  const correct = observed.filter((item) => item.verdict === 'correct');
  return {
    attempts: observed.length,
    correct: correct.length,
    withinFiveMinutes: correct.filter((item) => item.seconds <= 300).length,
    failed: observed.length - correct.length,
    abandoned: observed.filter((item) => item.verdict === 'abandoned').length,
    falsePasses: observed.filter((item) => item.verdict === 'false pass').length,
    missedCriticalWarnings: observed.reduce((total, item) => total + (item.missedCriticalWarnings ?? 0), 0),
    unscoredWarnings: observed.filter((item) => item.missedCriticalWarnings === null).length,
  };
}

export function scorePilot(data) {
  requireValid(Array.isArray(data?.pairs) && data.pairs.length === 5, 'Provide exactly five anonymous pairs.');
  const ids = new Set();
  const teams = new Set();
  const rows = data.pairs.map((pair, index) => {
    requireValid(typeof pair?.id === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(pair.id) && !ids.has(pair.id),
      `Pair ${index + 1} needs a unique anonymous ID.`);
    ids.add(pair.id);
    requireValid(pair.team === null || (typeof pair.team === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(pair.team)),
      `${pair.id} needs an anonymous team code.`);
    if (pair.team) teams.add(pair.team);
    requireValid(['sheet-first', 'hub-first'].includes(pair.order) && pair.order !== data.pairs[index - 1]?.order,
      `Alternate the task order at pair ${pair.id}.`);
    const sheet = scoreAttempt(pair.sheet, `${pair.id} sheet`);
    const hub = scoreAttempt(pair.hub, `${pair.id} Hub`);
    const savingPct = sheet.verdict === 'correct' && hub.verdict === 'correct'
      ? (sheet.seconds - hub.seconds) / sheet.seconds * 100 : null;
    requireValid(savingPct === null || Number.isFinite(savingPct), `${pair.id} times are outside the supported range.`);
    return { id: pair.id, order: pair.order, sheet, hub, savingPct, repeatByDay14: scoreRepeat(pair) };
  });

  const sheet = summarise(rows.map((row) => row.sheet));
  const hub = summarise(rows.map((row) => row.hub));
  const savings = rows.flatMap((row) => row.savingPct === null ? [] : [row.savingPct]);
  const medianSavingPct = median(savings);
  const repeatCount = rows.filter((row) => row.repeatByDay14 === true).length;
  const followUpsPending = rows.filter((row) => row.repeatByDay14 === null).length;
  const complete = sheet.attempts === 5 && hub.attempts === 5;
  const failuresTested = data.pairs.some((pair) => pair.hub.expected === 'fail' && ['pass', 'fail'].includes(pair.hub.decision));
  const falsePasses = sheet.falsePasses + hub.falsePasses;
  const missed = sheet.missedCriticalWarnings + hub.missedCriticalWarnings;
  const gates = {
    twoTeams: data.pairs.every((pair) => pair.team) ? teams.size >= 2 : null,
    fourCorrectWithinFiveMinutes: hub.attempts === 5 ? hub.withinFiveMinutes >= 4 : null,
    zeroFalsePasses: falsePasses > 0 ? false : complete && failuresTested ? true : null,
    zeroMissedCriticalWarnings: missed > 0 ? false : complete && !sheet.unscoredWarnings && !hub.unscoredWarnings ? true : null,
    medianSavingAtLeast30Pct: complete ? medianSavingPct !== null && medianSavingPct >= 30 : null,
    threeRepeatCasesByDay14: followUpsPending === 0 ? repeatCount >= 3 : null,
  };
  let decision = 'pending';
  if (falsePasses > 0) decision = 'pause';
  else if (missed > 0 || gates.fourCorrectWithinFiveMinutes === false) decision = 'repair';
  else if (Object.values(gates).every((value) => value !== null)) {
    if (!gates.twoTeams) decision = 'expand sample';
    else if (!repeatCount) decision = 'stop expansion';
    else if (!gates.medianSavingAtLeast30Pct || !gates.threeRepeatCasesByDay14) decision = 'narrow';
    else decision = 'continue';
  }
  return {
    decision, gates, teamCount: teams.size, sheet, hub, pairedCorrect: savings.length,
    medianSavingPct, repeatCount, followUpsPending, rows,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const file = process.argv[2] || new URL('../docs/pilot-blank.json', import.meta.url);
    const score = scorePilot(JSON.parse(readFileSync(file, 'utf8')));
    console.log(JSON.stringify(score, null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
