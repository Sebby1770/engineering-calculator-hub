import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import axe from 'axe-core';

export default async function chainsFlow(page, base) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const upload = (buffer) =>
    page
      .getByLabel('Choose chain JSON')
      .setInputFiles({ name: 'chain.json', mimeType: 'application/json', buffer });
  await page.goto(base + '/chains/');
  await button(/^Step 3, Battery Runtime, 5.6386 h/).waitFor();
  await page.getByRole('slider', { name: 'Inspect sample' }).press('End');
  await button('Apply sample').click();
  assert.equal(await page.getByLabel('Rainfall intensity i', { exact: true }).inputValue(), '60');
  await button(/Undo/).click();
  await button(/^Step 1, Rational Runoff/).click();
  const rain = page.getByLabel('Rainfall intensity i', { exact: true });
  await rain.fill('');
  await button(/^Step 3, Battery Runtime, blocked/).waitFor();
  assert.ok(await button('Export JSON').isDisabled());
  await rain.fill('100');
  await button(/^Step 3, Battery Runtime, 2.8193 h/).click();
  const load = page.getByLabel('Average load', { exact: true });
  const source = page.getByLabel('Source for Average load');
  assert.equal(await load.inputValue(), '245.16625');
  await source.selectOption('manual');
  assert.ok(await load.isEditable());
  await source.selectOption('1');
  assert.ok(!(await load.isEditable()));
  const href = await page.getByRole('link', { name: 'Open calculator' }).getAttribute('href');
  assert.match(href, /battery-runtime-calculator/);
  assert.ok(Math.abs(Number(new URL(href, page.url()).searchParams.get('loadWatts')) - 245.16625) < 1e-10);
  await button('Save locally').click();
  await page.getByText('Saved one copy in this browser.').waitFor();
  const [file] = await Promise.all([page.waitForEvent('download'), button('Export JSON').click()]);
  const json = readFileSync(await file.path());
  await button('Two-stage drive').click();
  await button(/^Step 3, Shaft Torsion/).waitFor();
  await button('Restore').click();
  await button('Load chain').click();
  await button(/^Step 3, Battery Runtime, 2.8193 h/).waitFor();
  await button('+ New chain').click();
  await page.getByLabel('Search calculators').fill('gear');
  await button('Gear Train').click();
  await button('+ Add step').click();
  await button(/^Shaft Torsion/).click();
  await page.getByLabel('Source for Torque T').selectOption('0');
  assert.equal(await page.getByLabel('Torque T', { exact: true }).inputValue(), '100');
  await button('Remove step').click();
  assert.equal(await page.locator('.ch-flow li').count(), 1);
  await upload(Buffer.from('{}'));
  await page.getByText(/Choose a supported calculator chain JSON file/).waitFor();
  assert.equal(await page.locator('.ch-flow li').count(), 1);
  await upload(json);
  await button('Load chain').click();
  await button(/^Step 3, Battery Runtime, 2.8193 h/).waitFor();
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.ch-print section:visible').count(), 3);
  await page.emulateMedia({ media: 'screen' });
  await page.goto(base + '/chains/?example=signal');
  await button(/^Step 3, ADC Resolution/).waitFor();
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await button('Stormwater pump').click();
    const study = button('Run 21 samples');
    if (await study.isVisible()) await study.click();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'overflow at ' + width,
    );
    if (width === 320 || width === 1440) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 320);
      const violations = await page.evaluate(async () =>
        (
          await window.axe.run('.ch-page', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      );
      assert.deepEqual(violations, []);
    }
  }
  assert.deepEqual(errors, []);
  return 'Calculator chains passed linked updates, sensitivity, error propagation, undo, step editing, local and file replay, print, responsive layout and accessibility.';
}
