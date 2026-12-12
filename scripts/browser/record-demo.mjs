// Records the real production build. Only the explanatory captions are overlaid.
import { chromium } from 'playwright';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { replay } from '../../src/lib/designReview.ts';

const base = (process.argv[2] || 'http://127.0.0.1:4315').replace(/\/$/, '');
const out = resolve(process.argv[3] || 'out/demo');
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const size = { width: 1440, height: 990 };
const context = await browser.newContext({
  viewport: size,
  colorScheme: 'light',
  recordVideo: { dir: out, size },
});
const page = await context.newPage();
const video = page.video();
const button = (name) => page.getByRole('button', { name, exact: true });
async function caption(step, line, duration = 4500) {
  await page.evaluate(
    ({ step, line }) => {
      let banner = document.querySelector('#demo-caption');
      if (!banner) {
        banner = document.createElement('div');
        banner.id = 'demo-caption';
        Object.assign(banner.style, {
          position: 'fixed',
          bottom: '0',
          left: '0',
          right: '0',
          zIndex: 2000,
          display: 'flex',
          gap: '28px',
          alignItems: 'center',
          height: '82px',
          padding: '0 48px',
          background: '#0d213c',
          color: 'white',
          font: '500 23px var(--font-body), sans-serif',
          borderTop: '3px solid #648dff',
          pointerEvents: 'none',
        });
        document.body.appendChild(banner);
      }
      const tag = document.createElement('span');
      tag.style.cssText = 'color:#aac6ff;font:600 16px var(--font-mono),monospace;letter-spacing:1px';
      tag.textContent = step;
      banner.replaceChildren(tag, document.createTextNode(line));
    },
    { step, line },
  );
  await page.waitForTimeout(duration);
}

try {
  await page.goto(base + '/workbench/');
  await page.locator('.wb-save select option').nth(1).waitFor({ state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await button('Nominal').click();
  await caption(
    '01 / PROPOSAL',
    'Can this rack move from 60 to 90 kW? At 80% heat capture, water flow falls short by 0.122 kg/s.',
  );
  await button('More flow').click();
  await caption(
    '02 / CHALLENGE',
    'Increase flow from 1.60 to 1.90 kg/s. Both nominal checks pass. The full range still fails.',
  );
  await button('Worst case').click();
  await caption('03 / CONSTRAINT', 'At 75% capture, air must carry 22.5 kW. Only 20 kW is available.');
  await page.locator('.wb-check summary').nth(1).click();
  await page
    .locator('.wb-check')
    .last()
    .evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await caption(
    '04 / EVIDENCE',
    'Trace the deficit to the assumed capture bound, its equation and the air allocation.',
  );
  await page.locator('.wb-check summary').nth(1).click();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await button('Both upgrades').click();
  await caption(
    '05 / ALTERNATIVE',
    'At 24 kW of air cooling, the 90 kW proposal fits this model. Facilities still needs to verify the allocations.',
  );
  await button('78 kW').click();
  await caption(
    '06 / ALTERNATIVE',
    'Keeping the original allocations? A 78 kW proposal fits the range with little headroom.',
  );
  await button('More flow').click();
  await button('Export review ↗').click();
  await page.getByLabel(/Remove names/).check();
  await page.getByText('Redacted copy.').waitFor();
  await caption(
    '07 / HANDOFF',
    'Export the failed case. Redaction removes personal notes while preserving every numerical input.',
  );
  const [download] = await Promise.all([page.waitForEvent('download'), button('Download JSON').click()]);
  const sample = resolve(out, 'rack-review.json');
  await download.saveAs(sample);
  const file = await replay(await readFile(sample, 'utf8'));
  if (!file.revision.redacted || file.revision.candidate.result.rangeStatus !== 'fail')
    throw Error('Unexpected example');
  await page.goto(base + '/workbench/');
  await page.locator('.wb-save select option').nth(1).waitFor({ state: 'attached' });
  await page.locator('input[type=file]').setInputFiles(sample);
  await button('Import as local copy').waitFor();
  await caption(
    '08 / REPLAY',
    'A fresh load recomputes both cases and checks the results, links, versions and warnings before import.',
  );
  await button('Import as local copy').click();
  await page.getByText(/Saved locally/).waitFor();
  await button('Gear and shaft').click();
  await caption(
    '09 / REUSE',
    'The same review works for a drivetrain. Changing the gear ratio changes shaft stress and twist.',
  );
  await button('Larger shaft').click();
  await caption(
    '10 / REVIEW',
    'A larger shaft fits the example limits. Each decision remains subject to engineering review.',
    3800,
  );
} finally {
  await context.close();
  try {
    await video.saveAs(resolve(out, 'workbench.webm'));
    await video.delete();
  } finally {
    await browser.close();
  }
}
