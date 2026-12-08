import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { build, output } from './build.mjs';

// The dev server also serves the bench harness (bench.html).
await build({ bench: true });

const files = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml; charset=utf-8', woff2: 'font/woff2' };
const port = Number(process.env.PORT ?? 4179);
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
    if (!/^(?:src\/(?:[\w-]+\/)*[\w-]+\.js|vendor\/zorzajs\/(?:[\w-]+\/)*[\w-]+\.js|fonts\/[\w.-]+\.woff2|index\.html|bench\.html|style\.css|mark\.svg)$/.test(path)) throw Error();
    const bytes = await readFile(new URL(path, output));
    res.writeHead(200, { 'Content-Type': files[path.split('.').pop()], 'Cache-Control': 'no-store' });
    res.end(bytes);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(port, '127.0.0.1', () => console.log('Pyre · http://127.0.0.1:' + server.address().port));
