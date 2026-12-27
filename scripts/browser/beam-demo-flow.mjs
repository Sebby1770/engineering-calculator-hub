import assert from 'node:assert/strict';

export default async function demoFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + '/');
  const preview = page.getByRole('region', { name: 'Interactive engineering examples' });
  const slider = preview.getByRole('slider', { name: 'Load position in metres' });
  await slider.waitFor();
  assert.match(await preview.getByRole('status').innerText(), /13.33 mm.*100.0 MPa/s);
  await slider.press('ArrowLeft');
  await preview.getByRole('button', { name: '120', exact: true }).click();
  const open = preview.getByRole('link', { name: 'Open planner' });
  assert.match(await open.getAttribute('href'), /beam\/?\?at=1.5&depth=120/);
  assert.match(await preview.getByRole('status').innerText(), /mm to spare/);
  await open.click();
  await page.waitForFunction(
    () => document.querySelector('input[aria-label="Point 1 position"]')?.value === '1.5',
  );
  assert.equal(await page.getByRole('spinbutton', { name: 'Depth', exact: true }).inputValue(), '120');
  await page.goto(base + '/battery-runtime-calculator/');
  const calculator = page.locator('#calculator');
  await calculator.getByRole('spinbutton', { name: 'Average load' }).fill('143.75');
  await calculator.getByRole('button', { name: 'Start a chain' }).click();
  await page.getByText(/Started a new chain from your calculator inputs/).waitFor();
  assert.equal(new URL(page.url()).searchParams.size, 1);
  assert.ok(!page.url().includes('143.75'));
  assert.equal(await page.getByRole('textbox', { name: 'Average load', exact: true }).inputValue(), '143.75');
  await page.reload();
  await page.getByText(/Started a new chain from your calculator inputs/).waitFor();
  assert.equal(await page.getByRole('textbox', { name: 'Average load', exact: true }).inputValue(), '143.75');
  assert.deepEqual(errors, []);
  return 'Live beam copy and private calculator-to-chain transfer passed, including reload.';
}
