// Zorza vendor step. Pyre ships as a plain static Stellarr activity: there is
// no bundler, so the `zorzajs/2d` import map in index.html must point at real
// files. This walks the import graph from the installed package's 2D entry and
// copies every reachable module into vendor/zorzajs/, keeping the layout the
// package uses so relative imports keep resolving in the browser. The folder
// is committed: a bare clone stays a complete activity, and the build is a
// no-op when node_modules is absent.
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

/** Refresh vendor/zorzajs/ from node_modules, then mirror it into dist/. */
export async function vendorZorza() {
  const pkgDir = fileURLToPath(new URL(`node_modules/${PKG}`, root));
  const vendor = fileURLToPath(new URL('vendor/zorzajs/', root));
  try {
    const names = await closure(join(pkgDir, 'dist', 'src'), ENTRIES);
    await rm(vendor, { recursive: true, force: true });
    for (const name of names) {
      const target = join(vendor, name);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(pkgDir, 'dist', 'src', name), target);
    }
    await copyFile(join(pkgDir, 'LICENSE'), join(vendor, 'LICENSE'));
    const { version } = JSON.parse(await readFile(join(pkgDir, 'package.json'), 'utf8'));
    await writeFile(join(vendor, 'VERSION'), `${version} ${names.length} files\n`);
    console.log(`vendor/zorzajs: vendored ${names.length} files of ${PKG}@${version}`);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    // No installed package (plain clone): the committed vendor folder serves.
    await readdir(vendor);
    console.log(`vendor/zorzajs: kept the committed copy (${PKG} not installed)`);
  }
  await mirror(new URL('vendor/', root), new URL('dist/vendor/', root));
}

async function mirror(from, to) {
  const src = fileURLToPath(from);
  const dst = fileURLToPath(to);
  const entries = await readdir(src, { withFileTypes: true, recursive: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const dir = entry.parentPath ?? entry.path;
    const rel = relative(src, join(dir, entry.name));
    const target = join(dst, rel);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(dir, entry.name), target);
  }
}
