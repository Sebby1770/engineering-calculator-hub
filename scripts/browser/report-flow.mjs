import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';

export default async function reportFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const pick = (label, name) =>
    page.getByRole('group', { name: label, exact: true }).getByRole('button', { name, exact: true }).click();
  const summary = (hasText) => page.locator('.report-summary').filter({ hasText }).waitFor();
  const planner = page.getByRole('link', { name: /Open planner/ });
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFileSync(await file.path());
  };
  await page.goto(base + '/');
  for (const [tab, label, value, query] of [
    ['Facility', 'Power modules', 'Normal', 'mode=normal'],
    ['Battery', 'Number of rounds', '5', 'cycles=5'],
    ['Sensor', 'Peak sensor input', '6 V', 'maxV=6'],
  ]) {
    await pick('Choose a live example', tab);
    await pick(label, value);
    assert.ok((await planner.getAttribute('href')).endsWith('?' + query));
  }
  await planner.click();
  await page.locator('.ss-scope [role=status]').filter({ hasText: 'Over limit' }).waitFor();
  assert.equal(await page.getByRole('spinbutton', { name: 'Maximum input', exact: true }).inputValue(), '6');
  await page.goto(base + '/report/');
  await summary('1 case needs attention');
  const saved = () => page.evaluate(() => JSON.stringify(localStorage));
  const initial = await saved();
  await button(/^Needs attention/).click();
  assert.equal(await page.locator('.report-records .report-item:visible').count(), 1);
  await pick('Compare Redacted design review', 'Baseline');
  await summary('All selected cases have headroom');
  await button('Reset selections').click();
  await summary('1 case needs attention');
  await button('Rover field trial').click();
  await summary('2 cases need attention');
  assert.equal(new URL(page.url()).searchParams.get('example'), 'rover');
  const original = await download(/^Original bundle/);
  await button('Inspect Rover supply cable').click();
  const detail = page.locator('.report-checks').first();
  assert.match(await detail.innerText(), /-0\.238/);
  assert.match(await detail.innerText(), /106 mΩ/);
  await pick('Compare Rover supply cable', 'Pinned 1');
  await summary('1 case needs attention');
  await button('Inspect Pressure transducer').click();
  await pick('Compare Pressure transducer', 'Pinned 1');
  await summary('All selected cases have headroom');
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Report overflow at ' + width,
    );
    if (width === 320 || width === 1440) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 320);
      const failures = await page.evaluate(async () =>
        (
          await window.axe.run('.project-report', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      );
      assert.deepEqual(failures, []);
    }
  }
  const csv = (await download(/^Checks CSV/)).toString();
  assert.match(csv, /Converter input/);
  assert.match(csv, /Pinned 1/);
  assert.doesNotMatch(csv, /,fail,/);
  await button('Inspect Rover supply cable').click();
  await button(/^Needs attention/).click();
  assert.equal(await page.locator('.report-records .report-item:visible').count(), 0);
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.report-detail-body:visible').count(), 2);
  await page.emulateMedia({ media: 'screen' });
  const picker = page.getByLabel('Choose report bundle');
  const file = (buffer) => ({ name: 'sample.json', mimeType: 'application/json', buffer });
  await picker.setInputFiles(file(Buffer.from('{}')));
  await page.getByText(/displayed report has not changed/).waitFor();
  await summary('All selected cases have headroom');
  assert.deepEqual(await download(/^Original bundle/), original);
  await picker.setInputFiles(file(original));
  await summary('2 cases need attention');
  await page.getByText(/Bundle preview · Design report/).waitFor();
  assert.equal(await saved(), initial);
  await pick('Compare Rover supply cable', 'Pinned 1');
  await button(/^Import as copy/).click();
  await page.getByText('Saved plans · 2').waitFor();
  await page.getByRole('link', { name: /Project report/ }).click();
  await summary('2 cases need attention');
  assert.ok(new URL(page.url()).searchParams.get('project'));
  await button('Inspect Pressure transducer').click();
  await page.getByRole('link', { name: /Open saved plan/ }).click();
  await page.locator('.ss-scope [role=status]').filter({ hasText: 'Over limit' }).waitFor();
  assert.equal(await page.getByRole('spinbutton', { name: 'Maximum input', exact: true }).inputValue(), '6');
  assert.deepEqual(errors, []);
  return 'Live examples and reports passed case comparison, input changes, filtering, accessibility, print, CSV, safe preview, import and reopening.';
}
