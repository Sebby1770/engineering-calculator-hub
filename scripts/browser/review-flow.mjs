export default async function reviewFlow(page) {
  // Run in an isolated Playwright session on the target's workbench URL.
  const url = page.url().split('?')[0].split('#')[0];
  const root = url.replace(/\/workbench\/?$/, '');
  const check = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name, tab = page) => tab.getByRole('button', { name, exact: true });
  const result = () => page.locator('.wb-summary').innerText();
  const goto = async (tab, target) => {
    await tab.goto(target);
    await tab.locator('.wb-save select option').first().waitFor({ state: 'attached' });
    await tab.waitForFunction(() => !!document.querySelector('.wb-save select:nth-child(1) option:nth-child(2)'));
  };
  await goto(page, url);
  await page.locator('summary').filter({ hasText: 'Optional pilot counts' }).click();
  await button('Start local counts').click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const verifyWidth = async (label) =>
      check(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        label + ' overflow at ' + width,
      );
    await verifyWidth('workbench');
    await button('90 kW').click();
    check((await result()).includes('0.12249'), 'nominal flow deficit');
    await button('More flow').focus();
    await page.keyboard.press('Enter');
    check((await result()).includes('2.5 kW'), 'flow-only shortfall');
    const spoken = await page.locator('.wb-summary').ariaSnapshot();
    check(spoken.includes('2.5 kW') && spoken.includes('Over limit'), 'accessible failure summary');
    await button('Both upgrades').click();
    check((await result()).includes('Within the modelled limits'), 'dual upgrade');
    await button('80 kW').click();
    check((await result()).includes('Nominal passes'), 'interval constraint');
    await button('78 kW').click();
    check((await result()).includes('Within the modelled limits'), 'lower power');
    await button('Nominal').click();
    await page.locator('.wb-check summary').first().click();
    check((await page.locator('.wb-check .wb-trace').first().innerText()).includes('Raw result'), 'trace');
    await verifyWidth('expanded trace');
    await button('Worst case').click();
    await button('Present').click();
    await verifyWidth('present');
    await button('Return to editing').click();
  }
  await page.getByLabel('Rack power unit').selectOption('W');
  const watts = page.getByRole('spinbutton', { name: 'Rack power' });
  check((await watts.inputValue()) === '78000', 'unit switch');
  await watts.fill('');
  check(await button('Save revision').isDisabled(), 'invalid save');
  await button('↶ Undo').click();
  await button('More flow').click();
  await page.getByLabel('Decision rationale').fill('Air path is short at 75% capture.');
  await page.getByLabel('Reviewer name').fill('Test reviewer');
  await page.getByLabel('Review decision').selectOption('request changes');
  await button('Save revision').click();
  await page.getByText(/Saved locally/).waitFor({ timeout: 5000 });
  await button('Export review ↗').click();
  await page.getByLabel(/Remove names/).check();
  await page.getByText('Redacted copy.').waitFor();
  check(!(await page.locator('.wb-report').innerText()).includes('Test reviewer'), 'redaction');
  await page.getByLabel(/Remove names/).uncheck();
  await page.getByText(/Reviewer · Test reviewer/).waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), button('Download JSON').click()]);
  const chunks = [];
  for await (const chunk of await download.createReadStream()) chunks.push(chunk);
  const json = Buffer.concat(chunks).toString('utf8');
  check(json === (await page.locator('pre').textContent()), 'download matches preview');
  const file = JSON.parse(json);
  await page.emulateMedia({ media: 'print' });
  check((await page.locator('.wb-report').innerText()).includes(file.revision.id + '/candidate'), 'printed ID');
  await page.emulateMedia({ media: 'screen' });
  await button('Back to design').click();
  await page.locator('summary').filter({ hasText: 'Optional pilot counts' }).click();
  await page.getByText(/Saved comparisons 1 .*File downloads 1/).waitFor();
  await button('Turn off and delete counts').click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await button('78 kW').click();
  check((await page.getByLabel('Review decision').inputValue()) === 'draft', 'dirty review');
  const context = await page.context().browser().newContext();
  try {
    const clean = await context.newPage();
    await goto(clean, url);
    const importText = async (text) =>
      clean.locator('input[type=file]').setInputFiles({
        name: 'review.json',
        mimeType: 'application/json',
        buffer: Buffer.from(text),
      });
    await importText(json);
    await button('Import as local copy', clean).click({ timeout: 5000 });
    await clean.getByText(/Saved locally/).waitFor();
    check((await clean.locator('.wb-summary').innerText()).includes('2.5 kW'), 'clean replay');
    await importText(json.replace('Test reviewer', 'Other reviewer'));
    await clean.getByText(/Checksum mismatch/).waitFor({ timeout: 5000 });
    await clean.goto(root + '/workspace/');
    await clean
      .getByRole('link', { name: /Rack cooling review/ })
      .first()
      .click({ timeout: 12000 });
    await clean.getByText(/Replayed both cases/).waitFor();
    await goto(clean, url + '?template=drive');
    await clean.getByRole('heading', { name: 'Gear and shaft review' }).waitFor();
    check((await clean.locator('.wb-summary').innerText()).includes('Shaft limits exceeded'), 'shaft');
    await button('Larger shaft', clean).click();
    check((await clean.locator('.wb-summary').innerText()).includes('Within the modelled limits'), 'shaft resize');
    await clean.goto(root + '/verification/');
    await clean.getByRole('heading', { level: 1 }).waitFor();
    check((await clean.locator('main').innerText()).includes('36 of 68 calculators passed 122'), 'verification');
  } finally {
    await context.close();
  }
  check(errors.length === 0, JSON.stringify(errors));
  return { target: url, viewports: [320, 390, 768, 1440], revision: file.revision.id, errors };
}
