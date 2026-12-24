import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import axe from 'axe-core';

async function checkStudyLayout(page, selector) {
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      selector + ' overflow at ' + width,
    );
    if (width === 320 || width === 1440) {
      const findings = await page.evaluate(
        async ({ target, dark }) => {
          document.documentElement.classList.toggle('dark', dark);
          const report = await window.axe.run(target, {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          });
          return report.violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]);
        },
        { target: selector, dark: width === 320 },
      );
      assert.deepEqual(findings, []);
    }
  }
}

export default async function formulaStudiesFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const calculator = page.locator('#calculator');
  const study = calculator.getByRole('region', { name: 'Parameter study' });
  const button = (name) => calculator.getByRole('button', { name, exact: typeof name === 'string' });
  const slider = study.getByRole('slider', { name: 'Inspect sample' });
  const status = (text) => study.getByRole('status').filter({ hasText: text }).waitFor();
  const pick = (name, value) => study.getByRole('combobox', { name, exact: true }).selectOption(value);
  const range = (name, value) => study.getByRole('spinbutton', { name, exact: true }).fill(value);
  const download = async () => {
    const [file] = await Promise.all([page.waitForEvent('download'), button('Study CSV ↓').click()]);
    return readFileSync(await file.path(), 'utf8');
  };
  await page.goto(base + '/#calculators');
  const library = page.locator('#calculators');
  const total = (hasText) => library.getByRole('status').filter({ hasText }).waitFor();
  const libraryButton = (name) => library.getByRole('button', { name, exact: true });
  await libraryButton('Range studies').click();
  await total('36 studies');
  assert.equal(new URL(page.url()).searchParams.get('studies'), '1');
  await checkStudyLayout(page, '#calculators');
  for (let i = 0; i < 3; i++) await libraryButton('Show 9 more studies').click();
  const links = await library
    .locator('.library-study-link')
    .evaluateAll((nodes) => nodes.map((link) => link.href));
  assert.equal(new Set(links).size, 36);
  assert.ok(links.every((href) => new URL(href).searchParams.get('study') === '1'));
  await page.setViewportSize({ width: 320, height: 900 });
  await library.getByLabel('Filter by discipline').selectOption('electrical');
  await library.getByLabel('Search calculator library').fill('Battery runtime');
  await total(/^1 study$/);
  await libraryButton('Add Battery Runtime to favourites').click();
  await libraryButton('Favourites').click();
  await total(/^1 study$/);
  await libraryButton('Remove Battery Runtime from favourites').waitFor();
  await library.getByRole('link', { name: 'Study range for Battery Runtime' }).click();

  await status('21 of 21 calculated');
  await pick('Output goal', 'floor');
  await range('Goal value', '8');
  await status('14 of 21 meet your goal');
  await slider.press('End');
  assert.match(await slider.getAttribute('aria-valuetext'), /150 W.*6.144 h.*Outside goal/);
  await slider.press('Home');
  assert.match(await slider.getAttribute('aria-valuetext'), /50 W.*18.432 h.*Meets goal/);
  await slider.press('ArrowRight');
  assert.match(await slider.getAttribute('aria-valuetext'), /55 W/);
  await button(/^Closest within goal/).click();
  assert.match(await slider.getAttribute('aria-valuetext'), /115 W.*8.0139 h/);
  assert.equal(await calculator.getByRole('spinbutton', { name: 'Average load' }).inputValue(), '100');
  const csv = await download();
  assert.equal(csv.trim().split('\r\n').length, 22);
  assert.match(csv, /115,8\.0139/);
  assert.match(csv, /Fixed · Battery capacity/);
  await checkStudyLayout(page, '.formula-study');
  await page.emulateMedia({ media: 'print' });
  assert.equal(await slider.isVisible(), true);
  assert.equal(await button('Use sample').isVisible(), false);
  await page.emulateMedia({ media: 'screen' });
  await button('Compare with current').click();
  const row = calculator.getByRole('row').filter({ hasText: 'Estimated runtime' });
  await row.waitFor();
  assert.match(await row.innerText(), /9\.216.*8\.0139/);
  await button('Explore a range').click();
  await status('21 of 21 calculated');
  await pick('Vary input', 'capacityAh');
  await pick('Track output', 'usableEnergy');
  await pick('Samples', '41');
  await status('41 of 41 calculated');
  await slider.press('End');
  await button('Use sample').click();
  assert.equal(await calculator.getByRole('spinbutton', { name: 'Battery capacity' }).inputValue(), '150');
  assert.match(await row.innerText(), /9\.216/);
  await button('Save both runs').waitFor();

  await page.goto(base + '/power-calculator/?mode=2&voltage=12&resistance=2');
  await calculator.locator('form[aria-busy=false]').waitFor();
  await button('Explore a range').click();
  await pick('Vary input', 'resistance');
  await range('Range start', '-2');
  await range('Range end', '2');
  await status('20 of 21 calculated');
  await slider.press('Home');
  await slider.press('PageUp');
  await slider.press('PageUp');
  assert.match(await slider.getAttribute('aria-valuetext'), /nonzero/);
  assert.ok(await button('Use sample').isDisabled());
  assert.match(await download(), /invalid.*nonzero/);
  await range('Range start', '3');
  await study.getByRole('alert').waitFor();
  assert.ok(await button('Study CSV ↓').isDisabled());
  assert.equal(await slider.count(), 0);
  await button('Reset').click();
  assert.equal(await study.count(), 0);
  assert.deepEqual(errors, []);
  return 'Formula studies passed library filters, goal selection, keyboard navigation, CSV, invalid samples, comparison, print and accessible layouts.';
}
