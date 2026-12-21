import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export default async function batteryFlow(page, base) {
  const errors = [];
  const watch = (p) => p.on('pageerror', (error) => errors.push(error.message));
  watch(page);
  const button = (name, p = page) => p.getByRole('button', { name, exact: true });
  const status = (name, p = page) => p.locator('.bm-verdict').getByText(name, { exact: true }).waitFor();
  const widthOk = async (p, width) => {
    await p.setViewportSize({ width, height: 900 });
    assert.ok(
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Battery overflow at ' + width,
    );
  };
  await page.goto(base + '/battery/?cycles=5');
  await status('Over limit');
  assert.equal(await page.getByLabel('Repeat cycles').inputValue(), '5');
  await page.goto(base + '/battery/');
  await page.getByRole('heading', { name: 'Battery mission planner' }).waitFor();
  await status('Within limits');
  assert.match(await page.locator('.bm-decision').innerText(), /65.97 Wh left after 2 h/);
  const slider = page.getByRole('slider', { name: 'Inspect elapsed time' });
  await slider.focus();
  await page.keyboard.press('Home');
  assert.match(await slider.getAttribute('aria-valuetext'), /cycle 1, Transit, 408 Wh/);
  await page.keyboard.press('End');
  await button('Pin current mission').click();
  await button('Mobile studio').click();
  await status('Over limit');
  assert.match(await page.locator('.bm-decision').innerText(), /Render exceeds the current limit/);
  const current = page.getByLabel('Pack current limit in A');
  await current.fill('25');
  await status('Within limits');
  await button('Swap missions').click();
  const capacity = page.getByLabel('Rated capacity in Ah');
  assert.equal(await capacity.inputValue(), '20');
  await capacity.fill('');
  await page.getByText('Incomplete mission', { exact: true }).waitFor();
  assert.ok(await button('Export JSON ↓').isDisabled());
  assert.ok(await button('Save to project').isDisabled());
  await button('Undo').click();
  await status('Within limits');
  await button('Redo').click();
  await page.getByText('Incomplete mission', { exact: true }).waitFor();
  await capacity.fill('10');
  await status('Over limit');
  assert.match(await page.locator('.bm-decision').innerText(), /Energy runs out/);
  await button('Use maximum cycles').click();
  await status('Within limits');
  assert.equal(await page.getByLabel('Repeat cycles').inputValue(), '2');
  await button('Undo').click();
  await status('Over limit');
  await button('+ Add stage').click();
  await page.getByLabel('Stage 5 name').fill('Standby');
  await button('Move stage 5 up').click();
  assert.equal(await page.getByLabel('Stage 4 name').inputValue(), 'Standby');
  await page.getByLabel('Stage 4 load in W').fill('12.5');
  await button('Remove stage 5').click();
  await page.getByText('Trace the calculation', { exact: true }).click();
  for (const width of [320, 390, 768, 861, 1024, 1440]) await widthOk(page, width);

  const [file] = await Promise.all([page.waitForEvent('download'), button('Export JSON ↓').click()]);
  const json = {
    name: file.suggestedFilename(),
    mimeType: 'application/json',
    buffer: readFileSync(await file.path()),
  };
  const saved = JSON.parse(json.buffer);
  assert.equal(saved.plan.stages[3].loadW, 12.5);
  assert.equal(saved.comparison.currentLimitA, 25);
  const clean = await page
    .context()
    .browser()
    .newContext({ viewport: { width: 320, height: 850 }, reducedMotion: 'reduce' });
  try {
    const tab = await clean.newPage();
    watch(tab);
    tab.setDefaultTimeout(12000);
    await tab.goto(base + '/battery/');
    await status('Within limits', tab);
    const picker = tab.getByLabel('Select a battery mission file');
    await picker.setInputFiles({ ...json, buffer: Buffer.from('{"schema":1}') });
    await tab.getByText(/Unsupported battery mission/).waitFor();
    await status('Within limits', tab);
    await picker.setInputFiles(json);
    await tab.getByRole('dialog', { name: 'Import mission' }).waitFor();
    await widthOk(tab, 320);
    await button('Apply import', tab).click();
    await status('Over limit', tab);
    assert.equal(await tab.getByLabel('Stage 4 name').inputValue(), 'Standby');
    await button('Swap missions', tab).waitFor();
    await tab.emulateMedia({ media: 'print' });
    await tab.locator('.bm-print').waitFor();
    assert.match(await tab.locator('.bm-print').innerText(), /10 Ah/);
    assert.equal(await tab.locator('.bm-print tbody tr').count(), 4);
    await tab.emulateMedia({ media: 'screen' });
    await button('Save to project', tab).click();
    await tab.getByLabel('Snapshot name').fill('Rover field test');
    await button('Save snapshot', tab).click();
    await tab.getByRole('link', { name: 'Open Workspace', exact: true }).click();
    await tab.getByRole('link', { name: 'Open copy of Rover field test' }).click();
    await tab.getByText(/Opened a copy of/).waitFor();
    await status('Over limit', tab);
    assert.equal(await tab.getByLabel('Stage 4 name').inputValue(), 'Standby');
    await button('Swap missions', tab).click();
    assert.equal(await tab.getByLabel('Pack current limit in A').inputValue(), '25');
  } finally {
    await clean.close();
  }
  await page.goto(base + '/battery/');
  await status('Within limits');
  await button('Pin current mission').click();
  await button('Long cable').click();
  await status('Over limit');
  await page.locator('.bm-supply-verdict').filter({ hasText: '0.24 V below minimum' }).waitFor();
  assert.match(await page.locator('.bm-ledger').innerText(), /21.68 Wh/);
  assert.match(await page.locator('.bm-capacity').innerText(), /0 cycles/);
  await button('1 · Transit').click();
  assert.match(await page.locator('.bm-flow-caption').innerText(), /Transit · 22.8 V/);
  assert.match(await slider.getAttribute('aria-valuetext'), /at converter/);
  const wire = page.getByLabel('Wire loop in mΩ');
  const toggle = page.getByRole('checkbox', { name: 'Include path losses' });
  await toggle.uncheck();
  await status('Within limits');
  await toggle.check();
  await status('Over limit');
  assert.equal(await wire.inputValue(), '120');
  for (const width of [320, 390, 768, 861, 1024, 1440]) await widthOk(page, width);
  await wire.fill('1000');
  await page.getByRole('heading', { name: 'Load cannot be supplied' }).waitFor();
  assert.ok(await button('Print').isDisabled());
  assert.ok(await button('Save to project').isEnabled());
  await button('Test 106 mΩ wire').click();
  await status('Within limits');
  assert.equal(await wire.inputValue(), '106');
  await page.emulateMedia({ media: 'print' });
  assert.match(await page.locator('.bm-print').innerText(), /106 mΩ wire/);
  assert.equal(await page.locator('.bm-print tbody tr').first().locator('td').count(), 7);
  await page.emulateMedia({ media: 'screen' });
  await button('Save to project').click();
  await page.getByLabel('Snapshot name').fill('Wire budget check');
  await button('Save snapshot').click();
  await page.getByRole('link', { name: 'Open Workspace', exact: true }).click();
  const copy = page.getByRole('link', { name: 'Open copy of Wire budget check' });
  await copy.waitFor();
  const href = new URL(await copy.getAttribute('href'), page.url());
  href.searchParams.set('cycles', '6');
  await page.goto(href.toString());
  await page.getByText(/Opened a copy of/).waitFor();
  assert.equal(await wire.inputValue(), '106');
  assert.equal(await page.getByLabel('Repeat cycles').inputValue(), '4');
  await button('Swap missions').click();
  assert.ok(!(await toggle.isChecked()));
  assert.deepEqual(errors, []);
  return 'Battery mission passed transfer, voltage, energy and current checks, wire sizing, comparison, print, workspace reopen and clean JSON replay.';
}
