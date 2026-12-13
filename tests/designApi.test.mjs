import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { POST } from '../src/app/api/v1/evaluate/route.ts';
import { defaultDesignInputs, designLinks, evaluateDesign } from '../src/lib/designEngine.ts';

const sample = JSON.parse(readFileSync(new URL('../docs/DESIGN_API.md', import.meta.url), 'utf8').split("<<'JSON'\n")[1].split('\nJSON')[0]);
const current = { id: 'case-1', template: 'rack', inputs: defaultDesignInputs('rack') };
const batch = (cases) => ({ engineVersion: '1.0.0', cases });
function send(payload, headers = {}) {
  return POST(new Request('http://localhost:3000/api/v1/evaluate', {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  }));
}

test('the documented mixed-template batch matches local engine results and canonical units', async () => {
  const response = await send(sample, { 'content-type': 'application/json; charset=utf-8', origin: 'http://localhost:3000' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const { results, engineVersion } = await response.json();
  assert.equal(engineVersion, sample.engineVersion);
  assert.equal(results.length, 2);
  for (const [index, { id, template, inputs, units }] of sample.cases.entries()) {
    assert.deepEqual(results[index], { id, ...evaluateDesign(template, inputs, units) });
  }
  assert.equal(results[0].inputs.cpKjKgK, 4.18);
  assert.equal(results[0].nominalStatus, 'pass');
  assert.equal(results[0].rangeStatus, 'fail');
  assert.equal(results[1].status, 'pass');
});

test('the endpoint rejects unsupported versions, origins, payloads and lengths before evaluation', async () => {
  assert.equal((await send({ ...sample, engineVersion: '0.9.0' })).status, 409);
  assert.equal((await send(sample, { origin: 'https://foreign.example' })).status, 403);
  assert.equal((await send(sample, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await send(sample, { 'content-length': '32769' })).status, 413);
  assert.equal((await send('µ'.repeat(16385))).status, 413);
  for (const body of ['{', 'null', [], batch([]), batch(Array(21).fill(current)), { ...sample, extra: 0 }]) {
    assert.equal((await send(body)).status, 400);
  }
});

test('one malformed design rejects a batch atomically and identifies the offending index', async () => {
  const drive = { ...sample.cases[1], links: designLinks.drive };
  for (const invalid of [
    current, { ...drive, id: 'invalid id' }, { ...drive, missing: 1 }, { ...drive, links: [] },
    { ...drive, links: [{ ...designLinks.drive[0], outputId: 'outputSpeed' }] }, { ...drive, links: [null] },
    { ...drive, template: 'constructor' }, { ...drive, inputs: { ...drive.inputs, teeth1: '20' } },
    { ...drive, inputs: { ...drive.inputs, additional: 1 } }, { ...drive, inputs: {} },
    { ...drive, units: { torqueInNm: 'J' } }, { ...drive, units: null }, { ...drive, units: { rpmIn: 1 } },
  ]) {
    const response = await send(batch([current, invalid]));
    assert.equal(response.status, 422);
    const error = await response.json();
    assert.equal(error.index, 1);
    assert.equal(error.results, undefined);
  }
  assert.equal((await send(batch([current, drive]))).status, 200);
});

test('a burst is bounded per client and includes a retry delay', async () => {
  const headers = { 'x-real-ip': '192.0.2.51' };
  for (let i = 0; i < 60; i++) assert.equal((await send(batch([current]), headers)).status, 200);
  const response = await send(batch([current]), headers);
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
});
