import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export default async function savedPlans(page, base) {
  const browser = page.context().browser();
  const source = await browser.newContext();
  const receiver = await browser.newContext({ viewport: { width: 320, height: 820 } });
  const errors = [];
  async function open(context) {
    const tab = await context.newPage();
    tab.setDefaultTimeout(12000);
    tab.on('pageerror', (error) => errors.push(error.message));
    await tab.goto(base + '/workspace/');
    await tab.getByText('Saved plans · 0').waitFor();
    return tab;
  }
  const button = (tab, name) => tab.getByRole('button', { name, exact: true });
  const link = (tab, name) => tab.getByRole('link', { name, exact: true });
  const air = (tab) => tab.getByRole('spinbutton', { name: 'Air cooling capacity in kW' });
  const fits = async (tab) => assert.ok(
    await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Snapshot UI overflows on mobile',
  );
  async function save(tab, name, project) {
    await button(tab, 'Save to project').click();
    const dialog = tab.getByRole('dialog', { name: 'Save to project' });
    if (project) await dialog.getByLabel('Workspace project').selectOption({ label: project });
    await dialog.getByLabel('Snapshot name').fill(name);
    await fits(tab);
    await button(dialog, 'Save snapshot').click();
    await tab.getByText(/Saved a snapshot to/).waitFor();
    await link(tab, 'Open Workspace').click();
    await link(tab, 'Open copy of ' + name).waitFor();
  }
  async function download(tab, name) {
    const [file] = await Promise.all([tab.waitForEvent('download'), button(tab, name).click()]);
    return readFile(await file.path());
  }

  try {
    const tab = await open(source);
    await tab.getByLabel('Project name').fill('Lab project');
    await button(tab, 'Create blank project').click();
    await tab.goto(base + '/capacity/');
    await air(tab).fill('157');
    await button(tab, '+ Pin current layout').click();
    await air(tab).fill('158');
    await save(tab, 'Cooling reserve', 'Lab project');
    assert.equal(await tab.getByLabel('Project name').inputValue(), 'Lab project');
    assert.doesNotMatch((await download(tab, 'Backup all')).toString(), /Cooling reserve/);
    await button(tab, 'Export bundle').click();
    const include = tab.getByRole('checkbox', { name: /Cooling reserve/ });
    await include.uncheck();
    await tab.getByText('0 plans included · 1 omitted').waitFor();
    await include.check();
    await tab.getByText('1 plan included · 0 omitted').waitFor();
    const buffer = await download(tab, 'Download bundle');
    const bundle = JSON.parse(buffer);
    assert.equal(bundle.plans.length, 1);
    const doc = JSON.parse(bundle.plans[0].text);
    assert.equal(doc.plan.airKw, 158);
    assert.equal(doc.comparisons[0].airKw, 157);

    const clean = await open(receiver);
    const upload = (bytes) => clean.getByLabel('Choose project bundle').setInputFiles({
      name: 'lab-bundle.json', mimeType: 'application/json', buffer: bytes,
    });
    bundle.plans[0].title = 'Unexpected edit';
    await upload(Buffer.from(JSON.stringify(bundle)));
    await clean.getByText(/Plan checksum mismatch/).waitFor();
    assert.equal(await button(clean, 'Import as copy').count(), 0);
    await upload(buffer);
    await clean.getByRole('list', { name: 'Verified plan snapshots' }).getByText(/Cooling reserve/).waitFor();
    await fits(clean);
    await button(clean, 'Import as copy').click();
    await clean.getByText(/Bundle imported as a new project/).waitFor();
    await clean.getByText('Saved plans · 1').waitFor();
    await fits(clean);
    await clean.reload();
    await link(clean, 'Open copy of Cooling reserve').click();
    await clean.getByText(/Opened a copy of/).waitFor();
    assert.equal(await air(clean).inputValue(), '158');
    await button(clean, 'Load layout 1').click();
    assert.equal(await air(clean).inputValue(), '157');
    await save(clean, 'Alternative');
    await clean.getByText('Saved plans · 2').waitFor();
    const original = JSON.parse(await download(clean, 'Download JSON for Cooling reserve'));
    assert.deepEqual(original, doc);
    clean.once('dialog', (dialog) => dialog.accept());
    await button(clean, 'Delete snapshot Alternative').click();
    await clean.getByText('Saved plans · 1').waitFor();
    await clean.reload();
    await link(clean, 'Open copy of Cooling reserve').waitFor();
    assert.equal(await link(clean, 'Open copy of Alternative').count(), 0);
    await button(clean, 'Preview example project').click();
    await clean.getByText('3 plans included · 0 omitted').waitFor();
    await clean.getByText(/Compute hall expansion · 1 calculation/).waitFor();
    await fits(clean);
    await button(clean, 'Import as copy').click();
    await clean.getByText('Saved plans · 3').waitFor();
    await link(clean, 'Open copy of Compute hall · Outage options').click();
    await clean.getByText(/Opened a copy of/).waitFor();
    await clean.locator('.facility-verdict').filter({ hasText: 'Within limits' }).waitFor();
    await button(clean, 'Swap designs').click();
    await clean.locator('.facility-verdict').filter({ hasText: 'short by 10 kW' }).waitFor();
    await fits(clean);
    assert.deepEqual(errors, []);
  } finally {
    await Promise.all([source.close(), receiver.close()]);
  }
  return 'Saved plans passed project selection, mobile bundle import, integrity, reopening comparisons and isolated deletion.';
}
