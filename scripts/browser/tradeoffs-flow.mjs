import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';

export default async function tradeoffsFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFileSync(await file.path());
  };
  const summary = (text) => page.locator('.lab-map h2').filter({ hasText: text }).waitFor();
  await page.goto(base + '/lab/?example=beam');
  await summary('49 of 99');
  await button('Trade-offs').click();
  await summary('7 on frontier');
  await button('+ Add to shortlist').click();
  const hold = page.getByRole('combobox', { name: 'Point load 1 goal' });
  await hold.selectOption('hold');
  await summary('1 on frontier');
  await button('Nearest frontier point').click();
  const chosen = page.locator('.lab-tiles button[aria-pressed="true"]');
  assert.match(await chosen.getAttribute('aria-label'), /110 mm.*10 kN.*on frontier/);
  await button('+ Add to shortlist').click();
  await chosen.press('ArrowRight');
  await button('Show a better fit').click();
  assert.match(await chosen.getAttribute('aria-label'), /110 mm/);
  await page.getByLabel('Extra reserve').fill('2');
  await button('Apply').click();
  await button('Nearest frontier point').click();
  assert.match(await chosen.getAttribute('aria-label'), /120 mm.*10 kN.*on frontier/);
  await button('+ Add to shortlist').click();
  await hold.selectOption('max');
  await button('Next →').click();
  await button('+ Add to shortlist').click();
  await button('Next →').click();
  assert.ok(await button('Shortlist full').isDisabled());
  const csv = (await download(/Comparison CSV/)).toString();
  assert.equal(csv.trim().split('\r\n').length, 9);
  const saved = await download(/^Study JSON/);
  assert.equal(JSON.parse(saved).preferences.pins.length, 4);
  await button('Rover cable').click();
  await summary('41 of 99');
  await page
    .getByLabel('Choose a planner or study file')
    .setInputFiles({ name: 'beam.json', mimeType: 'application/json', buffer: saved });
  await summary('7 on frontier');
  const table = page.getByRole('region', { name: 'Shortlist', exact: true }).getByRole('table');
  await table.waitFor();
  assert.match(await table.innerText(), /120/);
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Trade-offs overflow ' + width,
    );
    if (width === 1440 || width === 320) {
      const failures = await page.evaluate(async (dark) => {
        document.documentElement.classList.toggle('dark', dark);
        return (
          await window.axe.run('.lab', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
      }, width === 320);
      assert.deepEqual(failures, []);
    }
  }
  await page.emulateMedia({ media: 'print' });
  assert.ok(await table.isVisible());
  await page.emulateMedia({ media: 'screen' });
  await button('Remove option D').click();
  await button(/^Option C/).click();
  await button('Open in planner').click();
  await page.getByText(/Opened a copy from Design Lab/).waitFor();
  assert.equal(await page.getByRole('spinbutton', { name: 'Depth', exact: true }).inputValue(), '120');
  assert.equal(await page.getByRole('spinbutton', { name: 'Point 1 force' }).inputValue(), '10');
  assert.deepEqual(errors, []);
  return 'Design Lab passed frontier navigation, fixed inputs, reserves, four-way comparison, print, CSV, replay, accessibility and beam handoff.';
}
