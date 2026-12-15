import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Continue from reviewFlow's saved rack case. The receiver has no local data.
export default async function bundleFlow(page, base) {
  const workspace = base + '/workspace/';
  const button = (tab, name) => tab.getByRole('button', { name, exact: true });
  const review = (tab) => tab.getByRole('link', { name: /Rack cooling review · request changes/ });
  await page.goto(workspace);
  await review(page).click();
  await page.getByText(/Replayed both cases/).waitFor();
  await button(page, 'Fork as new draft').click();
  await page.getByText(/Saved locally/).waitFor();

  await page.goto(workspace);
  await page.getByText('Design reviews · 2').waitFor();
  await button(page, 'Export bundle').click();
  const parent = page.getByRole('checkbox', { name: /Rack cooling review · request changes/ });
  await parent.uncheck();
  await page.getByText(/Parent revisions outside this file/).waitFor();
  await parent.check();
  await page.getByText('2 reviews included · 0 omitted').waitFor();
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Download bundle').click()]);
  const bytes = await readFile(await download.path());
  const bundle = JSON.parse(bytes.toString('utf8'));
  assert.equal(bundle.reviews.length, 2);
  const child = bundle.reviews.find(({ revision }) => revision.parentId);
  assert.ok(bundle.reviews.some(({ revision }) => revision.id === child.revision.parentId));

  const context = await page.context().browser().newContext({ viewport: { width: 320, height: 800 } });
  try {
    const clean = await context.newPage();
    clean.setDefaultTimeout(12000);
    await clean.goto(workspace);
    const upload = (buffer) => clean.getByLabel('Choose project bundle').setInputFiles({
      name: 'design-bundle.json', mimeType: 'application/json', buffer,
    });
    await clean.getByText('Design reviews · 0').waitFor();
    const changed = { ...bundle, project: { ...bundle.project, name: 'Unexpected change' } };
    await upload(Buffer.from(JSON.stringify(changed)));
    await clean.getByText(/Bundle checksum mismatch/).waitFor();
    assert.equal(await button(clean, 'Import as copy').count(), 0);

    await upload(bytes);
    await clean.getByText('Import bundle preview').waitFor();
    assert.ok(await clean.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'bundle preview width');
    await button(clean, 'Import as copy').click();
    await clean.getByText(/Bundle imported as a new project/).waitFor();
    await clean.getByText('Design reviews · 2').waitFor();
    assert.match(await clean.getByLabel('Project name').inputValue(), /\(imported\)$/);
    await clean.reload();
    await review(clean).click();
    await clean.getByText(/Replayed both cases/).waitFor();
    assert.match(await clean.locator('.wb-summary').innerText(), /2\.5 kW/);
    assert.equal(await clean.getByLabel('Reviewer name').inputValue(), 'Test reviewer');
  } finally {
    await context.close();
  }
  return 'Project bundle checked across two browser contexts, including an omitted parent and a changed file.';
}
