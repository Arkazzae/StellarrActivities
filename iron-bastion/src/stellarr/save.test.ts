import test from "node:test";
import assert from "node:assert/strict";

import type { ActivityState } from "@stellarr/sdk";

import { GameEngine } from "../game/engine.ts";
import { applyCheckpoint, parseCheckpoint, serializeCheckpoint } from "./save.ts";

test("a version 1 checkpoint loads as a factory tank with its upgrade and evolution scrap refunded", () => {
  const legacy = {
    v: 1,
    sector: 1,
    score: 4200,
    bestScore: 9000,
    scrap: 35,
    // cannon 2, armor 1, the rest untouched; evolved to tier 2.
    upgrades: [2, 1, 0, 0, 0, 0],
    evolution: "t2_siege",
    evolutionTier: 2,
    tankClass: "heavy",
    customization: { paint: "crimson", chassis: "reactive", barrel: "rail", emblem: "skull" },
    difficulty: "veteran",
  } as unknown as ActivityState;
  const cp = parseCheckpoint(legacy);
  assert.ok(cp);
  assert.equal(cp.scrap, 35 + 120 + 240 + 110 + 160);
  assert.equal(cp.workshop.loadout.frame, "field");
  assert.deepEqual(cp.blueprints, []);
  assert.deepEqual(cp.customization, { paint: "crimson", emblem: "skull" });
  assert.equal(cp.tankClass, "heavy");
  assert.equal(cp.sector, 1);
});

test("a checkpoint carries the workshop and blueprints into the next visit", () => {
  const engine = new GameEngine({ seed: 5 });
  engine.startNewGame("standard", 0, "assault");
  engine.scrap = 1000;
  engine.blueprints.blue = ["red"];
  assert.equal(engine.dockCommand({ kind: "frame", frame: "ram" }).ok, true);
  assert.equal(engine.dockCommand({ kind: "mount", slot: "armor", part: "armor_plates" }).ok, true);
  assert.equal(engine.dockCommand({ kind: "mount", slot: "elec", socket: 0, part: "elec_radar" }).ok, true);
  assert.equal(engine.dockCommand({ kind: "mount", slot: "elec", socket: 0, part: "elec_shield" }).ok, true);

  const saved = JSON.parse(JSON.stringify(serializeCheckpoint(engine))) as ActivityState;
  const cp = parseCheckpoint(saved);
  assert.ok(cp);

  const next = new GameEngine({ seed: 6 });
  next.startNewGame(cp.difficulty, cp.sector, cp.tankClass, cp.customization);
  applyCheckpoint(next, cp);
  assert.deepEqual(next.workshop, engine.workshop);
  assert.deepEqual(next.blueprints.blue, ["red"]);
  assert.equal(next.scrap, engine.scrap);
  assert.equal(next.player.frame, "ram");
  assert.equal(next.player.maxHp, engine.player.maxHp);
  assert.equal(next.player.maxAutoShield, 1);
});
