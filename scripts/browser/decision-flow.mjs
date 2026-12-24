import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import axe from 'axe-core';
import { readReportFile } from '../../src/lib/decisionReport.ts';

export default async function decisionFlow(page, base) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  const download = async (name) => {
    const [file] = await Promise.all([page.waitForEvent('download'), button(name).click()]);
    return readFileSync(await file.path());
  };
  const upload = async (buffer) =>
    page.getByLabel('Choose report bundle').setInputFiles({
      name: 'handoff.json',
      mimeType: 'application/json',
      buffer,
    });
  const summary = (hasText) => page.locator('.report-summary').filter({ hasText }).waitFor();
  const saved = () => page.evaluate(() => JSON.stringify(localStorage));
  const choose = (title, choice) =>
    page
      .getByRole('group', { name: 'Compare ' + title, exact: true })
      .getByRole('button', { name: choice, exact: true })
      .click();
  const edit = () => button(/^Decision record/).click();
  const notes = page.getByRole('textbox', { name: 'Review notes', exact: true });
  const reviewer = page.getByRole('textbox', { name: 'Reviewer (optional)', exact: true });
  const assumptions = page.getByRole('textbox', { name: 'Assumptions', exact: true });
  const outcome = page.getByRole('combobox', { name: 'Decision', exact: true });
  const review = {
    outcome: 'hold',
    reviewer: 'Review team',
    notes: 'Check at the converter.\nKeep the voltage trace.',
    assumptions: '24 V at the source.',
  };
  await page.goto(base + '/report/?example=rover');
  await summary('2 cases need attention');
  const original = await download(/^Original bundle/);
  const before = await saved();
  await choose('Rover supply cable', 'Pinned 1');
  await edit();
  await reviewer.fill(review.reviewer);
  await notes.fill(review.notes);
  await assumptions.fill(review.assumptions);
  await outcome.selectOption(review.outcome);
  await button(/^Needs attention/).click();
  const exported = await download(/^Download decision/);
  const decoded = await readReportFile(exported.toString());
  assert.deepEqual(decoded.decision.review, review);
  assert.deepEqual(decoded.decision.choices, [1, 0]);
  assert.equal(decoded.text, original.toString());
  await button('Compute hall').click();
  await page.locator('.report-formulas').waitFor();
  await upload(exported);
  await summary('1 case needs attention');
  await page.getByText(/File verified/).waitFor();
  assert.equal(await outcome.inputValue(), review.outcome);
  assert.equal(await notes.inputValue(), review.notes);
  assert.equal(await reviewer.inputValue(), review.reviewer);
  assert.equal(await assumptions.inputValue(), review.assumptions);
  assert.deepEqual(await download(/^Original bundle/), original);
  await choose('Pressure transducer', 'Pinned 1');
  await summary('All selected cases have headroom');
  await notes.fill('An unsaved edit');
  const changed = JSON.parse(exported);
  changed.cases[1].index = 1;
  await upload(Buffer.from(JSON.stringify(changed)));
  await page.getByText(/Decision checksum mismatch/).waitFor();
  assert.equal(await notes.inputValue(), 'An unsaved edit');
  assert.ok((await page.locator('.decision-digest:visible').count()) === 0);
  await button('Restore saved decision').click();
  await summary('1 case needs attention');
  assert.equal(await notes.inputValue(), review.notes);
  await button(/^Needs attention/).click();
  await edit();
  await page.emulateMedia({ media: 'print' });
  const printable = page.getByRole('region', { name: 'Decision summary' });
  assert.ok(await printable.isVisible());
  assert.equal(await printable.locator('tbody tr').count(), 2);
  assert.match(await printable.innerText(), /Hold for evidence/);
  assert.match(await printable.innerText(), /Keep the voltage trace/);
  assert.match(await printable.innerText(), /Pinned 1/);
  assert.match(await printable.innerText(), new RegExp(decoded.decision.sha256));
  assert.equal(await page.locator('.report-foot').isVisible(), true);
  await page.emulateMedia({ media: 'screen' });
  await edit();
  await page.evaluate(axe.source);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      'Decision report overflow at ' + width,
    );
    if (width === 320 || width === 1440) {
      await page.evaluate((dark) => document.documentElement.classList.toggle('dark', dark), width === 320);
      const failures = await page.evaluate(async () =>
        (
          await window.axe.run('.decision-panel', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
          })
        ).violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]),
      );
      assert.deepEqual(failures, []);
    }
  }
  assert.equal(await saved(), before);
  await button(/^Import as copy/).click();
  await page.getByText('Saved plans · 2').waitFor();
  const copied = await saved();
  assert.ok(!copied.includes(review.reviewer));
  await page.getByRole('link', { name: /Project report/ }).click();
  await summary('2 cases need attention');
  await choose('Pressure transducer', 'Pinned 1');
  await edit();
  assert.equal(await reviewer.inputValue(), '');
  await notes.fill('Local test');
  const local = await download(/^Download decision/);
  const localFile = await readReportFile(local.toString());
  assert.equal(localFile.bundle.project.id, new URL(page.url()).searchParams.get('project'));
  assert.equal(localFile.decision.review.notes, 'Local test');
  assert.equal(localFile.decision.choices[localFile.records.findIndex((r) => r.kind === 'sensor')], 1);
  await upload(local);
  await page.getByText(/Decision preview · Design report/).waitFor();
  await summary('1 case needs attention');
  assert.equal(await saved(), copied);
  await button('Inspect Pressure transducer').click();
  await button('Test ranges').click();
  await page
    .locator('.lab-origin')
    .filter({ hasText: /Sensor signal chain.*Pinned 1/ })
    .waitFor();
  assert.deepEqual([...new URL(page.url()).searchParams.keys()], ['study']);
  assert.equal(await saved(), copied);
  assert.deepEqual(errors, []);
  return 'Decision report passed export, verified replay, tamper recovery, print, accessibility and selected-case transfer to Design Lab.';
}
