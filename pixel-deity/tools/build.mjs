/**
 * Build the activity into `dist/` with nothing but Node itself.
 *
 * Every TypeScript source is stripped to plain JavaScript with Node's built-in
 * `stripTypeScriptTypes` (relative `.ts` imports rewritten to `.js`), the
 * static shell (HTML, CSS, manifest, icon, fonts) is copied verbatim, and the
 * 2D half of the Zorza engine is vendored from `node_modules`, where the import
 * map in `index.html` finds it — no bundler, no runtime dependencies beyond the
 * engine itself.
 */

import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

const root = new URL("../", import.meta.url);
export const output = new URL("dist/", root);

const REQUIRED = ["index.html", "style.css", "stellarr.json"];
const OPTIONAL = ["icon.png", "cover.webp", "mark.svg"];

// Start empty, so files removed from the sources do not linger in the package.
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
for (const name of REQUIRED) {
  await cp(new URL(name, root), new URL(name, output));
}
for (const name of OPTIONAL) {
  try {
    await cp(new URL(name, root), new URL(name, output));
  } catch {
    // Icons land with the release polish; the build stays runnable without them.
  }
}

// Fonts ship with the activity: Stellarr instances may run without internet.
try {
  await mkdir(new URL("fonts/", output), { recursive: true });
  for (const name of await readdir(new URL("fonts/", root))) {
    if (name.endsWith(".woff2") || name.endsWith(".txt")) {
      await cp(new URL(`fonts/${name}`, root), new URL(`fonts/${name}`, output));
    }
  }
} catch {
  // No fonts directory yet.
}

// Vendor the 2D engine: its entry module and everything that one can reach,
// so the 3D half of the package stays out of the activity.
const zorza = new URL("node_modules/zorzajs/", root);
const engine = new URL("dist/", zorza);
const vendored = new Set();
const vendor = async (path) => {
  if (vendored.has(path)) return;
  vendored.add(path);
  const source = await readFile(new URL(path, engine), "utf8");
  const target = new URL(`vendor/zorzajs/${path}`, output);
  await mkdir(new URL("./", target), { recursive: true });
  await writeFile(target, source);
  for (const [, specifier] of source.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["'](\.[^"']+)["']/g)) {
    await vendor(new URL(specifier, new URL(path, "file:///")).pathname.slice(1));
  }
};
await vendor("src/2d/index.js");
for (const name of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
  try {
    // The host serves files by extension, and LICENSE has none.
    await cp(new URL(name, zorza), new URL(`vendor/zorzajs/${name.includes(".") ? name : `${name}.txt`}`, output));
  } catch {
    // Some releases leave the notices to the package page.
  }
}

// Strip every .ts under src/ into dist/src/, rewriting relative .ts imports.
const strip = async (dir) => {
  for (const entry of await readdir(new URL(`src/${dir}`, root), { withFileTypes: true })) {
    if (entry.isDirectory()) {
      await strip(`${dir}${entry.name}/`);
      continue;
    }
    if (!entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
    const source = await readFile(new URL(`src/${dir}${entry.name}`, root), "utf8");
    const js = stripTypeScriptTypes(source).replace(/(from ['"]\.\.?\/[^'"]+)\.ts(['"])/g, "$1.js$2");
    const target = new URL(`src/${dir}${entry.name.replace(/\.ts$/, ".js")}`, output);
    await mkdir(new URL(`src/${dir}`, output), { recursive: true });
    await writeFile(target, js);
  }
};
await strip("");

console.log("built dist/ for Stellarr");