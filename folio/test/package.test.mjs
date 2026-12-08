import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(readFileSync(join(root, "stellarr.json"), "utf8"));

/** Every file the browser loads, following HTML, JS imports and CSS url(). */
const reachable = () => {
  const seen = new Set();
  const visit = (file) => {
    const path = normalize(file);
    if (seen.has(path)) return;
    seen.add(path);
    const text = readFileSync(join(root, path), "utf8");
    const base = dirname(path);
    const refs = [];
    if (path.endsWith(".html")) for (const match of text.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) refs.push(match[1]);
    if (path.endsWith(".js")) for (const match of text.matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) refs.push(join(base, match[1]));
    if (path.endsWith(".css")) for (const match of text.matchAll(/url\("\.\/([^"]+)"\)/g)) refs.push(join(base, match[1]));
    for (const ref of refs) {
      const target = normalize(ref);
      if (/\.(js|css|html)$/.test(target)) visit(target);
      else seen.add(target);
    }
  };
  visit("index.html");
  return seen;
};

test("every file the page loads exists", () => {
  const missing = [...reachable()].filter((file) => !existsSync(join(root, file)));
  assert.deepEqual(missing, []);
});

test("the manifest names its icon, cover and storage permission", () => {
  assert.equal(manifest.id, "folio");
  assert.ok(existsSync(join(root, manifest.icon)));
  assert.ok(existsSync(join(root, manifest.cover)));
  assert.deepEqual(manifest.permissions, ["storage.shared"]);
  assert.deepEqual(manifest.launchModes, ["voice", "personal"]);
});

test("bundled fonts ship with their licences", () => {
  const fonts = [...reachable()].filter((file) => file.endsWith(".woff2"));
  assert.ok(fonts.length >= 4);
  for (const licence of ["OFL-atkinsonhyperlegiblenext.txt", "OFL-jetbrainsmono.txt"]) assert.ok(existsSync(join(root, "assets/fonts", licence)), licence);
});

test("the page loads no SDK but the host's", () => {
  const app = readFileSync(join(root, "app.js"), "utf8");
  assert.match(app, /from "\/_stellarr\/sdk\/v1\.js"/);
});
