/**
 * Pixel Deity entry point: boot the game orchestrator into #root.
 */

import { Game } from "./ui/app.ts";

const root = document.getElementById("root");
if (root) void new Game().boot(root);