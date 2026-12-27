import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export default async function beamFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: true });
  const field = (name) => page.getByRole('spinbutton', { name, exact: true });
  const point = page.getByRole('slider', { name: 'Move point load 1', exact: true });
  const cursor = page.getByRole('slider', { name: 'Station cursor' });
  const status = (text) => page.locator('.bm-response [role=status]').filter({ hasText: text }).waitFor();
  const checkWidth = async (width) => {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Beam overflow ' + width,
    );
  };
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFile(await file.path(), 'utf8');
  };

  await page.goto(base + '/beam/?at=1.5&depth=120');
  await status('Within limits');
  assert.equal(await field('Point 1 position').inputValue(), '1.5');
  assert.equal(await field('Depth').inputValue(), '120');
  await button('Centre load').click();
  await status('Over limit');
  assert.match(await cursor.getAttribute('aria-valuetext'), /5 → -5 kN/);
  await cursor.press('ArrowRight');
  assert.equal(await cursor.inputValue(), '501');
  await button('Peak 10 kN·m at 2 m').click();
  assert.equal(await cursor.inputValue(), '500');
  const rows = (await download('Station CSV ↓')).trim().split(/\r?\n/);
  assert.equal(rows[0], 'station_m,shear_kN,moment_kNm,deflection_mm,slope_rad');
  assert.deepEqual(
    rows.filter((row) => row.startsWith('2,')).map((row) => Number(row.split(',')[1])),
    [5, -5],
  );

  await point.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const { x, y, width, height } = await point.boundingBox();
  const span = (await page.locator('.bm-sketch').boundingBox()).width;
  const from = x + width / 2,
    handleY = y + height / 2;
  await page.mouse.move(from, handleY);
  await page.mouse.down();
  await page.mouse.move(from + span / 4, handleY, { steps: 6 });
  await page.mouse.up();
  assert.ok(Math.abs(Number(await field('Point 1 position').inputValue()) - 3) < 0.01);
  await button('Undo').click();
  assert.equal(await field('Point 1 position').inputValue(), '2', 'A drag is one edit');
  await point.press('ArrowLeft');
  assert.equal(await field('Point 1 position').inputValue(), '1.96');
  await button('Undo').click();

  // Chromium cancels an SVG drag on touch devices unless touch-action is
  // configured on the viewport. Mouse events alone cannot cover this.
  await checkWidth(390);
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await point.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const box = await point.boundingBox();
    const touchSpan = (await page.locator('.bm-sketch').boundingBox()).width;
    const touch = (type, fraction) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints:
          type === 'touchEnd'
            ? []
            : [{ x: box.x + box.width / 2 + fraction * touchSpan, y: box.y + box.height / 2, id: 1 }],
      });
    await touch('touchStart', 0);
    for (let i = 1; i <= 5; i++) await touch('touchMove', i / 20);
    await touch('touchEnd');
    assert.ok(Math.abs(Number(await field('Point 1 position').inputValue()) - 3) < 0.01);
  } finally {
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.detach();
  }
  await checkWidth(1280);
  await button('Undo').click();
  await status('Over limit');
  await button('Pin baseline').click();
  await button('Apply 107 mm').click();
  await status('Within limits');
  assert.equal(await field('Depth').inputValue(), '107');
  assert.equal(await page.locator('.bm-graph [stroke-dasharray="5 4"]').count(), 3);
  await button('Undo').click();
  await status('Over limit');
  await button('Redo').click();
  await status('Within limits');
  const encoded = await download('Export JSON ↓');
  const doc = JSON.parse(encoded);
  assert.deepEqual(Object.keys(doc).sort(), ['comparison', 'plan', 'schema', 'version']);
  assert.equal(doc.comparison.depthMm, 100);
  assert.equal(doc.plan.depthMm, 107);

  await button('Partial load').click();
  await button('Peak 10.75 kN·m at 2.46 m').click();
  assert.match(await cursor.getAttribute('aria-valuetext'), /2.46 m/);
  await field('Span').fill('');
  await field('Span').fill('10');
  assert.equal(await field('Load 1 end').inputValue(), '9');
  assert.equal(await field('Point 1 position').inputValue(), '2');
  await field('Load 1 start').fill('9');
  await page
    .getByRole('alert')
    .filter({ hasText: /start before end/ })
    .waitFor();
  for (const name of ['Export JSON ↓', 'Test ranges', 'Save to project', 'Print'])
    assert.equal(await button(name).isDisabled(), true);
  await button('Undo last edit').click();
  await button('+ Point load').click();
  await button('Remove point 3').click();
  await button('+ Distributed load').click();
  await button('Remove distributed load 2').click();
  for (const width of [320, 390, 768, 1440]) await checkWidth(width);

  await button('Cantilever').click();
  await button('Peak -8 kN·m at 0 m').click();
  assert.equal(await cursor.inputValue(), '0');
  await button('Simply supported').click();
  await button('Cantilever support').click();
  assert.match(await page.locator('.bm-reactions').innerText(), /8 kN·m/);
  const picker = page.getByLabel('Select beam file');
  const upload = (text) =>
    picker.setInputFiles({ name: 'beam-plan.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await upload(JSON.stringify({ ...doc, result: 'pass' }));
  await page
    .getByRole('alert')
    .filter({ hasText: /Unsupported beam/ })
    .waitFor();
  assert.equal(await field('Depth').inputValue(), '110');
  await upload(encoded);
  await page.getByRole('dialog', { name: 'Import beam design' }).waitFor();
  await checkWidth(320);
  await button('Apply import').click();
  await status('Within limits');
  assert.equal(await field('Depth').inputValue(), '107');
  await checkWidth(1280);
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('.bm-print').isVisible());
  assert.match(await page.locator('.bm-print').innerText(), /10 kN at 2 m/);
  assert.ok(await page.locator('.bm-controls').isHidden());
  await page.emulateMedia({ media: 'screen' });
  await button('Save to project').click();
  await page.getByLabel('Snapshot name').fill('Beam depth study');
  await button('Save snapshot').click();
  await page.getByRole('link', { name: 'Open Workspace', exact: true }).click();
  await page.getByRole('link', { name: 'Open copy of Beam depth study' }).click();
  await page.getByText(/Opened a copy of/).waitFor();
  await status('Within limits');
  await button('Swap designs').click();
  await status('Over limit');
  assert.equal(await field('Depth').inputValue(), '100');
  assert.deepEqual(errors, []);
  return 'Beam planner passed drag, section sizing, reactions, partial loads, pinning, charts, CSV, JSON, print and project replay.';
}
