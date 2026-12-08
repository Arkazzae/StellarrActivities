import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { EN } from "../src/i18n-en.js";
import { plural, setLocale, t } from "../src/i18n.js";
import { sourceKeys } from "./i18n-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("every Polish string has an English one, and nothing is left over", () => {
  const keys = sourceKeys(root);
  const missing = [...keys].filter((key) => !(key in EN));
  const unused = Object.keys(EN).filter((key) => !keys.has(key));
  assert.deepEqual(missing, []);
  assert.deepEqual(unused, []);
});

test("placeholders survive translation", () => {
  for (const [key, value] of Object.entries(EN)) {
    const names = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
    assert.deepEqual(names(value), names(key), key);
  }
});

test("Polish plurals pick the right form", () => {
  setLocale("pl");
  const forms = (n) => plural(n, "Usuń {n} blok", "Usuń {n} bloki", "Usuń {n} bloków");
  assert.equal(forms(1), "Usuń 1 blok");
  assert.equal(forms(3), "Usuń 3 bloki");
  assert.equal(forms(5), "Usuń 5 bloków");
  assert.equal(forms(12), "Usuń 12 bloków");
  assert.equal(forms(22), "Usuń 22 bloki");
  setLocale("en");
  assert.equal(forms(1), "Delete 1 block");
  assert.equal(forms(5), "Delete 5 blocks");
  assert.equal(t("Kosz"), "Trash");
});
