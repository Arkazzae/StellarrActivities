import { strict as assert } from "node:assert";
import { test } from "node:test";

import { BATTLE_TEXTS, DISTRICT_NAMES, FRAME_NAMES, PART_NAMES, type BattleLocale } from "./battleText.ts";
import { DISTRICTS } from "./maps.ts";
import { FRAME_LIST, PART_LIST } from "./parts.ts";
import type { TankClassId } from "./types.ts";

const CLASSES: TankClassId[] = ["recon", "assault", "heavy", "engineer"];

test("district name tables line up with the map districts", () => {
  for (const locale of ["pl", "en"] as const) {
    assert.equal(DISTRICT_NAMES[locale].length, DISTRICTS.length);
    for (const name of DISTRICT_NAMES[locale]) {
      assert.ok(name.length > 0);
    }
  }
  assert.notDeepEqual(DISTRICT_NAMES.pl, DISTRICT_NAMES.en);
});

test("every locale names every part and frame, and the dock texts use them", () => {
  for (const locale of Object.keys(BATTLE_TEXTS) as BattleLocale[]) {
    const texts = BATTLE_TEXTS[locale];
    for (const part of PART_LIST) {
      assert.ok(PART_NAMES[locale][part]?.length > 1, `${locale} part ${part}`);
      for (const text of [texts.partBought(part), texts.partMounted(part), texts.partStored(part), texts.partFound(part)]) {
        assert.ok(text.includes(PART_NAMES[locale][part].toUpperCase()), text);
        assert.ok(!/\$\{|undefined|null/.test(text));
      }
    }
    for (const frame of FRAME_LIST) {
      assert.ok(FRAME_NAMES[locale][frame]?.length > 1, `${locale} frame ${frame}`);
      assert.ok(texts.frameBuiltBanner(frame).includes(FRAME_NAMES[locale][frame].toUpperCase()));
      assert.ok(texts.blueprintBanner(frame).length > 5);
      assert.ok(texts.hqBlueprint(frame).length > 5);
      assert.ok(texts.frameSwitched(frame).length > 5);
    }
    assert.ok(texts.partScrapped(48).includes("48"));
    assert.ok(texts.partFoundScrapped(50).includes("50"));
  }
  assert.equal(new Set(Object.values(FRAME_NAMES.en)).size, FRAME_LIST.length);
  assert.equal(new Set(Object.values(FRAME_NAMES.pl)).size, FRAME_LIST.length);
});

test("banners and class swaps stay populated in both locales", () => {
  for (const locale of Object.keys(BATTLE_TEXTS) as BattleLocale[]) {
    const texts = BATTLE_TEXTS[locale];
    for (let sector = 0; sector < DISTRICTS.length; sector++) {
      for (const cls of CLASSES) {
        assert.ok(texts.startBanner(sector, cls).length > 5);
        assert.ok(texts.classSwapText(cls).length > 5);
      }
    }
    assert.ok(texts.weatherBanner("storm").length > 5);
    assert.ok(texts.weatherText("dense_fog").length > 5);
    assert.ok(texts.shieldDownBanner("blue").length > 5);
    assert.ok(texts.shieldDownBanner("red").length > 5);
    assert.ok(texts.shieldRestoredBanner("violet").length > 5);
    assert.ok(texts.respawnText(3.25).includes("3.3") || texts.respawnText(3.25).includes("3,3"));
  }
});
