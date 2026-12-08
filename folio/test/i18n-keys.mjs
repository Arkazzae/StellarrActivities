import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Every Polish source string passed to t() or plural() in src/. */
export const sourceKeys = (root) => {
  const keys = new Set();
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (name.endsWith(".js") && name !== "i18n-en.js") {
        const text = readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
        for (const match of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) keys.add(JSON.parse('"' + match[1] + '"'));
        for (const match of text.matchAll(/\bplural\(\s*[^,]+,\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"/g))
          for (const part of match.slice(1)) keys.add(JSON.parse('"' + part + '"'));
      }
    }
  };
  walk(join(root, "src"));
  return keys;
};
