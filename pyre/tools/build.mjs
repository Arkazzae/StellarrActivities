import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { vendorZorza } from './vendor.mjs';

const root = new URL('../', import.meta.url);
export const output = new URL('dist/', root);
// The dev harness (bench.html driving src/sim-worker.ts) is served by
// `pnpm dev` but stays out of the release folder.
const BENCH = ['bench.html', 'src/bench.ts', 'src/sim-worker.ts'];

/**
 * Builds dist/, the complete Stellarr activity folder the release packs:
 * nothing is written next to the sources, so the repository holds only the
 * TypeScript and the stripped JavaScript exists only in dist/.
 */
export async function build({ bench = false } = {}) {
  await rm(output, { recursive: true, force: true });
  await mkdir(new URL('src/', output), { recursive: true });
  // stellarr.json, icon.png and cover.webp make dist/ a complete Stellarr activity folder.
  for (const name of ['index.html', 'style.css', 'icon.png', 'cover.webp', 'stellarr.json', ...(bench ? ['bench.html'] : [])]) {
    await cp(new URL(name, root), new URL(name, output));
  }
  // Fonts ship with the activity, with their licence: Stellar instances may
  // run without internet.
  await mkdir(new URL('fonts/', output), { recursive: true });
  for (const name of await readdir(new URL('fonts/', root))) {
    if (/\.(woff2|txt)$/.test(name)) await cp(new URL('fonts/' + name, root), new URL('fonts/' + name, output));
  }
  // Every .ts under src/, nested folders included (src/i18n/), is stripped to
  // a .js at the same path inside dist/.
  const strip = async (dir) => {
    for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
      if (entry.isDirectory()) { await strip(dir + entry.name + '/'); continue; }
      if (!entry.name.endsWith('.ts') || (!bench && BENCH.includes(dir + entry.name))) continue;
      const source = await readFile(new URL(dir + entry.name, root), 'utf8');
      const js = stripTypeScriptTypes(source).replace(/(from ['"]\.\.?\/[^'"]+)\.ts(['"])/g, '$1.js$2');
      await mkdir(new URL(dir, output), { recursive: true });
      await writeFile(new URL(dir + entry.name.replace(/\.ts$/, '.js'), output), js);
    }
  };
  await strip('src/');
  // The WebGPU engine, copied from the installed zorzajs into dist/vendor/.
  await vendorZorza(new URL('vendor/zorzajs/', output));
}

if (import.meta.main) await build({ bench: process.argv.includes('--bench') });
