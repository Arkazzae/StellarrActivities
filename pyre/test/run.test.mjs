// The release and contribution workflows glob exactly `test/*.test.mjs`.
// This runner pulls in the whole TypeScript suite (Node strips their types),
// so `node --test pyre/test/*.test.mjs` runs all of Pyre's tests. duo.mjs is
// not a suite file: it drives real browsers and runs by hand.
import { readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
for (const file of (await readdir(here)).filter(n => n.endsWith('.test.ts')).sort())
  await import('./' + file);
