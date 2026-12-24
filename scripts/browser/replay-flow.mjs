import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';

export default async function replayFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/verification/');
  const panel = page.getByRole('region', { name: 'On-device checks' });
  const button = (name) => panel.getByRole('button', { name });
  const filter = panel.getByRole('combobox', { name: 'Filter checks' });
  const query = panel.getByRole('searchbox', { name: 'Find a check' });
  const cases = panel.locator('.replay-case');
  await button('Run checks').click();
  await panel.getByText('132 of 132 cases matched').waitFor();
  await button('Inspect measurements').click();
  await filter.selectOption('planner');
  assert.equal(await cases.count(), 10);
  await filter.selectOption('shortfall');
  assert.equal(await cases.count(), 5);
  await query.fill('cable');
  assert.equal(await cases.count(), 1);
  const first = cases.first().locator('summary').first();
  await first.focus();
  await page.keyboard.press('Enter');
  const table = cases.first().getByRole('table');
  await table.waitFor();
  assert.match(await table.innerText(), /-0\.237605/);
  assert.match(await table.innerText(), /Over limit/);
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Verification overflow at ' + width,
    );
    if (width === 320 || width === 1440) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 320);
      const failures = await page.evaluate(async () =>
        (
          await window.axe.run('.replay-panel', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      );
      assert.deepEqual(failures, []);
    }
  }
  const [file] = await Promise.all([page.waitForEvent('download'), button(/Download results/).click()]);
  const result = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.equal(result.format, 'engcalc.reference-replay.v1');
  assert.equal(result.matched, 132);
  assert.equal(result.checks.length, 132);
  assert.equal(result.formulaCount, 122);
  assert.equal(result.plannerCount, 10);
  const example = result.checks.find((c) => c.sample.includes('Long cable'));
  assert.ok(example.matched && example.readings[1].measured < 0);
  assert.equal(example.relativeTolerance, 1e-10);
  await query.clear();
  await filter.selectOption('mismatch');
  await panel.getByText('All replayed cases matched.').waitFor();
  await filter.selectOption('formula');
  assert.equal(await cases.count(), 10);
  await button('Show 10 more checks').click();
  assert.equal(await cases.count(), 20);
  await button('Run again').click();
  await button('Inspect measurements').waitFor();
  assert.equal(await page.locator('.verification-record a').count(), 68);
  assert.deepEqual(errors, []);
  return 'Replayed 122 formula cases and 10 planner cases on device, including expected shortfalls, filtering and raw evidence export.';
}
