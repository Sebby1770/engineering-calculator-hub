import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';

export default async function facilityCsvFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const dialog = page.getByRole('dialog');
  const file = page.getByLabel('Choose inventory file');
  const cells = page.getByLabel('Paste or edit cells');
  const verdict = (hasText) => page.locator('.facility-verdict').filter({ hasText }).waitFor();
  const upload = async (data) =>
    file.setInputFiles({ name: 'racks.csv', mimeType: 'text/csv', buffer: Buffer.from(data) });
  const download = async (name) => {
    const [item] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFileSync(await item.path(), 'utf8');
  };
  async function checkWidth(width) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      'Inventory overflow at ' + width,
    );
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'Page overflow at ' + width,
    );
  }
  async function accessibility() {
    const violations = await page.evaluate(async () =>
      (
        await window.axe.run('.inventory-dialog', {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
        })
      ).violations.map((item) => [item.id, item.nodes[0].target, item.nodes[0].failureSummary]),
    );
    assert.deepEqual(violations, []);
  }
  await page.goto(base + '/facility/');
  await verdict('Power feed short by 10 kW');
  await page.evaluate(axe.source);
  await button('Pin baseline').click();
  await button('Rack CSV').click();
  await dialog.getByRole('heading', { name: 'Rack inventory' }).waitFor();
  await dialog.getByText('Columns and units').click();
  await checkWidth(320);
  await accessibility();
  const csv = await download(/^Download template/);
  assert.equal(csv.trimEnd().split('\r\n').length, 25);
  await button('Use current racks').click();
  assert.equal(await cells.inputValue(), csv.replaceAll('\r\n', '\n'));
  await upload(Buffer.from([0xff, 0x80]));
  await dialog
    .getByRole('alert')
    .filter({ hasText: /UTF-8 CSV/ })
    .waitFor();
  await upload(Buffer.alloc(256_001));
  await dialog
    .getByRole('alert')
    .filter({ hasText: /256 KB/ })
    .waitFor();
  await upload(csv.replace('"W1"', '"W8"'));
  await dialog
    .getByRole('alert')
    .filter({ hasText: /Line 2.*water_branch/ })
    .waitFor();
  assert.equal(await button('Apply inventory').count(), 0);
  await cells.fill(csv.replace(/,1\r\n/, ',0\r\n').replaceAll(',', '\t'));
  await button('Preview inventory').click();
  await dialog.getByText(/Tab-separated/).waitFor();
  const power = dialog.getByRole('row', { name: /Power feed/ });
  await power.getByText('-10 kW', { exact: true }).waitFor();
  await power.getByText('+20 kW', { exact: true }).waitFor();
  await dialog.getByText(/Row A · 570 → 540 kW/).click();
  await dialog.getByText(/Edited · R01/).waitFor();
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  for (const w of [320, 390, 768, 1440]) await checkWidth(w);
  await accessibility();
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
  await button('Edit sheet').click();
  await button('Preview inventory').click();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await verdict('Power feed short by 10 kW');
  await button('Rack CSV').click();
  await upload(csv.replace(/,1\r\n/, ',0\r\n'));
  await button('Apply inventory').click();
  await verdict('Within limits');
  const after = JSON.parse(await download(/^Export plan/));
  assert.equal(after.comparisons[0].rows[0].plan.racks[0].upgraded, true);
  assert.equal(after.plan.rows[0].plan.racks[0].upgraded, false);
  await button('Undo').click();
  await verdict('Power feed short by 10 kW');
  await button('Rack CSV').click();
  const short = csv.split('\r\n').slice(0, 2).join('\n');
  await upload(short);
  const ack = dialog.getByRole('checkbox', { name: /23 existing racks/ });
  await ack.waitFor();
  assert.equal(await button('Apply inventory').isDisabled(), true);
  await ack.check();
  await button('Edit sheet').click();
  await button('Preview inventory').click();
  assert.equal(await button('Apply inventory').isDisabled(), true);
  await ack.check();
  await button('Apply inventory').click();
  await page.locator('.hall .cap-load').filter({ hasText: '90' }).waitFor();
  await button('Undo').click();
  await verdict('Power feed short by 10 kW');
  await button('Rack CSV').click();
  assert.equal(await download(/^Download template/), csv);
  await button('Cancel').click();
  assert.deepEqual(errors, []);
  return 'Rack inventory passed template export, file and clipboard import, line errors, mobile layouts, accessibility, comparison, removal confirmation, baseline preservation and undo.';
}
