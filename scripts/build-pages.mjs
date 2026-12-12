/**
 * Static export for GitHub Pages.
 * Route handlers under src/app/api cannot be exported; park them for the build.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = path.join(root, 'src', 'app', 'api');
const parkDir = path.join(root, '.pages-api-park');
const outDir = path.join(root, 'out');
const successPage = path.join(root, 'src', 'app', 'checkout', 'success', 'page.tsx');
const successBackup = `${successPage}.pages-bak`;
const successStub = path.join(root, 'scripts', 'pages-stubs', 'checkout-success.tsx');

const env = {
  ...process.env,
  GITHUB_PAGES: 'true',
  NEXT_PUBLIC_SITE_URL: 'https://sebby1770.github.io/engineering-calculator-hub',
  NEXT_PUBLIC_AD_ENABLED: 'false',
};

const nextCli = createRequire(import.meta.url).resolve('next/dist/bin/next');
if (fs.existsSync(parkDir) || fs.existsSync(successBackup)) {
  throw new Error('A Pages export has parked source files. Finish the running export, or restore .pages-api-park to src/app/api and the checkout page from src/app/checkout/success/page.tsx.pages-bak before retrying.');
}

function park(source, backup) {
  try {
    fs.renameSync(source, backup);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' && !fs.existsSync(backup)) return false;
    throw error;
  }
}

let apiParked = false;
let checkoutParked = false;
try {
  apiParked = park(apiDir, parkDir);
  checkoutParked = park(successPage, successBackup);
  if (checkoutParked) fs.copyFileSync(successStub, successPage);

  const result = spawnSync(process.execPath, [nextCli, 'build'], { cwd: root, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status === 0) {
    fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    console.log('GitHub Pages export written to out/');
  } else {
    process.exitCode = result.status ?? 1;
  }
} finally {
  try {
    if (checkoutParked) fs.renameSync(successBackup, successPage);
  } finally {
    if (apiParked) fs.renameSync(parkDir, apiDir);
  }
}
