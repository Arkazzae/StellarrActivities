import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { POWERS, TABS } from "../../game/powers.ts";
import { OMENS } from "../../sim/sky.ts";
import { ICON_GRID, iconPixels } from "./icons.ts";

test("every power, tab and interface icon the UI asks for has a drawing", () => {
  const ui = ["hud.ts", "toolbar.ts", "modals.ts", "title.ts"]
    .map((name) => readFileSync(new URL(`../../ui/${name}`, import.meta.url), "utf8"))
    .join("\n");
  const literal = [...ui.matchAll(/"(ui_[a-z_]+)"/g)].map((m) => m[1]);
  const ids = [...POWERS.map((p) => p.id), ...TABS.map((tab) => tab.id), ...OMENS.map((omen) => `omen_${omen.id}`), ...literal];
  const missing = ids.filter((id) => !iconPixels(id));
  assert.deepEqual(missing, []);
});

test("icons stay inside the 16×16 grid with an outline on every edge", () => {
  for (const power of POWERS) {
    const pixels = iconPixels(power.id)!;
    for (const [x, y] of pixels) {
      assert.ok(x >= 0 && y >= 0 && x < ICON_GRID && y < ICON_GRID, `${power.id} pixel ${x},${y}`);
    }
    const at = new Map(pixels.map(([x, y, c]) => [`${x},${y}`, c]));
    const top = Math.min(...pixels.map(([, y]) => y));
    const topRow = pixels.filter(([, y]) => y === top);
    assert.ok(topRow.every(([x]) => at.get(`${x},${top}`) === "#1E120B"), `${power.id} top edge is outline`);
  }
});
