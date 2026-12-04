import { cp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { vendorZorza } from './vendor.mjs';

const root = new URL('../', import.meta.url);
export const output = new URL('dist/', root);
await mkdir(new URL('src/', output), { recursive: true });
// stellarr.json and icon.png make dist/ a complete Stellarr activity folder.
for (const name of ['index.html', 'bench.html', 'style.css', 'mark.svg', 'icon.png', 'stellarr.json']) {
  await cp(new URL(name, root), new URL(name, output));
}
// Fonts ship with the activity: Stellar instances may run without internet.
await mkdir(new URL('fonts/', output), { recursive: true });
for (const name of await readdir(new URL('fonts/', root))) {
  if (name.endsWith('.woff2')) await cp(new URL('fonts/' + name, root), new URL('fonts/' + name, output));
}
// Every .ts under src/, nested folders included (src/i18n/), is stripped to
// a .js written in place next to the source — the repository itself is the
// activity folder Stellarr packages — and copied into dist/ for serve/dev.
const strip = async (dir) => {
  for (const entry of await readdir(new URL(dir, new URL('src/', root)), { withFileTypes: true })) {
    if (entry.isDirectory()) { await strip(dir + entry.name + '/'); continue; }
    if (!entry.name.endsWith('.ts')) continue;
    const name = entry.name.replace(/\.ts$/, '.js');
    const source = await readFile(new URL(dir + entry.name, new URL('src/', root)), 'utf8');
    const js = stripTypeScriptTypes(source).replace(/(from ['"]\.\.?\/[^'"]+)\.ts(['"])/g, '$1.js$2');
    await writeFile(new URL('src/' + dir + name, root), js);
    await mkdir(new URL('src/' + dir, output), { recursive: true });
    await writeFile(new URL('src/' + dir + name, output), js);
  }
};
await strip('');
// The WebGPU engine: vendor/zorzajs/ is committed and mirrored into dist/.
await vendorZorza();
