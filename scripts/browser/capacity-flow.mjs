import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Exercise the actual file boundary, including a fresh browser with no saved state.
export default async function capacityFlow(page, base) {
  const errors = [];
  const watch = (p) => p.on('pageerror', (e) => errors.push(e.message));
  watch(page);
  const button = (name, p = page) => p.getByRole('button', { name, exact: typeof name === 'string' });
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return {
      name: file.suggestedFilename(),
      buffer: readFileSync(await file.path()),
      mimeType: file.suggestedFilename().endsWith('.csv') ? 'text/csv' : 'application/json',
    };
  };
  const status = async (p, text) => {
    await p.locator('.cap-budgets .cap-badge').filter({ hasText: text }).waitFor();
    assert.equal(await p.locator('.cap-budgets .cap-badge').innerText(), text);
  };
  const widthOk = async (p, width) => {
    await p.setViewportSize({ width, height: 880 });
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Capacity overflow at ' + width,
    );
  };
  await page.goto(base + '/');
  await page.locator('.capacity-preview').waitFor();
  await page.getByRole('group', { name: 'Choose a live example' }).getByRole('button', { name: 'Racks' }).click();
  await button(/^Upgrade R06,/).click();
  await page.getByText('At air limit', { exact: true }).waitFor();
  await page.getByRole('link', { name: 'Open planner' }).click();
  await status(page, 'At limit');
  assert.equal(await button(/^Upgrade R06,/).getAttribute('aria-pressed'), 'true');
  await page.getByRole('spinbutton', { name: 'Air cooling capacity in kW' }).fill('155');
  await status(page, 'Within limits');
  await page.getByText('5 kW left', { exact: true }).waitFor();
  await button('+ Pin current layout').click();
  await button('Add one upgrade').focus();
  await page.keyboard.press('Enter');
  await status(page, 'Over limit');
  await page.getByText('0.311 kg/s short', { exact: true }).waitFor();
  await page.locator('.row-sizing summary').click();
  const target = page.getByRole('spinbutton', { name: 'Target headroom' });
  const water = page.getByRole('spinbutton', { name: 'Water flow capacity in kg/s' });
  const budget = button('Apply cooling budgets');
  await page
    .locator('.row-sizing')
    .getByText(/14.235 kg/)
    .first()
    .waitFor();
  assert.equal(await water.inputValue(), '12.5');
  await target.fill('100');
  assert.ok(await budget.isDisabled());
  await target.fill('10');
  await widthOk(page, 320);
  await budget.click();
  await status(page, 'Within limits');
  assert.equal(await water.inputValue(), '14.235');
  assert.equal(
    await page.getByRole('spinbutton', { name: 'Air cooling capacity in kW' }).inputValue(),
    '175',
  );
  await button('Undo sizing').click();
  await status(page, 'Over limit');
  assert.equal(await water.inputValue(), '12.5');
  await widthOk(page, 1440);
  await button('Apply best fit').click();
  await status(page, 'Within limits');
  await button('Undo').click();
  await status(page, 'Over limit');
  await button('Redo').click();
  await status(page, 'Within limits');
  const air = page.getByRole('spinbutton', { name: 'Air cooling capacity in kW' });
  await air.fill('');
  await status(page, 'Incomplete');
  assert.ok(await button('Export plan ↓').isDisabled());
  await button('Undo').click();
  await page.getByLabel('R01 Air limit in kW').fill('21');
  await status(page, 'Over limit');
  assert.match(await page.locator('.cap-decision').innerText(), /R01/);
  await page.locator('.size-local').filter({ hasText: 'R01' }).waitFor();
  await budget.click();
  await status(page, 'Over limit');
  await page.locator('.size-local').filter({ hasText: 'R01' }).waitFor();
  await button('Load layout 1').click();
  await status(page, 'Within limits');
  await page.getByText('Trace the calculation', { exact: true }).click();
  await page.getByText('View all 9 cases', { exact: true }).click();
  for (const width of [320, 390, 768, 860, 1024, 1180, 1440]) await widthOk(page, width);
  const json = await download('Export plan ↓');
  const file = JSON.parse(json.buffer);
  assert.equal(file.comparisons.length, 1);
  assert.equal(file.plan.airKw, 155);
  const csv = await download('Download CSV');
  await button('+ Add rack').click();
  await status(page, 'Over limit');
  await page.getByLabel('Select row plan or rack CSV').setInputFiles(csv);
  await page.getByRole('dialog').waitFor();
  await button('Apply import').click();
  await status(page, 'Within limits');
  assert.equal(await page.locator('.rack-bay').count(), 8);
  const clean = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 390, height: 840 }, reducedMotion: 'reduce' });
  try {
    const tab = await clean.newPage();
    watch(tab);
    await tab.goto(base + '/capacity/');
    await tab.getByText('7.5 kW left', { exact: true }).waitFor();
    const picker = tab.getByLabel('Select row plan or rack CSV');
    await picker.setInputFiles({ ...json, buffer: Buffer.from('{"schema":1}') });
    await tab.getByText(/Unsupported row plan/).waitFor();
    await tab.getByText('7.5 kW left', { exact: true }).waitFor();
    await picker.setInputFiles(json);
    await tab.getByRole('dialog').waitFor();
    await widthOk(tab, 320);
    await button('Apply import', tab).click();
    await tab.getByText('5 kW left', { exact: true }).waitFor();
    await button('Load layout 1', tab).waitFor();
    await tab.emulateMedia({ media: 'print' });
    assert.match(await tab.locator('.print-row').first().innerText(), /600 kW/);
    assert.equal(await tab.locator('.cap-schedule tbody tr').count(), 8);
  } finally {
    await clean.close();
  }
  assert.deepEqual(errors, []);
  return 'Capacity planner passed shared and local limits, best fit, cooling sizing, layout transfer, keyboard edits, print and clean JSON/CSV replay.';
}
