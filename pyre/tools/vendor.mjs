// Zorza vendor step. Pyre ships as a plain static Stellarr activity: there is
// no bundler, so the `zorzajs/2d` import map in index.html must point at real
// files. This walks the import graph from the installed package's 2D and input
// entries and copies every reachable module into the given folder, keeping the
// layout the package uses so relative imports keep resolving in the browser.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const PKG = 'zorzajs';
const ENTRIES = ['2d/index.js', 'input/index.js'];

// Every static `from './x.js'`, `import './x.js'` and `import('./x.js')`.
const IMPORTS = /(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g;

/** All files reachable from the entries, as paths inside dist/src. */
async function closure(src, entries) {
  const seen = new Set();
  const queue = entries.map(entry => join(src, entry));
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const text = await readFile(file, 'utf8');
    for (const match of text.matchAll(IMPORTS)) {
      const next = join(dirname(file), match[1]);
      if (!next.startsWith(src)) throw new Error(`${PKG}: import outside dist/src from ${file}: ${match[1]}`);
      queue.push(next);
    }
  }
  return [...seen].map(file => relative(src, file)).sort();
}

/** Copies the reachable zorzajs modules, its LICENSE.txt and a VERSION.txt note into `target`. */
export async function vendorZorza(target) {
  const pkgDir = fileURLToPath(new URL(`node_modules/${PKG}`, root));
  const vendor = fileURLToPath(target);
  let names;
  try {
    names = await closure(join(pkgDir, 'dist', 'src'), ENTRIES);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error(`${PKG} is not installed: run \`pnpm install\` in pyre/ first`);
    throw error;
  }
  for (const name of names) {
    await mkdir(dirname(join(vendor, name)), { recursive: true });
    await copyFile(join(pkgDir, 'dist', 'src', name), join(vendor, name));
  }
  await copyFile(join(pkgDir, 'LICENSE'), join(vendor, 'LICENSE.txt'));
  const { version } = JSON.parse(await readFile(join(pkgDir, 'package.json'), 'utf8'));
  await writeFile(join(vendor, 'VERSION.txt'), `${version} ${names.length} files\n`);
  console.log(`vendor/zorzajs: vendored ${names.length} files of ${PKG}@${version}`);
}
