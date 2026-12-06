import { strict as assert } from "node:assert";
import { test } from "node:test";

import { BATTLE_TEXTS, DISTRICT_NAMES, type BattleLocale } from "./battleText.ts";
import { DISTRICTS } from "./maps.ts";
import { UPGRADE_KEYS, type TankClassId } from "./types.ts";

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

test("every locale renders every upgrade level without holes", () => {
  for (const locale of Object.keys(BATTLE_TEXTS) as BattleLocale[]) {
    const texts = BATTLE_TEXTS[locale];
    for (const key of UPGRADE_KEYS) {
      for (let level = 1; level <= 3; level++) {
        const text = texts.upgradeText(key, level);
        assert.ok(text && text.length > 3, `${locale} upgradeText(${key}, ${level})`);
        assert.ok(!/\$\{|undefined|null/.test(text));
      }
    }
  }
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
    assert.ok(texts.evolveBanner("t2_siege").length > 5);
    assert.ok(texts.respawnText(3.25).includes("3.3") || texts.respawnText(3.25).includes("3,3"));
  }
});
