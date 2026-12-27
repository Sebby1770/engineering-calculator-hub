import { chromium } from 'playwright';
import axe from 'axe-core';
import assert from 'node:assert/strict';
import os from 'node:os';
import { readFileSync } from 'node:fs';
import { evaluateDesign } from '../../src/lib/designEngine.ts';
import { createRevision, seal } from '../../src/lib/designReview.ts';
import beamFlow from './beam-flow.mjs';
import demoFlow from './beam-demo-flow.mjs';
import tradeoffsFlow from './tradeoffs-flow.mjs';
import chainsFlow from './chains-flow.mjs';
import labFlow from './lab-flow.mjs';
import decisionFlow from './decision-flow.mjs';
import facilityCsvFlow from './facility-csv-flow.mjs';
import replayFlow from './replay-flow.mjs';
import formulaStudiesFlow from './formula-studies-flow.mjs';
import facilityFlow from './facility-flow.mjs';
import batteryFlow from './battery-flow.mjs';
import sensorFlow from './sensor-flow.mjs';
import reportFlow from './report-flow.mjs';
import electricalFlow from './electrical-flow.mjs';
import savedPlans from './saved-plans.mjs';
import capacityFlow from './capacity-flow.mjs';
import bundleFlow from './bundle-flow.mjs';
import reviewFlow from './review-flow.mjs';

const base = (process.argv[2] || 'http://127.0.0.1:4315').replace(/\/$/, '');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  await page.goto(base + '/workbench/');
  console.log(await reviewFlow(page));
  console.log(await bundleFlow(page, base));
  console.log(await capacityFlow(page, base));
  for (const flow of [
    demoFlow, beamFlow, tradeoffsFlow, chainsFlow,
    facilityFlow, facilityCsvFlow, batteryFlow, sensorFlow, labFlow, reportFlow,
    decisionFlow, formulaStudiesFlow, replayFlow, electricalFlow, savedPlans,
  ]) {
    const isolated = await browser.newPage();
    isolated.setDefaultTimeout(12000);
    try {
      console.log(await flow(isolated, base));
    } finally {
      await isolated.context().close();
    }
  }
  const fixtures = JSON.parse(
    readFileSync(new URL('../../tests/fixtures/design-reference.json', import.meta.url), 'utf8'),
  );
  await page.goto(base + '/workbench/');
  for (const fixture of fixtures.cases) {
    const result = evaluateDesign(fixture.template, fixture.inputs);
    const record = { result, sources: {}, units: {} };
    for (const metric of result.metrics) {
      const expected = Number(fixture.metrics[metric.id]);
      assert.ok(
        Math.abs(metric.value - expected) <= fixtures.tolerance * Math.max(1, Math.abs(expected)),
        fixture.id + ' ' + metric.id,
      );
    }
    for (const check of result.checks) assert.equal(check.status, fixture.checks[check.id].status);
    const file = await seal(
      createRevision({
        template: fixture.template,
        baseline: record,
        candidate: record,
        title: fixture.id,
        decision: 'draft',
        reviewer: '',
        rationale: '',
        alternative: '',
        issues: '',
      }),
    );
    await page.locator('input[type=file]').setInputFiles({
      name: 'case.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(file)),
    });
    await page.getByRole('heading', { name: 'Replay matched · Import preview' }).waitFor();
    await page.getByRole('button', { name: 'Back to design' }).click();
  }
  console.log('Replayed reference designs', fixtures.cases.length);
  const problems = [];
  for (const path of ['workbench', 'capacity', 'facility', 'battery', 'sensor', 'beam', 'chains', 'lab', 'report', 'verification', 'workspace', '']) {
    await page.goto(base + '/' + (path ? path + '/' : ''));
    await page.locator('main h1').first().waitFor();
    if (path === 'lab') await page.locator('.lab-map').waitFor();
    if (path === 'report') await page.locator('.report-summary').waitFor();
    if (path === 'verification') {
      const links = await page.locator('.verification-record a').evaluateAll((items) => items.map((a) => a.href));
      assert.equal(new Set(links).size, 68);
      // Keep within the connection backlog of a local static preview server.
      for (const url of links) {
        const response = await page.request.get(url, { maxRetries: 2 });
        assert.equal(response.status(), 200, url);
        assert.match(await response.text(), /<h1[ >]/, url);
        await response.dispose();
      }
      console.log('Checked calculator routes', links.length);
      const [inventory] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: /Download the complete evidence inventory/ }).click(),
      ]);
      const records = JSON.parse(readFileSync(await inventory.path(), 'utf8'));
      assert.equal(records.length, links.length);
      assert.equal(records.filter((r) => r.evidence).length, 36);
      assert.equal(records.reduce((n, r) => n + (r.evidence?.cases.length ?? 0), 0), 122);
      assert.ok(records.every((r) => r.expectedInputs && r.formulaId && r.maintainer));
    }
    await page.evaluate(axe.source);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        path + ' overflows at ' + width,
      );
    }
    const failures = await page.evaluate(async () => {
      const report = await window.axe.run({
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
      });
      return report.violations.map((v) => [
        v.id,
        v.impact,
        v.nodes.length,
        v.nodes[0].target.join(' '),
        v.nodes[0].failureSummary,
      ]);
    });
    console.log(path || 'home', 'axe findings', failures);
    problems.push(...failures.filter(([, impact]) => ['serious', 'critical'].includes(impact)));
  }
  await page.goto(base + '/benchmark/');
  await page.getByRole('button', { name: 'Run 100 edits' }).click();
  await page.getByText(/^p95 /).waitFor({ timeout: 30000 });
  const output = await page.locator('main').getByRole('status').innerText();
  console.log({ device: os.cpus()[0].model, arch: os.arch(), browser: browser.version(), benchmark: output });
  assert.equal(problems.length, 0, 'Serious accessibility issues found');
} finally {
  await browser.close();
}
