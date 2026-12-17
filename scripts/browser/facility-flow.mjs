import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export default async function facilityFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const field = (name) => page.getByRole('spinbutton', { name, exact: true });
  const verdict = (text) => page.locator('.facility-verdict').filter({ hasText: text }).waitFor();
  async function download(name) {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return {
      name: file.suggestedFilename(),
      mimeType: 'application/json',
      buffer: readFileSync(await file.path()),
    };
  }
  const picker = page.locator('input[type=file]');
  await page.goto(base + '/');
  await button('Planners').click();
  await page.keyboard.press('Escape');
  assert.equal(await button('Planners').getAttribute('aria-expanded'), 'false');
  await page
    .getByRole('navigation', { name: 'Design planners' })
    .getByRole('link', { name: /Facility capacity/ })
    .click();
  await verdict('Power feed short by 10 kW');
  await button('Normal').click();
  await verdict('Within limits');
  await button('N−1').focus();
  await page.keyboard.press('Enter');
  await verdict('Over limit');
  await button('Pin baseline').click();
  await button('Apply module changes').click();
  await verdict('Within limits');
  assert.equal(await field('Power modules').inputValue(), '4');
  await page.getByText(/\+850 kW power headroom/).waitFor();
  await button('Undo').click();
  await verdict('Over limit');
  await button(/Defer one upgrade/).click();
  await verdict('Within limits');
  assert.equal(await button(/^Upgrade R01,/).getAttribute('aria-pressed'), 'false');
  const saved = await download(/Export plan/);
  assert.equal(JSON.parse(saved.buffer).comparisons.length, 1);
  const row = await download(/Export selected row/);
  await button('Swap designs').click();
  await verdict('Over limit');
  await field('Reserve percentage').fill('100');
  await verdict('less than 100%');
  assert.ok(await button(/Export plan/).isDisabled());
  await field('Reserve percentage').fill('0');
  await button('Normal').click();
  await button('+ Add water branch').click();
  await page.getByRole('combobox', { name: 'Water branch' }).selectOption('W3');
  await page.locator('.facility-meter').getByText('Water W3', { exact: true }).waitFor();
  await button('Duplicate row').click();
  await page.locator('.hall-stats').filter({ hasText: '32 racks' }).waitFor();
  await field('Row air limit').fill('1');
  await verdict('Check local limits in Row D');
  await button('Remove row').click();
  await verdict('Within limits');
  await page.locator('#row-editor summary').click();
  await page.getByLabel('Rack 1 ID').fill('Rack 1');
  await button('Download CSV').click();
  await page.getByText(/CSV requires simple rack IDs/).waitFor();
  await page.getByLabel('Rack 1 ID').fill('R01');
  await field('R01 Air limit in kW').fill('0');
  await verdict('Over limit');
  for (const width of [320, 390, 768, 821, 1024, 1440]) {
    await page.setViewportSize({ width, height: 920 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Expanded facility overflow at ' + width,
    );
  }
  await picker.setInputFiles({ ...row, buffer: Buffer.from('{"schema":-1}') });
  await page.getByText(/Unsupported facility file/).waitFor();
  await verdict('Over limit');
  await picker.setInputFiles(saved);
  await page.getByRole('heading', { name: 'Replace facility' }).waitFor();
  await button('Apply import').click();
  await verdict('Within limits');
  await page.emulateMedia({ media: 'print' });
  await page.locator('.print-row').filter({ hasText: '1680 kW' }).first().waitFor();
  await page.emulateMedia({ media: 'screen' });
  await picker.setInputFiles(row);
  await page.getByRole('heading', { name: 'Add a row' }).waitFor();
  await button('Apply import').click();
  await page.locator('.hall-stats').filter({ hasText: '32 racks' }).waitFor();
  await page.goto(base + '/capacity/');
  await button(/^Upgrade R02,/).click();
  await button(/Start facility with this row/).click();
  await page
    .locator('.hall-stats')
    .filter({ hasText: /1 row · 8 racks/ })
    .waitFor();
  await page.locator('.hall .cap-load').filter({ hasText: '540' }).waitFor();
  assert.equal(await button(/^Upgrade R02,/).getAttribute('aria-pressed'), 'false');
  assert.deepEqual(errors, []);
  return 'Facility planner passed outage, both remedies, row and branch edits, local faults, print, JSON and rack transfer.';
}
