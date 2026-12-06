/**
 * Tiny static server for local play: builds `dist/` on start (import side
 * effect) and serves it on http://127.0.0.1:PORT with correct MIME types.
 * Path traversal and unknown file types are rejected.
 */

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { output } from "./build.mjs";

const TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml; charset=utf-8",
  woff2: "font/woff2",
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  json: "application/json; charset=utf-8",
  md: "text/plain; charset=utf-8",
};

const port = Number(process.env.PORT ?? 5187);

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = decodeURIComponent(url.pathname).replace(/^\/+/, "") || "index.html";
    if (path.includes("..") || path.startsWith("/")) throw new Error("bad path");
    const type = TYPES[path.split(".").pop() ?? ""];
    if (!type) throw new Error("bad type");
    const bytes = await readFile(new URL(path, output));
    res.writeHead(200, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(bytes);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("not found");
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Iron Bastion · http://127.0.0.1:${server.address().port}`);
});