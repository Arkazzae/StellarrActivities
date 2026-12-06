/**
 * Pixel Deity entry point.
 *
 * Generates the starter world, mounts the Zorza renderer and runs the loop:
 * WASD/arrows pan, Q/E zoom, Space pauses. The full interface — powers
 * toolbar, HUD, dialogs, sound — lands on top of this harness in the UI
 * pass; until then this drives the world exactly the way the sim always
 * wanted: one clamped step per frame, one render per frame.
 */

import { seedStarterCivilizations, stepWorld } from "./game/simulation.ts";
import { WORLD_HEIGHT, WORLD_WIDTH, type WorldState } from "./game/types.ts";
import { createRng, generateWorld } from "./game/worldGen.ts";
import { WorldRenderer, type CameraState } from "./render/renderer.ts";

const MIN_ZOOM = 3.2;
const MAX_ZOOM = 46;

async function boot(): Promise<void> {
  const root = document.getElementById("root");
  if (!root) return;

  const seed = Math.floor(Math.random() * 899999) + 100000;
  const world: WorldState = generateWorld("random", seed, WORLD_WIDTH, WORLD_HEIGHT);
  seedStarterCivilizations(world);
  const rng = createRng(seed ^ 0x2026);

  let renderer: WorldRenderer;
  try {
    renderer = await WorldRenderer.create(root, WORLD_WIDTH, WORLD_HEIGHT);
  } catch (error) {
    console.error("[pixel-deity] renderer failed to start", error);
    const notice = document.createElement("div");
    notice.className = "pd-error";
    notice.textContent =
      "Pixel Deity needs WebGPU. / Pixel Deity wymaga WebGPU.";
    root.appendChild(notice);
    return;
  }

  const camera: CameraState = { x: WORLD_WIDTH * 0.5, y: WORLD_HEIGHT * 0.5, zoom: 6 };
  const keys = new Set<string>();
  let paused = false;

  window.addEventListener("keydown", (event) => {
    keys.add(event.code);
    if (event.code === "Space") {
      event.preventDefault();
      paused = !paused;
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => keys.clear());

  const resize = (): void => {
    renderer.resize(root.clientWidth, root.clientHeight, window.devicePixelRatio || 1);
  };
  resize();
  new ResizeObserver(resize).observe(root);

  if (new URLSearchParams(window.location.search).has("debug")) {
    (window as unknown as Record<string, unknown>).__pixelDeity = { renderer, world, camera };
  }

  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(Math.max((now - last) / 1000, 0.001), 0.05);
    last = now;

    const panSpeed = (380 / camera.zoom) * dt;
    if (keys.has("KeyW") || keys.has("ArrowUp")) camera.y -= panSpeed;
    if (keys.has("KeyS") || keys.has("ArrowDown")) camera.y += panSpeed;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) camera.x -= panSpeed;
    if (keys.has("KeyD") || keys.has("ArrowRight")) camera.x += panSpeed;
    if (keys.has("KeyE") || keys.has("NumpadAdd")) camera.zoom = Math.min(MAX_ZOOM, camera.zoom * (1 + dt * 2.2));
    if (keys.has("KeyQ") || keys.has("NumpadSubtract")) camera.zoom = Math.max(MIN_ZOOM, camera.zoom * (1 - dt * 2.2));
    camera.x = Math.max(-8, Math.min(WORLD_WIDTH + 8, camera.x));
    camera.y = Math.max(-8, Math.min(WORLD_HEIGHT + 8, camera.y));

    if (!paused) {
      stepWorld(world, dt, rng);
    } else {
      if (world.screenFlash > 0) world.screenFlash = Math.max(0, world.screenFlash - dt * 2);
      if (world.trauma > 0) world.trauma = Math.max(0, world.trauma - dt * 2);
    }

    renderer.render(world, camera, {
      showBorders: true,
      showClouds: true,
      showEmotes: true,
      hoverTile: null,
      brushRadius: 1,
      showBrush: false,
      inspectedUnitId: null,
    });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();