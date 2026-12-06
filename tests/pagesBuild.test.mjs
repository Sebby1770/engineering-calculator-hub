import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('failed Pages builds restore the API and checkout source and preserve the build exit status', (t) => {
  const root = mkdtempSync(path.join(tmpdir(), 'pages-build-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));

  for (const dir of ['scripts/pages-stubs', 'src/app/api', 'src/app/checkout/success', 'node_modules/next/dist/bin']) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }
  const script = path.join(root, 'scripts/build-pages.mjs');
  const api = path.join(root, 'src/app/api/route.ts');
  const checkout = path.join(root, 'src/app/checkout/success/page.tsx');
  copyFileSync(new URL('../scripts/build-pages.mjs', import.meta.url), script);
  writeFileSync(api, 'API route');
  writeFileSync(checkout, 'original checkout');
  writeFileSync(path.join(root, 'scripts/pages-stubs/checkout-success.tsx'), 'checkout stub');
  writeFileSync(path.join(root, 'node_modules/next/dist/bin/next'), 'process.exit(37)');

  const result = spawnSync(process.execPath, [script], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 37, result.stderr);
  assert.equal(readFileSync(api, 'utf8'), 'API route');
  assert.equal(readFileSync(checkout, 'utf8'), 'original checkout');
  assert.equal(existsSync(path.join(root, '.pages-api-park')), false);
  assert.equal(existsSync(`${checkout}.pages-bak`), false);
});
