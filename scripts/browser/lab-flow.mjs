import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import axe from 'axe-core';

export default async function labFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const tiles = page.getByRole('group', { name: 'Sample combinations' });
  const current = () => tiles.locator('button[aria-pressed=true]').getAttribute('aria-label');
  const summary = async (text) => page.locator('.lab-map h2').filter({ hasText: text }).waitFor();
  const read = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFileSync(await file.path());
  };
  const upload = async (buffer) =>
    page
      .getByLabel('Choose a planner or study file')
      .setInputFiles({ name: 'sample.json', mimeType: 'application/json', buffer });
  await page.goto(base + '/');
  await page
    .getByRole('group', { name: 'Choose a live example' })
    .getByRole('button', { name: 'Lab' })
    .click();
  const mini = page.getByRole('group', { name: 'Rover operating map' });
  const marker = mini.locator('button[aria-pressed=true]');
  await marker.press('ArrowLeft');
  assert.match(await marker.getAttribute('aria-label'), /100 mΩ wire, 320 W climb/);
  await page.getByRole('link', { name: 'Inspect in lab' }).click();
  await summary('41 of 99');
  assert.match(await current(), /100 mΩ/);
  await tiles.locator('button[aria-pressed=true]').press('ArrowRight');
  assert.match(await current(), /120 mΩ.*Over limit/);
  await button('Nearest fit').click();
  assert.match(await current(), /100 mΩ.*320 W.*Within limits/);
  await button('Widest buffer').click();
  assert.match(await current(), /60 mΩ.*240 W/);
  await page.getByText(/All 25 samples/).waitFor();
  assert.equal(await page.locator('button[data-buffer~="left"]').count(), 5);
  await button('Original').click();
  await page.getByLabel('Extra reserve').fill('0.5');
  await button('Apply').click();
  await button('Nearest fit').click();
  const point = await current();
  assert.match(point, /Within limits/);
  const saved = await read(/^Study JSON/);
  const csv = (await read(/^Results CSV/)).toString();
  assert.equal(csv.trim().split('\r\n').length, 100);
  assert.match(csv, /"pass","fail","Converter input","V",0.5/);
  await button('Edit ranges').click();
  const dialog = page.getByRole('dialog', { name: 'Edit ranges' });
  const step = dialog.getByLabel('Step').first();
  await step.fill('0');
  assert.ok(await button('Run study').isDisabled());
  await step.fill('5');
  await dialog.getByLabel('Samples').first().fill('7');
  await button('Run 63 cases').click();
  await summary('of 63');
  await upload(saved);
  await summary('of 99');
  assert.equal(await current(), point);
  assert.equal(await page.getByLabel('Extra reserve').inputValue(), '0.5');
  await upload(Buffer.from('{}'));
  await page
    .getByRole('alert')
    .filter({ hasText: /previous study/ })
    .waitFor();
  assert.equal(await current(), point);
  await page.evaluate(axe.source);
  for (const [kind, count, width] of [
    ['Sensor filter', '15 of 99', 320],
    ['Power outage', '20 of 99', 390],
    ['Rack upgrades', '35 of 81', 768],
    ['Rover cable', '41 of 99', 1440],
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await button(kind).click();
    await summary(count);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      kind + ' overflows at ' + width,
    );
    if (width === 320 || width === 1440) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 320);
      const findings = await page.evaluate(async () =>
        (
          await window.axe.run('.lab', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      );
      assert.deepEqual(findings, []);
    }
  }
  await button('Nearest fit').click();
  await page.emulateMedia({ media: 'print' });
  assert.ok(await tiles.isVisible());
  assert.ok(await page.locator('.lab-inspect table').isVisible());
  assert.ok(!(await button('Edit ranges').isVisible()));
  await page.emulateMedia({ media: 'screen' });
  await button('Save to project').click();
  await button('Save snapshot').click();
  await page.getByText(/Saved a snapshot to/).waitFor();
  await button('Open in planner').click();
  await page.getByText(/Opened a copy from Design Lab/).waitFor();
  const wire = page.getByLabel('Wire loop in mΩ');
  assert.equal(await wire.inputValue(), '100');
  await button('Swap missions').click();
  assert.equal(await wire.inputValue(), '120');
  await wire.fill('115');
  await button('Test ranges').click();
  await tiles.waitFor();
  assert.match(await current(), /115 mΩ/);
  assert.ok(!page.url().includes('115 mΩ'));
  await page.goBack();
  await page.getByText(/Opened a copy from Design Lab/).waitFor();
  assert.equal(await wire.inputValue(), '115');
  await page.goto(base + '/workspace/');
  await page.getByText('Saved plans · 1').waitFor();
  await page.getByRole('link', { name: /Project report/ }).click();
  await page.getByText('All selected cases have headroom').waitFor();
  await page.getByRole('button', { name: /^Inspect Long cable/ }).click();
  await page.getByText('120 mΩ', { exact: true }).waitFor();
  await page.getByText('100 mΩ', { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  return 'Design lab passed sampling, reserves, range edits, nearest and widest fits, keyboard, accessibility, CSV, print, file replay, planner and project handoffs.';
}
