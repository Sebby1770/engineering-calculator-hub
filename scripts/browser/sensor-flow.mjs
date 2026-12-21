import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export default async function sensorFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const input = (name) => page.getByRole('spinbutton', { name, exact: true });
  const status = (text) => page.locator('.ss-scope [role=status]').filter({ hasText: text }).waitFor();
  const picker = page.getByLabel('Select sensor file');
  const sizing = async (width) => {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Sensor overflow ' + width,
    );
  };
  await page.goto(base + '/sensor/?maxV=6');
  await status('Over limit');
  assert.equal(await input('Maximum input').inputValue(), '6');
  await button('Pin baseline').click();
  await button('Apply suggested values').click();
  await status('Within limits');
  assert.equal(await input('Upper resistor').inputValue(), '18');
  assert.equal(await input('Shunt capacitor').inputValue(), '0.82');
  await button('Undo').click();
  await status('Over limit');
  await button('Redo').click();
  await status('Within limits');
  await button('Frequency').click();
  const cursor = page.getByRole('slider', { name: 'Filter response cursor' });
  await cursor.press('ArrowRight');
  assert.equal(await cursor.inputValue(), '51');
  assert.match(await cursor.getAttribute('aria-valuetext'), /dB/);
  await button('Step').click();
  await page.locator('.ss-trace summary').click();
  for (const width of [320, 390, 768, 1440]) await sizing(width);
  await input('Resolution').fill('3.5');
  await page.getByText(/whole number of bits/).waitFor();
  assert.equal(await button('Export JSON ↓').isDisabled(), true);
  await button('Undo last edit').click();
  await status('Within limits');
  const [file] = await Promise.all([page.waitForEvent('download'), button('Export JSON ↓').click()]);
  const upload = {
    name: file.suggestedFilename(),
    mimeType: 'application/json',
    buffer: readFileSync(await file.path()),
  };
  await button('Slow filter').click();
  await status('Over limit');
  await picker.setInputFiles({ ...upload, buffer: Buffer.from('{"schema":-1}') });
  await page.getByText(/Unsupported sensor file/).waitFor();
  assert.equal(await input('Shunt capacitor').inputValue(), '12');
  await picker.setInputFiles(upload);
  await page.getByRole('dialog', { name: 'Import sensor design' }).waitFor();
  await sizing(320);
  await button('Apply import').click();
  await status('Within limits');
  await page.emulateMedia({ media: 'print' });
  assert.equal(await page.locator('.ss-print tbody tr').count(), 13);
  assert.ok(await page.locator('.ss-print').isVisible());
  await page.emulateMedia({ media: 'screen' });
  await button('Save to project').click();
  await page.getByLabel('Snapshot name').fill('Signal path test');
  await button('Save snapshot').click();
  await page.getByRole('link', { name: 'Open Workspace', exact: true }).click();
  await page.getByRole('link', { name: 'Open copy of Signal path test' }).click();
  await page.getByText(/Opened a copy of/).waitFor();
  await status('Within limits');
  await button('Swap designs').click();
  await status('Over limit');
  assert.equal(await input('Maximum input').inputValue(), '6');
  assert.equal(await input('Upper resistor').inputValue(), '10');
  assert.deepEqual(errors, []);
  return 'Sensor chain passed clipping, component sizing, plot keyboard input, JSON, print and project replay.';
}
