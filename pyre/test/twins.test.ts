// The browser runs the stripped src/*.js twins while the tests import the
// .ts sources, so a twin left stale by a skipped build would ship code no
// test ever ran. `npm run build` regenerates them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const src = new URL('../src/', import.meta.url).pathname;
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return name.endsWith('.ts') ? [path] : [];
  });
}

test('every src/*.js twin matches its stripped TypeScript source', () => {
  const stale: string[] = [];
  for (const ts of sources(src)) {
    const js = ts.replace(/\.ts$/, '.js');
    const want = stripTypeScriptTypes(readFileSync(ts, 'utf8')).replace(/(from ['"]\.\.?\/[^'"]+)\.ts(['"])/g, '$1.js$2');
    if (!existsSync(js) || readFileSync(js, 'utf8') !== want) stale.push(ts.slice(src.length));
  }
  assert.deepEqual(stale, [], 'run `npm run build` to regenerate the stale twins');
});
