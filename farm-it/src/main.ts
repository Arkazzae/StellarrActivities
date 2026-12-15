// Boot: connect the session, follow the instance's theme and audio, build the
// textures, the island models, the renderer (Zorza picks WebGPU or WebGL 2),
// the scene and the panels, wire the controller, and start the farm. Everything
// lives inside index.html's #workspace.

import './ui/styles.css';
import { farmAudio } from './game/sound.ts';
import { createCampaignFarmState } from './game/farmEngine.ts';
import { CAMPAIGN_STARTER } from './game/presets.ts';
import { GameController, SHOWCASE_SIZE, type Views } from './app.ts';
import { createProceduralTextures } from './render/textures.ts';
import type { FarmRenderer } from './render/renderer.ts';
import { FarmScene } from './render/farmScene.ts';
import { SpaceIslandAssets } from './render/assets.ts';
import { connectSession, inStellarr, type RoomState } from './stellarr/sdk.ts';
import { DEFAULT_SETTINGS, Saves, type SaveIssue } from './stellarr/saves.ts';
import { createTitleOverlay } from './ui/title.ts';
import { createGameHud } from './ui/hud.ts';
import { createCodeEditorPanel } from './ui/editor.ts';
import { createTechTreePanel } from './ui/techtree.ts';
import { createPausePanel } from './ui/pause.ts';
import { createDebugPanel } from './ui/debug.ts';
import { createArchipelagoPanel } from './ui/archipelago.ts';
import type { EditorInsets, FarmActions, TrialInputs } from './ui/types.ts';

const INITIAL_STATE: RoomState = {
  order: null,
  done: [],
};

const SAVE_MESSAGES: Record<SaveIssue, string> = {
  read: 'Nie udało się odczytać postępu. Zapis jest wstrzymany. Otwórz grę ponownie.',
  damaged: 'Zapis jest uszkodzony. Możesz go zastąpić, zaczynając nową kampanię.',
  conflict: 'W innej sesji zapisano nowszy postęp. Zapis w tej karcie jest wstrzymany. Otwórz grę ponownie, by wczytać nowszą wersję.',
  write: 'Nie udało się zapisać postępu. Gra ponowi próbę przy następnym zapisie.',
  size: 'Zapis przekracza limit 64 KiB. Skróć kod w edytorze, aby zapisać postęp.',
};

function shouldAutostart(): boolean {
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

/** A clear notice replaces the workspace when the game cannot run here. */
function showNotice(message: string): void {
  const workspace = document.getElementById('workspace');
  if (!workspace) return;
  workspace.replaceChildren();
  const notice = document.createElement('div');
  notice.className = 'farm-notice';
  notice.setAttribute('role', 'alert');
  notice.textContent = message;
  workspace.appendChild(notice);
}

async function boot(): Promise<void> {
  const workspace = document.getElementById('workspace') as HTMLElement | null;
  const mount = document.getElementById('farm-canvas') as HTMLElement | null;
  if (!workspace || !mount) throw new Error('The workspace markup is missing.');

  // 1. The session: a real room inside Stellarr, a solo stand-in anywhere else.
  const sess = await connectSession(INITIAL_STATE);
  const voice = sess.context.launchMode === 'voice';
  const warning = document.createElement('p');
  warning.className = 'farm-save-warning';
  warning.setAttribute('role', 'alert');
  warning.hidden = true;
  workspace.appendChild(warning);
  const saves = new Saves(inStellarr() ? sess : null, issue => {
    warning.hidden = !issue;
    warning.textContent = issue ? SAVE_MESSAGES[issue] : '';
  });
  const loadingSave = saves.load();

  // 2. Theme, device and game audio follow the instance.
  sess.theme.subscribe(({ mode, colors }) => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    for (const [key, hex] of Object.entries(colors)) {
      root.style.setProperty(`--stellarr-${key}`, hex);
    }
  });
  sess.device.subscribe(device => {
    document.documentElement.dataset.device = device;
  });
  sess.media.volume.subscribe(volume => farmAudio.setVolume(volume));

  // 3. Textures, island models and the renderer. Zorza's default backend starts
  // WebGPU and falls back to WebGL 2; a scene WebGL 2 cannot draw fails naming
  // what it needs, and either way the notice carries the engine's reason.
  const canvas = document.createElement('canvas');
  mount.appendChild(canvas);
  const assets = new SpaceIslandAssets();
  const rendererFailed = (error: unknown) => {
    console.error('Farm It could not run the Zorza renderer.', error);
    showNotice(`Farm it! could not start its renderer. ${error instanceof Error && error.message ? error.message : 'This browser offers neither WebGPU nor WebGL 2.'}`);
  };
  let renderer: FarmRenderer;
  try {
    const textures = createProceduralTextures();
    const [render] = await Promise.all([import('./render/renderer.ts'), textures.ready]);
    renderer = await render.FarmRenderer.create(canvas, SHOWCASE_SIZE, textures.canvases, assets, rendererFailed);
  } catch (error) {
    rendererFailed(error);
    return;
  }

  // 4. Panels, wired through an actions bridge the controller fills in a moment later.
  // Don't offer a fresh campaign or install autosave handlers until progress is known.
  const personal = await loadingSave;
  const box: { controller: GameController | null } = { controller: null };
  // The editor reports its geometry the moment it is created, before the controller exists.
  const pendingInsets: EditorInsets[] = [];
  const fallbackFarm = createCampaignFarmState();
  const trialInputs = (): TrialInputs => box.controller?.trialInputs() ?? {
    farm: fallbackFarm,
    playerCode: CAMPAIGN_STARTER.code,
    unlockedEntities: fallbackFarm.unlockedEntities,
  };
  const actions = new Proxy({} as FarmActions, {
    get(_target, prop) {
      const controller = box.controller;
      if (!controller) throw new Error('The controller is not ready yet.');
      const value = Reflect.get(controller, prop);
      return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(controller) : value;
    },
  });
  const views: Views = {
    title: createTitleOverlay(workspace, actions),
    hud: createGameHud(workspace, actions),
    editor: createCodeEditorPanel(workspace, actions, {
      getTrialInputs: trialInputs,
      insetsChanged: insets => {
        if (box.controller) box.controller.handleEditorInsets(insets);
        else pendingInsets.push(insets);
      },
    }),
    techTree: createTechTreePanel(workspace, actions),
    pause: createPausePanel(workspace, actions),
    debug: createDebugPanel(workspace, actions),
    archipelago: createArchipelagoPanel(workspace, actions),
  };

  // 5. Controller, shared room and scene.
  const controller = new GameController({
    workspace,
    views,
    saves,
    voice,
    settings: DEFAULT_SETTINGS,
    autostart: shouldAutostart(),
  });
  box.controller = controller;
  const scene = new FarmScene(mount, renderer, controller.currentFarm(), dt => controller.tick(dt));
  controller.bindScene(scene);
  for (const insets of pendingInsets) controller.handleEditorInsets(insets);
  controller.applySave(personal);
  // A voice room is an archipelago: everyone farms their own island and shares orders and visits.
  // It connects after the save, so orders paid in an earlier tab are known before any payout.
  if (voice) controller.connectArchipelago(sess);

  // 6. The browser waits for a gesture before audio may start.
  const unlock = (): void => {
    farmAudio.unlock();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

boot().catch((error: unknown) => {
  console.error('Farm It could not start.', error);
  showNotice('Farm it! could not start.');
});
