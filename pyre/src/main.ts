import { MIN_TEMPERATURE, MAX_TEMPERATURE, UNIT_SUFFIX, formatTemperature, heatIndex, setTemperatureUnit, toDisplay, temperatureUnit, type TemperatureUnit } from './temperature.ts';
import { TEMPO, initSettingsPanel } from './settings-panel.ts';
import { clockText, shiftTempo, type SimSettings } from './settings.ts';
import { initTooltips } from './tooltip.ts';
import { initInspector } from './inspector.ts';
import { Presence, avatar, colorOf, successor, type Cursor, type Person } from './multiplayer.ts';
import { materials, M, type BrushShape, type Material, type Tool, type View } from './materials.ts';
import { SIM_REVISION, STEP_HZ, World, type Label } from './world.ts';
import { scenes, type Scene } from './scenes.ts';
import { LIFE_SPAN, Raster, bounded, heatColors, lifeColors, speedColors } from './raster.ts';
import { ZorzaView } from './zorza-view.ts';
import { createStageInput, POINTER_MOUSE, POINTER_TOUCH, type StagePointer } from './stage-input.ts';
import { packWorld, unpackWorld, encodeWorld, decodeWorld, deflate, inflate, packRegion, pasteRegion, regionSize } from './snapshot.ts';
import { SHAPES, shapeRadii } from './brush.ts';
import { Session, sanitizeCommands, validateCommand, type Command } from './session.ts';
import { Lockstep, fnv1a, type Json } from './lockstep.ts';
import { LinkedEdges, incomingKind, linkOrder, ring, type EdgeState } from './linked.ts';
import { particles, probe, probeLine } from './probe.ts';
import { sampleCell, type CellSample } from './cell-sample.ts';
import { SimLink, type WorkerFrame } from './sim-link.ts';
import { icon } from './icons.ts';
import { WORLD_HEIGHT, WORLD_WIDTH, centreOn, clampView, home, pan, percent, pinch, showsWhole, visibleFraction, wholeView, zoomAt, type Viewport } from './viewport.ts';
import { browse, describe, families, familyOf, materialsCount, mosaic, paletteSize, phaseName, pushRecent, search, startTemperature, swatch, toggleFavorite } from './palette.ts';
import { framed, joinStellarr, type StellarrSession } from './stellarr.ts';
import { describeLoadError, initScenePicker, sceneName as sceneTitle } from './scene-picker.ts';
import { AUTOSAVE_ID, isQuotaError, newId, openSaveStore, peopleText, sinceSaved, type SaveKind, type SaveRecord, type SaveStore } from './saves.ts';
import { initLibrary, type InstanceLibrary } from './library.ts';
import { instanceAvailable, instanceBytes, instanceName, listInstance, removeInstance, saveToInstance } from './instance.ts';
import { toast } from './toast.ts';
import { setWakeLock } from './wake-lock.ts';
import { s, applyDom } from './i18n.ts';
import { lang } from './lang.ts';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = element('stage');
const sheet = element('sheet');
const canvas = element<HTMLCanvasElement>('field');
const dialog = element<HTMLDialogElement>('dialog');

// Tools the rail offers. "line", "picker", "select" and "rect" are UI
// behaviours on top of the engine; everything else maps onto World.brush /
// World.fill. Rarely used tools live under "⋯ Więcej" at the bottom of the
// rail, like in Photoshop; the one in use takes that button's place.
type UiTool = Tool | 'line' | 'picker' | 'select' | 'rect' | 'text' | 'decor';
type ToolGroup = 'draw' | 'edit' | 'field';
interface ToolInfo {
  id: UiTool, key: string, icon: string, group: ToolGroup, more: boolean,
  brush: boolean, field: boolean, replace: boolean,
  // The label and the hint live in the catalogs, read at access time so a
  // language switch needs nothing more than a rebuild.
  readonly label: string, readonly hint: string,
}
const tool_ = (id: UiTool, key: string, icon: string, group: ToolGroup,
  flags: { more?: boolean, brush?: boolean, field?: boolean, replace?: boolean } = {}): ToolInfo =>
  ({ id, key, icon, group, more: !!flags.more, brush: !!flags.brush, field: !!flags.field, replace: !!flags.replace,
    get label() { return (s.tools as Record<string, string>)[id]; },
    get hint() { return (s.hints as Record<string, string>)[id]; } });
const TOOLS: ToolInfo[] = [
  tool_('draw', 'B', 'draw', 'draw', { brush: true, replace: true }),
  tool_('line', 'L', 'line', 'draw', { brush: true, replace: true }),
  tool_('fill', 'F', 'fill', 'draw', { replace: true }),
  tool_('erase', 'E', 'erase', 'draw', { brush: true }),
  tool_('picker', 'P', 'picker', 'draw'),
  tool_('select', 'S', 'select', 'edit'),
  tool_('heat', 'H', 'heat', 'field', { brush: true, field: true }),
  tool_('cool', 'C', 'cool', 'field', { brush: true, field: true }),
  tool_('wind', 'W', 'wind', 'field', { brush: true, field: true }),
  tool_('spark', 'I', 'spark', 'field', { brush: true }),
  tool_('rect', 'U', 'rect', 'draw', { more: true, replace: true }),
  tool_('text', 'T', 'text', 'edit', { more: true }),
  tool_('decor', 'K', 'decor', 'draw', { more: true, brush: true }),
  tool_('press', 'D', 'press', 'field', { more: true, brush: true, field: true }),
  tool_('vacuum', 'V', 'vacuum', 'field', { more: true, brush: true, field: true }),
  tool_('mix', 'M', 'mix', 'field', { more: true, brush: true, field: true }),
  tool_('grav', 'G', 'grav', 'field', { more: true, brush: true, field: true }),
];
const toolInfo = (id: UiTool) => TOOLS.find(t => t.id === id)!;
const STRENGTHS = [.5, 1, 2];
// The digit hotkeys 1-7 follow this order; the label reads the live catalog.
const VIEWS: { id: View, glyph: string, label: () => string }[] = [
  { id: 'matter', glyph: 'matter', label: () => s.views.matter },
  { id: 'heat', glyph: 'vheat', label: () => s.views.heat },
  { id: 'pressure', glyph: 'pressure', label: () => s.views.pressure },
  { id: 'flow', glyph: 'flow', label: () => s.views.flow },
  { id: 'gravity', glyph: 'gravity', label: () => s.views.gravity },
  { id: 'velocity', glyph: 'speed', label: () => s.views.velocity },
  { id: 'life', glyph: 'life', label: () => s.views.life },
];

// Every chamber has the same fixed size, whatever the window; the view zooms.
function newWorld() {
  return new World(WORLD_WIDTH, WORLD_HEIGHT);
}
let world: World;
// The chamber presents through the Zorza engine, which starts WebGPU and falls
// back to WebGL 2. Without either there is nothing to draw on: say so plainly
// and stop, instead of failing a frame every sixteenth of a second.
let renderer: ZorzaView;
try {
  renderer = await ZorzaView.create(canvas, WORLD_WIDTH, WORLD_HEIGHT);
} catch (error) {
  console.error('Pyre: neither WebGPU nor WebGL 2 could start.', error);
  const fatal = document.createElement('div');
  fatal.className = 'gpu-fatal';
  const title = document.createElement('h1');
  title.textContent = s.ui.gpuTitle;
  const body = document.createElement('p');
  body.textContent = s.ui.gpuBody;
  fatal.append(title, body);
  document.body.append(fatal);
  throw error;
}
let session: Session;
// The one way the UI changes the chamber. Solo: a session command applied
// before the next step (at once while paused). Shared chamber: the command
// goes to the host and lands when its frame comes back, for everyone at the
// same step. Byte-carrying edits (scene, load, paste) never travel this way.
let shared: Lockstep | null = null;
// Linked chambers: everyone simulates their own world and the side edges
// touch the neighbours'. No lockstep — the edge reports are the contract.
let edges: LinkedEdges | null = null;
function edit(command: Command) {
  if (shared) shared.submit(command as unknown as Json);
  else {
    // Between two steps, so applying at once is the same as before the next.
    session.submit(command);
    session.flush();
    changedSinceAutosave = true;
    inLibrary = false;
    // The host gets the very same command, in order: a pack request sent
    // before an edit lands on the worker's queue before that edit.
    link?.send(command);
  }
  dirty = true;
}

// ---- The chamber hosted by a worker (solo) ----------------------------------
// In solo play the chamber can live on another thread: sim-worker-app.js owns
// the World and steps it, the page presents the frames and forwards every
// edit. The page's own World stays a dormant mirror that receives the same
// commands — settings, labels and dimensions stay true there — but nothing
// simulated is read from it: probes, undo, autosave and exports all ask the
// host. Shared and linked chambers keep stepping on the page thread: lockstep
// drives shared.tick() directly and must stay deterministic, and the edge
// reports reach into the page's World.
let link: SimLink | null = null;
let workerMode = false;
let workerFailed = false;
let hostStopping = false;
let hostReloading = false;
let hostPaused = false;
// The size the host paints at, as last announced; a frame of any other size
// (one in flight across an import) is dropped, never presented or recycled.
let hostW = 0, hostH = 0;
let lastFrame: WorkerFrame | null = null;
// Whether the host has presented at least one frame; before that the page
// shows its own (fresh at boot) mirror instead of an empty canvas.
let gotHostFrame = false;
// The watch cache: samples for the cursor cell and the pinned cell, valid
// only while the key matches the position they were last sent for.
let probeSample: CellSample | null = null, probeKey = '';
let pinSample: CellSample | null = null, pinKey = '';
let simTick = 0, simCount = 0;

const workerCapable = typeof Worker !== 'undefined';
const hostWanted = () => workerCapable && !workerFailed && !shared && !edges;

function startHost() {
  if (link) return;
  let host: SimLink;
  try {
    host = new SimLink();
  } catch {
    workerFailed = true;
    return;
  }
  link = host;
  host.onError = () => {
    // The host held the only live copy of the chamber and the dormant mirror
    // is far too stale to resume from; the autosave (every 10 s) is the
    // newest state there is.
    // The reload waits a moment so the message can actually be read.
    if (hostReloading) return;
    hostReloading = true;
    toast(s.ui.hostLost, { icon: 'warn', timeout: 9000 });
    setTimeout(() => location.reload(), 2500);
  };
  host.onDims = (w, h) => {
    hostW = w;
    hostH = h;
    renderer.resizeWorld(w, h);
    pointer.x = Math.min(pointer.x, w - 1);
    pointer.y = Math.min(pointer.y, h - 1);
    fitSheet();
    dirty = true;
  };
  host.onFrame = f => {
    lastFrame = f;
    simTick = f.tick;
    simCount = f.count;
    dirty = true;
    changedSinceAutosave = true;
  };
  host.onStats = st => {
    simTick = st.tick;
    simCount = st.count;
    stepsInWindow += st.steps;
    if (st.probe) probeSample = st.probe;
    if (st.pin) pinSample = st.pin;
    syncWatch();
  };
  host.onWatched = w => {
    // The host answers a watch change right away, not only at the stats beat.
    // Assign unconditionally: a cleared position clears the cached sample.
    probeSample = w.probe ?? null;
    pinSample = w.pin ?? null;
  };
  workerMode = true;
  gotHostFrame = false;
  hostW = world.width;
  hostH = world.height;
  hostPaused = hostHold();
  host.pause(hostPaused);
  host.setView(view);
  host.setDecorShow(decorShow.checked);
  // Hand over exactly what the page holds, then start the frame rotation with
  // one spare buffer in the host's hands.
  host.adopt(packWorld(world));
  host.spare(new Uint8ClampedArray(world.width * world.height * 4));
}

function stopHost() {
  if (!link || hostStopping) return;
  hostStopping = true;
  const host = link;
  host.pause(true);
  // The page resumes stepping only once the host's latest state is in hand;
  // workerMode stays true until the adopt lands, so nothing steps on the
  // stale mirror in between.
  const back = (b?: Uint8Array) => {
    link = null;
    workerMode = false;
    hostStopping = false;
    host.terminate();
    try {
      if (b) adopt(unpackWorld(b));
    } finally {
      dirty = true;
    }
  };
  // A host that cannot answer (it crashed, or was already terminated) rejects
  // the pack: leave worker mode anyway, on the page's own — stale — mirror,
  // and say so; the autosave holds the newest state.
  void host.pack().then(back, () => {
    back();
    toast(s.ui.hostLost, { icon: 'warn', timeout: 9000 });
  });
}

/** Keep the host's watched positions in step with the cursor and the pin. */
function syncWatch() {
  if (!link) return;
  const pk = pointer.visible ? pointer.x + ',' + pointer.y : '';
  const pin = inspector?.pinned ?? null;
  const ik = pin ? pin.x + ',' + pin.y : '';
  if (pk === probeKey && ik === pinKey) return;
  probeKey = pk;
  pinKey = ik;
  // A new position means the old answers are for another cell: drop them,
  // however briefly, rather than let a stale reading match the new key.
  probeSample = null;
  pinSample = null;
  link.watch(pk ? { x: pointer.x, y: pointer.y } : null, pin);
}

/**
 * The host's pause follows the page's state everywhere it can stop the page's
 * own loop: the pause button, a blocking modal, and a hidden tab (rAF stops,
 * so nothing else would tell the host).
 */
const hostHold = () => paused || simBlocked() || document.visibilityState === 'hidden';
function syncHostPause() {
  if (!workerMode || !link) return;
  const hold = hostHold();
  if (hold !== hostPaused) { hostPaused = hold; link.pause(hold); }
}
document.addEventListener('visibilitychange', syncHostPause);
const pointer = { id: -1, x: 0, y: 0, dx: 0, dy: 0, visible: false, erase: false, mouse: false };
let material: Material = M.sand;
let tool: UiTool = 'draw';
let view: View = 'matter';
// Where the chamber came from: the title shows it and "Od nowa" returns to it.
type Origin = { scene: Scene } | { file: string, bytes: Uint8Array };
let origin: Origin = { scene: 'section' };
let paused = false;
// Whether the host granted display.wakeLock; while the matter moves the screen stays on.
let wakeAllowed = false;
let dirty = true;
let accumulator = 0;
let radius = 5;
let brushShape: BrushShape = 'circle';
let strength = 1;            // index into STRENGTHS
let rectFilled = true;
let replaceOn = false;       // Zamiana: draw only over replaceTarget
let replaceTarget: Material = M.empty;
// Shift-drag line tool state: the anchored cell, and the last painted cell so
// a plain Shift-click continues the line from the previous stroke. The live
// preview never touches the simulated world — frame() strokes a rubber band
// straight onto the canvas after every redraw.
let lineAnchor: { x: number, y: number } | null = null;
let lastPaint: { x: number, y: number } | null = null;
let komoraOpen = false;
// Panels never stop the simulation; modal dialogs and the Komora menu do.
// Any open modal (the generic dialog, the scene picker) holds the simulation
// and the keyboard shortcuts.
const modalOpen = () => document.querySelector('dialog[open]') !== null;
const simBlocked = () => modalOpen() || komoraOpen;

// ---- View: zoom, pan, minimap ------------------------------------------
// CSS pixels per cell and the chamber's corner in stage pixels. The view
// follows the stage size ("home") until someone zooms or pans; the maths
// reads world.width/height, because an old .osyp file may have another size.
let camera: Viewport = { scale: 1, x: 0, y: 0 };
let viewMode: 'home' | 'whole' | 'free' = 'home';
const minimap = element('minimap');
const minimapCanvas = element<HTMLCanvasElement>('minimap-canvas');
// The view's last frame as a plain 2D canvas. A WebGPU canvas cannot be
// sampled at arbitrary times, so every copy — the minimap, the library and
// edge thumbnails — mirrors the ImageData the view presented.
const frameMirrorCanvas = document.createElement('canvas');
function frameMirror() {
  if (frameMirrorCanvas.width !== world.width || frameMirrorCanvas.height !== world.height) {
    frameMirrorCanvas.width = world.width;
    frameMirrorCanvas.height = world.height;
  }
  frameMirrorCanvas.getContext('2d')!.putImageData(renderer.frame, 0, 0);
  return frameMirrorCanvas;
}
function copyMinimap() {
  minimapCanvas.getContext('2d')!.drawImage(frameMirror(), 0, 0, minimapCanvas.width, minimapCanvas.height);
}
const minimapFrame = element('minimap-frame');
const zoomValue = element('zoom-value');
const zoomFit = element<HTMLButtonElement>('zoom-fit');
function stageSize() {
  return [stage.clientWidth, stage.clientHeight] as const;
}
function applyView() {
  const [w, h] = stageSize();
  camera = clampView(camera, w, h, world.width, world.height);
  sheet.style.width = world.width * camera.scale + 'px';
  sheet.style.height = world.height * camera.scale + 'px';
  sheet.style.transform = `translate(${camera.x}px, ${camera.y}px)`;
  const seen = visibleFraction(camera, w, h, world.width, world.height);
  minimap.hidden = showsWhole(seen);
  minimapFrame.style.left = seen.left * 100 + '%';
  minimapFrame.style.top = seen.top * 100 + '%';
  minimapFrame.style.width = seen.width * 100 + '%';
  minimapFrame.style.height = seen.height * 100 + '%';
  zoomValue.textContent = percent(camera.scale);
  // Labels on the board scale with the zoom through this variable.
  sheet.style.setProperty('--cell', camera.scale + 'px');
  inspector?.place();
  // "Dopasuj" shows the whole chamber; it is idle when that is already so.
  zoomFit.disabled = showsWhole(seen);
  placeProbeTip();
}
function fitSheet() {
  const [w, h] = stageSize();
  camera = home(w, h, world.width, world.height);
  viewMode = 'home';
  applyView();
}
function fitWhole() {
  const [w, h] = stageSize();
  camera = wholeView(w, h, world.width, world.height);
  viewMode = 'whole';
  applyView();
}
// Zooming out may go as far as the whole chamber, even on a narrow phone.
function minScale() {
  const [w, h] = stageSize();
  return Math.min(1, wholeView(w, h, world.width, world.height).scale);
}
function setView(next: Viewport) {
  camera = next;
  viewMode = 'free';
  applyView();
}
function zoomBy(factor: number) {
  const [w, h] = stageSize();
  setView(zoomAt(camera, factor, w / 2, h / 2, minScale()));
}
function stagePoint(e: { clientX: number, clientY: number }): [number, number] {
  const r = stage.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
element('zoom-in').onclick = () => zoomBy(1.25);
element('zoom-out').onclick = () => zoomBy(0.8);
zoomFit.onclick = fitWhole;
minimap.onpointerdown = e => {
  const r = minimap.getBoundingClientRect();
  const [w, h] = stageSize();
  setView(centreOn(camera, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, w, h, world.width, world.height));
};
// Middle-button drag pans; it never paints. The drag itself runs through the
// stage input pump (zorzajs/input) further down — this only stops the
// browser's autoscroll affordance before a pointer event is even made.
stage.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });

// ---- Icons --------------------------------------------------------------
function paintIcons(root: ParentNode = document) {
  root.querySelectorAll<HTMLElement>('i[data-icon]').forEach(el => { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon!, Number(el.dataset.size) || 18); });
}

// ---- Rail and tool options ------------------------------------------------
const rail = element('rail');
const toolMenu = element('tool-menu');
function toolButton(t: ToolInfo, after?: () => void) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tool';
  btn.dataset.tool = t.id;
  btn.title = `${t.label} (${t.key})`;
  btn.innerHTML = icon(t.icon, 20) + `<span>${t.label}</span><kbd aria-hidden="true">${t.key}</kbd>`;
  btn.onclick = () => { chooseTool(t.id); after?.(); };
  return btn;
}
const GROUPS: ToolGroup[] = ['draw', 'edit', 'field'];
// "⋯ Więcej": shows the hidden tool in use, opens the overflow menu.
const moreBox = document.createElement('div');
moreBox.className = 'group';
const moreButton = document.createElement('button');
moreButton.type = 'button';
moreButton.className = 'tool more';
moreButton.setAttribute('aria-haspopup', 'menu');
moreButton.setAttribute('aria-expanded', 'false');
moreButton.setAttribute('aria-controls', 'tool-menu');
moreBox.append(moreButton);
// The rail and the phone's tool sheets are built once from the catalog, so a
// language switch rebuilds them through this function.
function renderRail() {
  rail.replaceChildren();
  for (const group of GROUPS) {
    const box = document.createElement('div');
    box.className = 'group';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', (s.groups as Record<string, string>)[group]);
    box.append(...TOOLS.filter(t => t.group === group && !t.more).map(t => toolButton(t)));
    rail.append(box);
    // The phone's "Więcej" sheet lists every tool, grouped the same way.
    element('tools-grid-' + group).replaceChildren(...TOOLS.filter(t => t.group === group && !t.more).map(t => toolButton(t, () => openSheet(null))));
  }
  rail.append(moreBox);
  element('tools-grid-more').replaceChildren(...TOOLS.filter(t => t.more).map(t => toolButton(t, () => openSheet(null))));
}
renderRail();
function renderMoreButton() {
  const hidden = TOOLS.find(t => t.more && t.id === tool);
  moreButton.innerHTML = hidden
    ? icon(hidden.icon, 20) + `<span>${hidden.label}</span><kbd aria-hidden="true">${hidden.key}</kbd><i class="corner"></i>`
    : icon('dots', 20) + `<span>${s.ui.more}</span><i class="corner"></i>`;
  moreButton.title = hidden ? s.ui.moreToolsAt(hidden.label, hidden.key) : s.ui.moreTools;
  moreButton.setAttribute('aria-pressed', String(!!hidden));
}
function setToolMenu(open: boolean) {
  toolMenu.hidden = !open;
  moreButton.setAttribute('aria-expanded', String(open));
  if (!open) return;
  const title = document.createElement('div');
  title.className = 'menu-title';
  title.textContent = s.ui.moreTools;
  toolMenu.replaceChildren(title, ...TOOLS.filter(t => t.more).map(t => {
    const item = document.createElement('button');
    item.type = 'button';
    item.setAttribute('role', 'menuitemradio');
    item.setAttribute('aria-checked', String(t.id === tool));
    item.innerHTML = icon(t.icon, 17) + `<span>${t.label}</span><kbd>${t.key}</kbd>`;
    item.onclick = () => { setToolMenu(false); chooseTool(t.id); canvas.focus({ preventScroll: true }); };
    return item;
  }));
  const at = moreButton.getBoundingClientRect();
  toolMenu.style.left = at.right + 6 + 'px';
  toolMenu.style.top = Math.min(at.top, innerHeight - 330) + 'px';
  toolMenu.querySelector<HTMLButtonElement>('button')!.focus();
}
moreButton.onclick = () => setToolMenu(toolMenu.hidden !== false);
// The phone dock keeps the six most recently used tools plus "Więcej".
let dockTools: UiTool[] = ['draw', 'erase', 'fill', 'picker', 'heat', 'spark'];
function renderDockTools() {
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'tool';
  more.setAttribute('aria-haspopup', 'dialog');
  more.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z"/></svg>' + `<span>${s.ui.more}</span>`;
  more.onclick = () => openSheet('tools');
  element('dock-tools').replaceChildren(...dockTools.map(id => toolButton(toolInfo(id))), more);
}
// The active tool's name and hint under the rail; rebuilt on a language switch.
function renderToolHead() {
  const info = toolInfo(tool);
  element('tool-icon').innerHTML = icon(info.icon);
  element('tool-name').textContent = info.label;
  element('tool-key').textContent = info.key;
  element('tool-hint').textContent = info.hint;
}
function chooseTool(next: UiTool) {
  if (next !== 'select') clearSelection();
  if (next !== 'text') finishLabel(true);
  tool = next;
  if (!dockTools.includes(next)) {
    dockTools = [next, ...dockTools].slice(0, 6);
    renderDockTools();
  }
  for (const btn of document.querySelectorAll<HTMLButtonElement>('button.tool[data-tool]')) btn.setAttribute('aria-pressed', String(btn.dataset.tool === next));
  renderMoreButton();
  renderToolHead();
  syncOptions();
  syncCanvasCursor();
  updateCursor();
}
// No system crosshair over the board: brush tools show only their outline
// (the system pointer hides), the rest keep the plain arrow, the pipette its
// copy cursor. Leaving the board brings the normal pointer back by itself.
function syncCanvasCursor() {
  canvas.style.cursor = tool === 'picker' && !pasting ? 'copy' : toolInfo(tool).brush && !pasting ? 'none' : 'default';
}
// Which option groups the current tool (or a stamp on the cursor) shows.
function syncOptions() {
  const info = toolInfo(tool);
  const stamping = !!pasting;
  element('shape-group').hidden = stamping || !info.brush;
  element('radius-group').hidden = stamping || !info.brush;
  element('strength-group').hidden = stamping || !info.field;
  element('rect-group').hidden = stamping || tool !== 'rect';
  element('replace-toggle').hidden = stamping || !info.replace;
  element('select-group').hidden = stamping || tool !== 'select';
  element('text-group').hidden = stamping || tool !== 'text';
  element('decor-group').hidden = stamping || tool !== 'decor';
  document.body.classList.toggle('text-tool', tool === 'text');
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-label-size]')) b.setAttribute('aria-checked', String(Number(b.dataset.labelSize) === labelSize));
  element('label-delete').hidden = !editingLabel;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#decor-colors button')) b.setAttribute('aria-checked', String(Number(b.dataset.color) === decorColor));
  element('paste-group').hidden = !stamping;
  syncCanvasCursor();
  element('tool-hint').hidden = stamping;
  // On the phone the options bar only appears, floating, for selections and stamps.
  document.body.classList.toggle('editing', stamping || tool === 'select');
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-strength]')) b.setAttribute('aria-checked', String(Number(b.dataset.strength) === strength));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rect]')) b.setAttribute('aria-checked', String((b.dataset.rect === 'filled') === rectFilled));
  const toggle = element('replace-toggle');
  toggle.setAttribute('aria-pressed', String(replaceOn));
  toggle.querySelector('span')!.textContent = replaceOn && replaceTarget ? s.card.replaceOnly(materials[replaceTarget].name) : s.card.replace;
  const chip = toggle.querySelector<HTMLElement>('.swatch')!;
  chip.hidden = !(replaceOn && replaceTarget);
  if (!chip.hidden) chip.style.background = swatch(replaceTarget);
  syncSelectionBar();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-strength]')) b.onclick = () => { strength = Number(b.dataset.strength); syncOptions(); };
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-rect]')) b.onclick = () => { rectFilled = b.dataset.rect === 'filled'; syncOptions(); };
function toggleReplace() {
  replaceOn = !replaceOn;
  if (replaceOn && !replaceTarget) toast(s.card.replaceNeedsTarget, { icon: 'replace' });
  syncOptions();
}
element('replace-toggle').onclick = toggleReplace;
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-shape]')) btn.onclick = () => chooseShape(btn.dataset.shape as BrushShape);
function chooseShape(next: BrushShape) {
  brushShape = next;
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-shape]')) btn.setAttribute('aria-checked', String(btn.dataset.shape === next));
  // The phone dock has room for one shape button that steps through all four.
  const dockShape = element('dock-shape');
  dockShape.innerHTML = icon(next, 20);
  dockShape.setAttribute('aria-label', s.shapeAt((s.shapes as Record<string, string>)[next]));
  updateCursor();
}
element('dock-shape').onclick = () => chooseShape(SHAPES[(SHAPES.indexOf(brushShape) + 1) % SHAPES.length]);
function changeRadius(value: number) {
  radius = Math.max(1, bounded(value, 18));
  element('radius-value').textContent = String(radius);
  element('dock-radius').textContent = String(radius);
  updateCursor();
}
element('radius-down').onclick = element('dock-radius-down').onclick = () => changeRadius(radius - 1);
element('radius-up').onclick = element('dock-radius-up').onclick = () => changeRadius(radius + 1);

// ---- Phone sheets -------------------------------------------------------------
// Materials and the full tool list open as bottom sheets over a scrim.
const panel = element('panel');
function openSheet(which: 'materials' | 'tools' | null) {
  panel.classList.toggle('open', which === 'materials');
  element('tools-sheet').classList.toggle('open', which === 'tools');
  element('scrim').classList.toggle('open', which !== null);
  element('material-button').setAttribute('aria-expanded', String(which === 'materials'));
}
const phone = () => matchMedia('(max-width: 720px)').matches;
element('material-button').onclick = () => openSheet('materials');
element('panel-close').onclick = element('tools-close').onclick = element('scrim').onclick = () => openSheet(null);
element('undo-touch').onclick = () => undo();
element('redo-touch').onclick = () => redo();

// ---- Views and legend -----------------------------------------------------
const viewsBox = element('views');
// The view bar, the chip menu and the legend read the live catalog; a language
// switch rebuilds them through renderViews / renderViewMenu / chooseView.
function renderViews() {
  viewsBox.replaceChildren(...VIEWS.map((v, n) => {
    const label = v.label();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.dataset.view = v.id;
    // Icons only; the custom tooltip names the view and its key.
    btn.setAttribute('aria-label', label);
    btn.dataset.tip = '';
    btn.dataset.key = String(n + 1);
    btn.innerHTML = icon(v.glyph, 16);
    btn.onclick = () => chooseView(v.id);
    return btn;
  }));
}
renderViews();
const legend = element('legend');
// Legend ticks follow the display unit (°C, K or °F).
const wholeDegrees = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 0, useGrouping: false });
const legendTicks = (): [number, string][] => [MIN_TEMPERATURE, 20, 1000, MAX_TEMPERATURE]
  .map((t, n, all) => [t, wholeDegrees.format(toDisplay(t)).replace('-', '−') + (n === all.length - 1 ? ' ' + UNIT_SUFFIX[temperatureUnit()] : '')]);
// On the phone the views live behind a chip on the chamber.
const viewChip = element('view-chip');
const viewMenu = element('view-menu');
function renderViewMenu() {
  viewMenu.replaceChildren(...VIEWS.map(v => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitemradio');
    btn.dataset.view = v.id;
    btn.innerHTML = icon(v.glyph, 16) + `<span>${v.label()}</span>`;
    btn.onclick = () => { chooseView(v.id); setViewMenu(false); };
    return btn;
  }));
}
renderViewMenu();
function setViewMenu(open: boolean) {
  viewMenu.classList.toggle('open', open);
  viewChip.setAttribute('aria-expanded', String(open));
}
viewChip.onclick = () => setViewMenu(!viewMenu.classList.contains('open'));
function chooseView(next: View) {
  view = next;
  // The host paints with the same view; its frames and arrows follow.
  link?.setView(next);
  for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-view]')) btn.setAttribute('aria-checked', String(btn.dataset.view === next));
  const entry = VIEWS.find(v => v.id === next)!;
  const label = entry.label();
  viewChip.innerHTML = icon(entry.glyph, 15) + `<span>${label}</span>` + icon('chevron', 14);
  viewChip.setAttribute('aria-label', s.views.simulationView + label);
  legend.hidden = next !== 'heat' && next !== 'pressure' && next !== 'velocity' && next !== 'life';
  legend.classList.toggle('pressure', next === 'pressure');
  if (next === 'heat') {
    legend.innerHTML = `<header><span>${s.views.heat}</span><small>${s.legend.logAbove(formatTemperature(20))}</small></header>` +
      `<div class="bar" style="background:linear-gradient(90deg,${heatColors.join(',')})"><div class="marker" hidden><span></span></div></div>` +
      `<div class="ticks">${legendTicks().map(([t, tick]) => `<span style="left:${heatIndex(t) / 2.55}%">${tick}</span>`).join('')}</div>`;
  } else if (next === 'velocity') {
    legend.innerHTML = `<header><span>${s.views.velocity}</span><small>${s.legend.speedArrows}</small></header>` +
      `<div class="bar" style="background:linear-gradient(90deg,${speedColors.join(',')})"></div>` +
      `<div class="ticks"><span style="left:0">0</span><span style="left:25%">1</span><span style="left:50%">2</span><span style="left:100%">${s.legend.cellsPerStep}</span></div>`;
  } else if (next === 'life') {
    legend.innerHTML = `<header><span>${s.views.life}</span><small>${s.legend.upTo(LIFE_SPAN / 40)}</small></header>` +
      `<div class="bar" style="background:linear-gradient(90deg,${lifeColors.join(',')})"></div>` +
      `<div class="ticks"><span style="left:0">${s.legend.justBorn}</span><span style="left:50%">${s.legend.half}</span><span style="left:100%">${s.legend.fade}</span></div>`;
  } else if (next === 'pressure') {
    legend.innerHTML = `<header><span>${s.views.pressure}</span></header><div class="bar" style="background:linear-gradient(90deg,#6596de,#15171e,#fac68a);box-shadow:inset 0 0 0 1px #2f3034"></div>` +
      `<div class="ticks"><span style="left:0">${s.legend.vacuumSide}</span><span style="left:50%">${s.legend.zeroUnits}</span><span style="left:100%">${s.legend.overpressure}</span></div>`;
  }
  dirty = true;
}

// ---- Materials panel ------------------------------------------------------
const loadRecent = (): Material[] => {
  try { return (JSON.parse(localStorage.getItem('osyp.recent') ?? '[]') as Material[]).filter(m => materials[m]); } catch { return []; }
};
let recent: Material[] = loadRecent();
if (!recent.length) recent = [M.lava, M.sand, M.water, M.fire, M.metal, M.wood];
// Favourites live in the browser and, inside Stellarr, on the person's
// account (session.progress), so they follow them into every chamber.
const loadFavorites = (): Material[] => {
  try { return (JSON.parse(localStorage.getItem('osyp.favorites') ?? '[]') as Material[]).filter(m => materials[m]); } catch { return []; }
};
let favorites: Material[] = loadFavorites();
let paletteTab: 'all' | 'fav' | 'recent' = 'all';
let family = familyOf(material).index;
let query = '';
let cardOpen = false;
const searchInput = element<HTMLInputElement>('search');
// The palette head ("N w M rodzinach") is set once at startup; rebuilt on a
// language switch through this function.
function renderPaletteHead() {
  element('palette-count').textContent = s.panel.countInFamilies(paletteSize, families.length);
}
renderPaletteHead();
function materialButton(m: Material, keepOrder = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'material';
  btn.dataset.material = String(m);
  btn.setAttribute('aria-pressed', String(m === material));
  btn.title = materials[m].info;
  const start = startTemperature(m);
  const hot = materials[m].temperature > 20;
  btn.innerHTML = `<span class="swatch" style="background:${swatch(m)}"></span><span class="name"><span></span>${start ? `<small class="${hot ? 'hot' : 'cold'}">${start}</small>` : ''}</span>` +
    (favorites.includes(m) ? `<span class="star" role="img" aria-label="${s.card.favorite}">${icon('star', 12)}</span>` : '');
  btn.querySelector('.name span')!.textContent = materials[m].name;
  btn.onclick = () => chooseMaterial(m, keepOrder);
  return btn;
}
function renderPanel() {
  const familyBox = element('families');
  familyBox.replaceChildren(...families.map(f => {
    const hits = query ? search(query).find(g => g.index === f.index)?.items.length ?? 0 : browse(f).length;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    btn.className = 'family' + (query && !hits ? ' empty' : '');
    btn.setAttribute('aria-selected', String(!query && f.index === family));
    btn.title = `${f.name}: ${materialsCount(browse(f).length)}`;
    btn.innerHTML = `<span class="swatch" style="background:${mosaic(f)}"></span><span></span>`;
    btn.lastElementChild!.textContent = f.name;
    btn.onclick = () => { family = f.index; query = ''; searchInput.value = ''; renderPanel(); };
    return btn;
  }));
  for (const t of document.querySelectorAll<HTMLButtonElement>('[data-ptab]')) {
    const tab = t.dataset.ptab;
    t.setAttribute('aria-selected', String(!query && tab === paletteTab || !!query && tab === 'all'));
    t.querySelector('.mono')!.textContent = String(tab === 'all' ? paletteSize : tab === 'fav' ? favorites.length : recent.length);
  }
  // Search always covers everything; the tabs narrow plain browsing.
  const browsing = query ? 'all' : paletteTab;
  familyBox.hidden = browsing !== 'all';
  if (browsing !== 'all') {
    const list = element('materials');
    const items = browsing === 'fav' ? favorites : recent;
    list.replaceChildren();
    if (items.length) {
      const head = document.createElement('div');
      head.className = 'group-head';
      head.innerHTML = `<b>${browsing === 'fav' ? s.panel.favorites : s.panel.recent}</b><span>${materialsCount(items.length)}</span>`;
      const grid = document.createElement('div');
      grid.className = 'grid';
      // Picking from these lists keeps their order, so buttons never jump.
      grid.append(...items.map(m => materialButton(m, true)));
      list.append(head, grid);
    } else {
      const none = document.createElement('div');
      none.className = 'fav-empty';
      none.innerHTML = icon('star', 22) + `<b>${s.panel.noFavoritesTitle}</b><span>${s.panel.noFavorites}</span>`;
      list.append(none);
    }
    renderCard();
    return;
  }
  const groups = query ? search(query) : [{ ...families[family], items: browse(families[family]) }];
  const list = element('materials');
  list.replaceChildren();
  for (const g of groups) {
    const head = document.createElement('div');
    head.className = 'group-head';
    head.innerHTML = `<b></b><span>${materialsCount(g.items.length)}</span>`;
    head.firstElementChild!.textContent = g.name;
    const grid = document.createElement('div');
    grid.className = 'grid';
    grid.append(...g.items.map(m => materialButton(m)));
    list.append(head, grid);
  }
  if (!groups.length) {
    const none = document.createElement('p');
    none.className = 'empty-search';
    none.textContent = s.panel.noSearch(query);
    list.append(none);
  }
  renderCard();
}
function renderCard() {
  const m = materials[material];
  element('card-swatch').style.background = swatch(material) + ' 0 0 / 50% 50%';
  element('card-name').textContent = m.name;
  element('card-meta').textContent = familyOf(material).name + ' · ' + phaseName[m.phase];
  const facts = describe(material);
  element('card-density').textContent = facts.density;
  element('card-temp').textContent = facts.start;
  element('card-conduct').textContent = facts.conduct;
  element('card-melts-row').hidden = !facts.melts;
  element('card-melts').textContent = facts.melts ?? '';
  element('card-electric').textContent = facts.electric;
  const fav = element('card-fav');
  fav.setAttribute('aria-pressed', String(favorites.includes(material)));
  fav.setAttribute('aria-label', favorites.includes(material) ? s.card.favRemove : s.card.favAdd);
  element('card-info').textContent = m.info;
  const more = element<HTMLButtonElement>('card-more');
  more.hidden = m.info.length <= 90;
  more.textContent = cardOpen ? s.card.collapse : s.card.more;
  more.setAttribute('aria-expanded', String(cardOpen));
  element('card').classList.toggle('open', cardOpen);
  element('dock-swatch').style.background = swatch(material) + ' 0 0 / 50% 50%';
  element('dock-name').textContent = m.name;
  element('dock-family').textContent = familyOf(material).name + ' · ' + phaseName[m.phase];
}
element('card-more').onclick = () => { cardOpen = !cardOpen; renderCard(); };
function toggleFavoriteMaterial() {
  favorites = toggleFavorite(favorites, material);
  try { localStorage.setItem('osyp.favorites', JSON.stringify(favorites)); } catch { /* no storage */ }
  saveAccount();
  renderPanel();
}
element('card-fav').onclick = toggleFavoriteMaterial;
for (const t of document.querySelectorAll<HTMLButtonElement>('[data-ptab]')) {
  t.onclick = () => {
    paletteTab = t.dataset.ptab as typeof paletteTab;
    query = '';
    searchInput.value = '';
    renderPanel();
  };
}
// Inside Stellarr the favourites and the settings also go to the person's
// account (session.progress), so they follow into every chamber and every
// device; the browser copy stays as the offline fallback. A conflict reloads
// and re-sends my values; favourites merge instead of replacing.
let progressRevision = 0;
let accountTimer: ReturnType<typeof setTimeout> | null = null;

function accountDoc() {
  return { favorites, unit: temperatureUnit(), decor: decorShow.checked, recent };
}

/** Coalesces quick changes (material picks, star toggles) into one save. */
function saveAccount() {
  if (accountTimer) clearTimeout(accountTimer);
  accountTimer = setTimeout(() => { accountTimer = null; void saveAccountNow(); }, 800);
}

async function saveAccountNow() {
  const progress = stellarr?.progress;
  if (!progress) return;
  const doc = accountDoc();
  try {
    progressRevision = await progress.save(doc, progressRevision);
  } catch {
    try {
      const fresh = await progress.load();
      progressRevision = fresh.revision;
      progressRevision = await progress.save({ ...(fresh.data ?? {}), ...doc }, progressRevision);
    } catch { /* offline or no account: the browser copy stays */ }
  }
}

async function loadAccount() {
  const progress = stellarr?.progress;
  if (!progress) return;
  try {
    const saved = await progress.load();
    progressRevision = saved.revision;
    const data = saved.data ?? {};
    // Favourites: the account's list wins, the browser's adds what it alone knows.
    const list = Array.isArray(data.favorites) ? (data.favorites as number[]).filter(m => materials[m]) as Material[] : [];
    const merged = [...list, ...favorites.filter(m => !list.includes(m))];
    // Assign first: the save reads the list when it starts, and must send the
    // merge, not the browser-only copy it would overwrite the account with.
    favorites = merged;
    let remat = merged.length !== list.length;
    // Settings: the account's values win when they are valid.
    const unit = data.unit;
    if ((unit === 'C' || unit === 'K' || unit === 'F') && unit !== temperatureUnit()) {
      setTemperatureUnit(unit);
      try { localStorage.setItem('osyp.unit', unit); } catch { /* no storage */ }
      settingsPanel.sync();
      chooseView(view);
      readProbe();
    }
    if (typeof data.decor === 'boolean') {
      decorShow.checked = data.decor;
      setDecor(data.decor);
      try { localStorage.setItem('osyp.decor', data.decor ? 'shown' : 'hidden'); } catch { /* no storage */ }
    }
    // Recent materials: a non-empty account list wins; the browser's copy stays otherwise.
    if (Array.isArray(data.recent)) {
      const account = (data.recent as Material[]).filter(m => materials[m]);
      if (account.length) {
        recent = account;
        try { localStorage.setItem('osyp.recent', JSON.stringify(recent)); } catch { /* no storage */ }
      }
    }
    if (remat) saveAccount();
    renderPanel();
  } catch { /* the browser copy stays */ }
}
searchInput.oninput = () => { query = searchInput.value; renderPanel(); };
function chooseMaterial(next: Material, keepOrder = false) {
  material = next;
  cardOpen = false;
  if (!keepOrder) {
    recent = pushRecent(recent, next);
    try { localStorage.setItem('osyp.recent', JSON.stringify(recent)); } catch { /* private mode */ }
    saveAccount();
  }
  if (!query) family = familyOf(next).index;
  if (tool !== 'draw' && tool !== 'line' && tool !== 'fill' && tool !== 'rect') chooseTool('draw');
  // Rebuilding the list would drop keyboard focus; put it back on the pick.
  const hadFocus = element('materials').contains(document.activeElement);
  renderPanel();
  if (hadFocus) element('materials').querySelector<HTMLButtonElement>(`[data-material="${next}"]`)?.focus();
  // On the phone, picking a material returns straight to the chamber.
  if (phone() && panel.classList.contains('open')) openSheet(null);
}

// ---- Playback, scenes, Komora menu ----------------------------------------
// The pause someone asked for. In a shared chamber anyone may pause (it is
// the safety brake); resuming belongs to whoever paused, or the host.
function setPaused(value: boolean) {
  if (shared) {
    if (!value && shared.paused && shared.pausedBy !== myId() && !shared.isHost) {
      toast(s.room.resumeHost(nameOf(shared.pausedBy)), { icon: 'pause', timeout: 4000 });
      return;
    }
    shared.setPaused(value);
    return;
  }
  showPaused(value);
}
function showPaused(value: boolean, by = '') {
  paused = value;
  setWakeLock(wakeAllowed && !value);
  accumulator = 0;
  const play = element('play');
  play.querySelector('i')!.innerHTML = icon(paused ? 'play' : 'pause', 16);
  play.querySelector('span')!.textContent = paused ? s.room.resume : s.room.pausedPlain;
  // A narrow bar hides the label, so the name and the tip come from here.
  play.setAttribute('aria-label', paused ? s.room.resume : s.room.pausedPlain);
  play.dataset.key = play.querySelector('kbd')!.textContent ?? '';
  element('state').hidden = !paused;
  element('state').children[1].textContent = by ? s.room.pausedBy(nameOf(by)) : s.room.pausedPlain;
}
element('play').onclick = () => setPaused(!paused);
function singleStep() {
  setPaused(true);
  edit({ type: 'step' });
  dirty = true;
}
element('step').onclick = singleStep;

function setOrigin(next: Origin) {
  origin = next;
  element('scene-name').textContent = 'scene' in next ? sceneTitle(next.scene) : next.file.replace(/\.osyp$/i, '');
}
function switchScene(next: Scene) {
  setOrigin({ scene: next });
  inLibrary = false;
  lineAnchor = null;
  lastPaint = null;
  world = newWorld();
  session ??= new Session(world);
  session.world = world;
  renderer.resizeWorld(world.width, world.height);
  setDecor(decorShow?.checked ?? true);
  pointer.x = world.width >> 1;
  pointer.y = world.height >> 1;
  fitSheet();
  updateCursor();
  session.submit({ type: 'scene', scene: next });
  session.flush();
  link?.send({ type: 'scene', scene: next });
  settingsPanel.sync();
  accumulator = 0;
  dirty = true;
}

// Swap in a restored/loaded world, rebuilding the view's buffers and the
// view itself when the snapshot carries different dimensions.
function adopt(next: World) {
  queueMicrotask(() => settingsPanel.sync());
  if (next !== world) {
    world = next;
    session.world = next;
    renderer.resizeWorld(world.width, world.height);
    setDecor(decorShow.checked);
    fitSheet();
  }
  lineAnchor = null;
  lastPaint = null;
  pointer.x = Math.min(pointer.x, world.width - 1);
  pointer.y = Math.min(pointer.y, world.height - 1);
  updateCursor();
  dirty = true;
}

const komora = element('komora');
const komoraMenu = element('komora-menu');
function setKomora(open: boolean) {
  komoraOpen = open;
  komoraMenu.hidden = !open;
  komora.setAttribute('aria-expanded', String(open));
  if (open) komoraMenu.querySelector<HTMLButtonElement>('button')!.focus();
}
komora.onclick = () => setKomora(!komoraOpen);
// On the phone the scene title itself opens the Komora menu.
const sceneName = element('scene-name');
sceneName.onclick = () => { if (phone()) setKomora(!komoraOpen); };
document.addEventListener('pointerdown', e => {
  const t = e.target as Node;
  if (komoraOpen && !komoraMenu.contains(t) && !komora.contains(t) && !sceneName.contains(t)) setKomora(false);
  if (viewMenu.classList.contains('open') && !viewMenu.contains(t) && !viewChip.contains(t)) setViewMenu(false);
  if (!toolMenu.hidden && !toolMenu.contains(t) && !moreButton.contains(t)) setToolMenu(false);
});
const actions: Record<string, () => void> = {
  scenes: chooseScene,
  reset: () => {
    if (!hostOnly('reset', s.room.actions.reset)) return;
    if (shared) { startRound('shared', 'scene' in origin ? origin.scene : roomState.scene); return; }
    pushUndo();
    if ('scene' in origin) switchScene(origin.scene); else restore(origin.bytes);
  },
  clear: () => {
    if (!hostOnly('clear', s.room.actions.clear)) return;
    if (shared) { startRound('shared', 'empty'); return; }
    pushUndo();
    switchScene('empty');
  },
  menu: () => openMenu(),
  snapshots: () => showHostSnapshots(),
  map: () => openChamberMap(),
  save: () => void saveToLibrary(),
  settings: () => settingsPanel.open(),
  library: () => void library.open(),
  export: exportPyre,
  import: () => { if (hostOnly('import', s.room.actions.file)) filePicker.click(); },
  screenshot,
};
for (const btn of komoraMenu.querySelectorAll<HTMLButtonElement>('[data-action]')) {
  btn.onclick = () => { setKomora(false); actions[btn.dataset.action!](); };
}

function showDialog(title: string, body: Node | string, actionsList: HTMLButtonElement[] = []) {
  element('dialog-title').textContent = title;
  const target = element('dialog-body');
  if (typeof body === 'string') { const p = document.createElement('p'); p.textContent = body; target.replaceChildren(p); } else target.replaceChildren(body);
  const box = element('dialog-actions');
  const ok = document.createElement('button');
  ok.className = actionsList.length ? '' : 'primary';
  ok.value = 'ok';
  ok.textContent = s.ui.close;
  box.replaceChildren(...actionsList, ok);
  dialog.returnValue = '';
  dialog.showModal();
}
const scenePicker = initScenePicker(element<HTMLDialogElement>('scene-picker'), {
  current: () => 'scene' in origin ? origin.scene : null,
  start: id => startScene(id),
  openFile,
  phone,
  openLibrary: () => void library.open(),
});
function chooseScene() {
  scenePicker.open();
}
// Decoding validates the file before anything changes; the chamber itself
// changes through a load command, so Undo takes it back.
async function openFile(file: File) {
  const loaded = await decodeWorld(new Uint8Array(await file.arrayBuffer()));
  const bytes = packWorld(loaded);
  pushUndo();
  restore(bytes);
  setOrigin({ file: file.name, bytes });
  inLibrary = false;
  void shared?.resyncAll();
}
async function exportPyre() {
  try {
    download(new Blob([await (link ? link.encode() : encodeWorld(world))], { type: 'application/octet-stream' }), 'osyp-' + stamp() + '.osyp');
  } catch (error) {
    showDialog(s.ui.saveTitle, (error as Error).message);
  }
}
function screenshot() {
  // Crisp pixels: the last painted frame with its arrows, three times larger.
  const out = renderer.toCanvas(3);
  out.toBlob(blob => {
    if (!blob) return;
    const name = 'osyp-' + stamp() + '.png';
    download(blob, name);
    const copy = typeof ClipboardItem === 'undefined' ? undefined : {
      label: s.ui.copyImage,
      run: () => void navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        .then(() => toast(s.ui.copiedImage, { icon: 'check' }), () => toast(s.ui.copyImageFailed, { icon: 'warn' })),
    };
    toast(s.ui.screenshotSaved(name), { icon: 'camera', action: copy });
  }, 'image/png');
}
function stamp() {
  const d = new Date(), two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const filePicker = document.createElement('input');
filePicker.type = 'file';
filePicker.accept = '.osyp';
filePicker.hidden = true;
filePicker.onchange = async () => {
  const file = filePicker.files?.[0];
  filePicker.value = '';
  if (!file) return;
  try {
    await openFile(file);
  } catch (error) {
    showDialog(s.ui.loadTitle, s.picker.openFailed(file.name, describeLoadError(error)));
  }
};
document.body.append(filePicker);

function help() {
  // The catalog rows carry the shared pairs; three rows exist only here and
  // have no key yet (Zamiana, pauza, eksport) — they stay literals.
  const rows: [string, string][] = [];
  const all = s.shortcuts.rows;
  for (let n = 0; n < all.length; n++) {
    rows.push([all[n][0], all[n][1]]);
    if (n === 4) rows.push(s.shortcuts.extraReplace);
    if (n === 6) rows.push(s.shortcuts.extraPause);
    if (n === 17) rows.push(s.shortcuts.extraExport);
  }
  const dl = document.createElement('dl');
  for (const [keys, does] of rows) {
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = keys;
    dd.textContent = does;
    dl.append(dt, dd);
  }
  showDialog(s.shortcuts.title, dl);
}
element('help').onclick = help;

// ---- Pinned inspector -----------------------------------------------------
var inspector: ReturnType<typeof initInspector> | undefined;
inspector = initInspector(element('inspector'), element('ins-marker'), document.getElementById('ins-leader') as unknown as SVGSVGElement, {
  dims: () => [world.width, world.height],
  sample: (x, y) => (workerMode ? (pinKey === x + ',' + y ? pinSample : null) : sampleCell(world, x, y)),
  toStage: (x, y) => [camera.x + x * camera.scale, camera.y + y * camera.scale],
  stageSize: () => [...stageSize()] as [number, number],
  retrim: (x, y, change) => {
    edit({ type: 'component', x, y, ...change });
    changedSinceAutosave = true;
    dirty = true;
    inspector!.read();
  },
  phone,
});
// On the phone the probe chip pins the last touched cell.
element('probe-chip').onclick = () => { if (pointer.visible) inspector!.pin(pointer.x, pointer.y); };

// ---- Simulation settings ---------------------------------------------------
// Chamber settings change through a session command; the temperature unit is
// this person's preference, kept in the browser.
try { setTemperatureUnit((localStorage.getItem('osyp.unit') ?? 'C') as TemperatureUnit); } catch { /* no storage */ }
function applySettings(change: Partial<SimSettings>) {
  edit({ type: 'settings', settings: change });
  changedSinceAutosave = true;
  dirty = true;
  settingsPanel.sync();
  syncTime();
}
const settingsLock = () => shared && !shared.isHost ? nameOf(shared.host) : null;
const settingsPanel = initSettingsPanel(element('settings'), {
  current: () => world.settings,
  apply: applySettings,
  unit: temperatureUnit,
  setUnit: unit => {
    setTemperatureUnit(unit);
    try { localStorage.setItem('osyp.unit', unit); } catch { /* no storage */ }
    saveAccount();
    // Everything that prints a temperature follows the new unit.
    chooseView(view);
    renderPanel();
    readProbe();
  },
  lockedBy: settingsLock,
});

// ---- Time controls in the top bar: tempo and the simulated clock ----------
// The tempo is a chamber setting, so it goes through the same command as the
// settings panel and, in a shared chamber, only the host changes it. Below
// 1100 px the bar shows just the current speed, and a click moves to the next.
const tempoBox = element('tempo');
const clock = element('clock');
const narrowBar = matchMedia('(max-width: 1100px)');
function renderTempo() {
  tempoBox.replaceChildren(...TEMPO().map(([value, label, hint]) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'radio');
    btn.dataset.tempo = String(value);
    btn.dataset.key = '< >';
    btn.dataset.hint = s.ui.tempoTip(label, hint);
    btn.textContent = label;
    btn.onclick = () => {
      const current = world.settings.tempo;
      // In the narrow bar only the current speed shows: it steps up, then wraps.
      setTempo(narrowBar.matches && value === current ? (current === 4 ? .25 : shiftTempo(current, 1)) : value);
    };
    return btn;
  }));
  clock.dataset.tip = s.ui.simTime;
  shownTempo = NaN;
  syncTime();
}
function setTempo(value: number) {
  if (settingsLock() || value === world.settings.tempo) return;
  applySettings({ tempo: value });
}
let shownTempo = NaN, shownLock: string | null = null, shownTick = -1;
function syncTime() {
  const tempo = world.settings.tempo, lock = settingsLock();
  if (tempo !== shownTempo || lock !== shownLock) {
    shownTempo = tempo;
    shownLock = lock;
    for (const btn of tempoBox.querySelectorAll<HTMLButtonElement>('button')) {
      btn.setAttribute('aria-checked', String(Number(btn.dataset.tempo) === tempo));
      btn.setAttribute('aria-disabled', String(!!lock));
      btn.dataset.tip = lock ? s.ui.tempoHost(lock) : btn.dataset.hint;
    }
  }
  // The clock reads the host's tick in worker mode; the mirror never steps.
  const tick = workerMode ? simTick : world.tick;
  if (tick !== shownTick) {
    shownTick = tick;
    clock.textContent = clockText(tick);
  }
}
// Tempo guard: when the machine cannot keep 2× or 4×, step down and say so.
let stepsInWindow = 0, windowStart = performance.now(), slowWindows = 0;
function checkTempo(now: number) {
  const span = now - windowStart;
  if (span < 1000) return;
  const tempo = world.settings.tempo;
  const target = STEP_HZ * tempo * span / 1000;
  const running = !paused && !simBlocked() && document.visibilityState === 'visible' && (!shared || shared.isHost);
  slowWindows = running && tempo >= 2 && stepsInWindow < target * .8 ? slowWindows + 1 : 0;
  if (slowWindows >= 2) {
    slowWindows = 0;
    const lower = tempo / 2;
    edit({ type: 'settings', settings: { tempo: lower } });
    settingsPanel.sync();
    syncTime();
    toast(s.ui.tempoDrop(tempo, lower), { icon: 'warn', timeout: 9000 });
  }
  stepsInWindow = 0;
  windowStart = now;
}

// ---- Saves: library, autosave, restore -----------------------------------
// The store opens asynchronously; until then (and where the frame has no
// browser storage at all) saving to the library falls back to memory.
let store: SaveStore | null = null;
// Set by every applied edit or simulated step, cleared by each autosave.
let changedSinceAutosave = false;
// The chamber is a library record nobody has edited since.
let inLibrary = false;
const confirmDialog = element<HTMLDialogElement>('confirm');
function confirmAction(title: string, text: string, action: string) {
  confirmDialog.querySelector('h3')!.textContent = title;
  confirmDialog.querySelector('p')!.textContent = text;
  const ok = confirmDialog.querySelector<HTMLButtonElement>('[data-confirm=ok]')!;
  ok.textContent = action;
  return new Promise<boolean>(resolve => {
    const finish = (answer: boolean) => { confirmDialog.close(); resolve(answer); };
    ok.onclick = () => finish(true);
    confirmDialog.querySelector<HTMLButtonElement>('[data-confirm=cancel]')!.onclick = () => finish(false);
    confirmDialog.onclose = () => resolve(false);
    confirmDialog.showModal();
    confirmDialog.querySelector<HTMLButtonElement>('[data-confirm=cancel]')!.focus();
  });
}
function chamberTitle() {
  return 'scene' in origin ? sceneTitle(origin.scene) : origin.file.replace(/\.osyp$/i, '');
}
const nameStamp = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function thumbnail(): Promise<Blob | null> {
  const small = document.createElement('canvas');
  small.width = 192;
  small.height = 108;
  const ctx = small.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(frameMirror(), 0, 0, small.width, small.height);
  return new Promise(resolve => small.toBlob(resolve, 'image/png'));
}
async function recordOf(kind: SaveKind, id: string, name: string): Promise<SaveRecord> {
  session.flush();
  // In worker mode the live chamber is the host's; encodeWorld runs there.
  const data = link ? await link.encode() : await deflate(packWorld(world));
  const now = Date.now();
  return {
    id, kind, name, created: now, updated: now, thumbnail: await thumbnail(),
    width: world.width, height: world.height, version: 2, bytes: data.length,
    origin: chamberTitle(), mode: 'solo', players: 1, data,
  };
}
async function saveCurrent() {
  if (!store) throw new Error('magazyn zapisów jeszcze się otwiera');
  const record = await recordOf('save', newId(), `${chamberTitle()} · ${nameStamp.format(new Date())}`);
  await store.put(record);
  inLibrary = true;
  return record;
}
async function saveToLibrary() {
  try {
    const record = await saveCurrent();
    toast(s.ui.saved(record.name), { icon: 'disk', action: { label: s.ui.openLibrary, run: () => void library.open() } });
  } catch (error) {
    toast(isQuotaError(error) ? library.quota : s.library.saveFailed((error as Error).message),
      { icon: 'warn', action: { label: s.ui.openLibrary, run: () => void library.open() }, timeout: 10000 });
  }
}
// Validate on a scratch World first: a broken record never touches the chamber.
async function openSnapshot(data: Uint8Array, next: Origin) {
  if (!hostOnly('import', s.room.actions.library)) return;
  const bytes = await inflate(data);
  unpackWorld(bytes);
  pushUndo();
  restore(bytes);
  setOrigin('file' in next ? { file: next.file, bytes } : next);
  void shared?.resyncAll();
}
const library = initLibrary(element<HTMLDialogElement>('library'), {
  store: () => store,
  saveCurrent,
  open: async record => {
    await openSnapshot(record.data, { file: record.name, bytes: new Uint8Array() });
    inLibrary = true;
  },
  exportRecord: record => download(new Blob([new Uint8Array(record.data)], { type: 'application/octet-stream' }),
    record.name.replace(/[\\/:*?"<>|]+/g, '-').trim() + '.osyp'),
  importFile: openFile,
  confirm: confirmAction,
  phone,
  useStamp: async record => {
    const region = await inflate(record.data);
    regionSize(region);
    if (tool !== 'select' && !toolInfo(tool).brush) chooseTool('draw');
    startPaste(region);
  },
  instance: (): InstanceLibrary | null => {
    const r = stellarr;
    if (!r || !instanceAvailable(r)) return null;
    return {
      async save() {
        session.flush();
        // In worker mode the live chamber is the host's; encodeWorld runs there.
        const data = link ? await link.encode() : await deflate(packWorld(world));
        const name = instanceName(chamberTitle(), r.context.me.name);
        await saveToInstance(r, data, name);
        inLibrary = true;
        return name;
      },
      list: () => listInstance(r),
      async open(save) {
        const bytes = await instanceBytes(r, save.id);
        await openSnapshot(bytes, { file: save.name, bytes: new Uint8Array() });
        inLibrary = true;
      },
      async remove(save) { await removeInstance(r, save.id); },
      canRemove: save => save.author === r.context.me.id || hostId === r.context.me.id,
      canSave: () => hostId === r.context.me.id,
    };
  },
});
let autosaving = false;
async function autosave() {
  if (!store?.durable || autosaving || !changedSinceAutosave || pointer.id !== -1 || (shared && !shared.isHost)) return;
  autosaving = true;
  changedSinceAutosave = false;
  try {
    const record = await recordOf('autosave', AUTOSAVE_ID, chamberTitle());
    record.source = 'scene' in origin ? 'scene:' + origin.scene : 'file';
    record.inLibrary = inLibrary;
    await store.put(record);
  } catch {
    // Out of space or a closing page: the next tick tries again.
    changedSinceAutosave = true;
  } finally {
    autosaving = false;
  }
}
setInterval(() => void autosave(), 10_000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') void autosave(); });
addEventListener('pagehide', () => void autosave());
const restoreDialog = element<HTMLDialogElement>('restore');
async function offerRestore() {
  const saved = await store?.get(AUTOSAVE_ID);
  if (!saved || Date.now() - saved.updated > 14 * 86_400_000) return;
  const image = restoreDialog.querySelector('img')!;
  const url = saved.thumbnail ? URL.createObjectURL(saved.thumbnail) : '';
  image.src = url;
  image.hidden = !url;
  restoreDialog.querySelector('h3')!.textContent = saved.inLibrary ? s.ui.restoreSession : s.ui.restoreUnsaved;
  restoreDialog.querySelector('p')!.textContent = `${saved.origin} · ostatnia zmiana ${sinceSaved(saved.updated)}.` +
    (saved.inLibrary ? '' : s.ui.restoreNotSaved);
  const scene = saved.source?.startsWith('scene:') ? saved.source.slice(6) as Scene : null;
  restoreDialog.querySelector<HTMLButtonElement>('[data-restore=fresh]')!.onclick = () => restoreDialog.close();
  restoreDialog.querySelector<HTMLButtonElement>('[data-restore=restore]')!.onclick = async () => {
    restoreDialog.close();
    try {
      await openSnapshot(saved.data, scene ? { scene } : { file: saved.origin, bytes: new Uint8Array() });
      inLibrary = !!saved.inLibrary;
      changedSinceAutosave = false;
    } catch (error) {
      showDialog(s.ui.restoreTitle, `${describeLoadError(error)}${s.ui.restoreKept}`);
    }
  };
  restoreDialog.onclose = () => { if (url) URL.revokeObjectURL(url); };
  restoreDialog.showModal();
  restoreDialog.querySelector<HTMLButtonElement>('[data-restore=restore]')!.focus();
}
void openSaveStore().then(opened => {
  store = opened;
  // Inside Stellarr the main menu offers "Kontynuuj" instead of a prompt.
  return framed() ? undefined : offerRestore();
});
// A .osyp file dropped on the board opens like an import.
stage.addEventListener('dragover', e => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  stage.classList.add('stage-drop');
});
stage.addEventListener('dragleave', () => stage.classList.remove('stage-drop'));
stage.addEventListener('drop', e => {
  stage.classList.remove('stage-drop');
  const file = e.dataTransfer?.files[0];
  if (!file) return;
  e.preventDefault();
  openFile(file).catch(error => showDialog(s.ui.loadTitle, s.picker.openFailed(file.name, describeLoadError(error))));
});

// ---- Undo ---------------------------------------------------------------
// While a stroke runs the newest entry stays raw, so taking it back (or a
// pinch that started as one) is instant; older entries are deflated in the
// background, about 350 KiB each instead of 5.5 MiB.
// Each entry also keeps the chamber's origin, so Undo puts the title back.
interface UndoEntry { raw: Uint8Array | null; packed: Uint8Array | null; packing: boolean; origin: Origin }
const undoRing: UndoEntry[] = [];
const redoRing: UndoEntry[] = [];
function entry(raw: Uint8Array): UndoEntry {
  return { raw, packed: null, packing: false, origin };
}
function squeezeOlder(ring: UndoEntry[], keepNewest = true) {
  for (let n = 0; n < ring.length - (keepNewest ? 1 : 0); n++) {
    const e = ring[n];
    if (!e.raw || e.packing) continue;
    e.packing = true;
    deflate(e.raw).then(packed => { e.packed = packed; e.raw = null; }, () => { e.packing = false; });
  }
}
// 600 ms after the last edit, with no stroke running, the newest entry is
// deflated too: 16 entries of "section" take under 6 MiB.
let settleTimer = 0;
function settleHistory() {
  clearTimeout(settleTimer);
  settleTimer = window.setTimeout(() => {
    if (pointer.id !== -1) return settleHistory();
    squeezeOlder(undoRing, false);
    squeezeOlder(redoRing, false);
  }, 600);
}
async function bytesOf(e: UndoEntry) {
  return e.raw ?? await inflate(e.packed!);
}
function restore(bytes: Uint8Array) {
  session.submit({ type: 'load', snapshot: bytes });
  session.flush();
  adopt(session.world);
  // The host loads the very same bytes; undo/redo order it after its pack.
  link?.send({ type: 'load', snapshot: bytes });
}
function syncHistory() {
  element<HTMLButtonElement>('undo').disabled = !undoRing.length;
  element<HTMLButtonElement>('redo').disabled = !redoRing.length;
}
function pushUndo() {
  // Linked chambers keep no history: a taken-back stroke would restore
  // particles that already crossed to a neighbour, doubling them.
  if (edges) return;
  // Bank the chamber as it is now, including edits still in the queue.
  session.flush();
  redoRing.length = 0;
  if (link) {
    // The host packs before any command that follows travels (its queue is
    // ordered), so the entry is the pre-edit state; the ring takes it when
    // the bytes answer. A mode switch in between drops the stale pack.
    const host = link;
    void host.pack().then(b => {
      if (link !== host) return;
      undoRing.push(entry(b));
      if (undoRing.length > 16) undoRing.shift();
      squeezeOlder(undoRing);
      syncHistory();
      settleHistory();
    }, () => { /* the host is gone: no entry to bank */ });
    syncHistory();
    return;
  }
  undoRing.push(entry(packWorld(world)));
  if (undoRing.length > 16) undoRing.shift();
  squeezeOlder(undoRing);
  syncHistory();
  settleHistory();
}
// Undo and redo may wait for an inflate; a held Ctrl + Z must not let two of
// them interleave, so they run one after another on a single chain.
let historyChain: Promise<void> = Promise.resolve();
function queueHistory(task: () => Promise<void>) {
  historyChain = historyChain.then(task, task);
  return historyChain;
}
const undo = () => queueHistory(async () => {
  if (shared) { toast(s.room.noUndoShared, { icon: 'undo', timeout: 4500 }); return; }
  if (edges) { toast(s.room.noUndoLinked, { icon: 'undo', timeout: 5500 }); return; }
  const previous = undoRing.pop();
  if (!previous) return;
  session.flush();
  // Bank the state restore is about to replace — from the host, and packed
  // before the load command travels, so the redo entry is exact.
  const redoPack = link ? link.pack() : Promise.resolve(packWorld(world));
  restore(await bytesOf(previous));
  redoRing.push(entry(await redoPack));
  squeezeOlder(redoRing);
  setOrigin(previous.origin);
  syncHistory();
  settleHistory();
});
const redo = () => queueHistory(async () => {
  if (shared || edges) return;
  const next = redoRing.pop();
  if (!next) return;
  session.flush();
  const undoPack = link ? link.pack() : Promise.resolve(packWorld(world));
  restore(await bytesOf(next));
  undoRing.push(entry(await undoPack));
  squeezeOlder(undoRing);
  setOrigin(next.origin);
  syncHistory();
  settleHistory();
});
element('undo').onclick = undo;
element('redo').onclick = redo;

// ---- Cursor and probe -----------------------------------------------------
const probeTip = element('probe-tip');
function updateCursor() {
  if (!world) return;
  const c = element('cursor');
  const brushy = toolInfo(tool).brush && !pasting;
  c.hidden = !pointer.visible || !brushy;
  c.classList.toggle('square', brushShape === 'square');
  c.classList.toggle('triangle', brushShape === 'triangle');
  const [rx, ry] = shapeRadii(radius, brushShape);
  c.style.left = (pointer.x + .5) * 100 / world.width + '%';
  c.style.top = (pointer.y + .5) * 100 / world.height + '%';
  c.style.width = (rx * 2 + 1) * 100 / world.width + '%';
  c.style.height = (ry * 2 + 1) * 100 / world.height + '%';
  placeStampGhost();
  placeProbeTip();
}
// The tip follows a mouse cursor; touch has the status line and the inspector.
// The tip beside the cursor shows only while the left Ctrl is held; the
// status bar keeps its reading either way.
let ctrlLeft = false;
function setCtrlLeft(down: boolean) {
  if (ctrlLeft === down) return;
  ctrlLeft = down;
  placeProbeTip();
  readProbe();
}
addEventListener('keydown', e => { if (e.code === 'ControlLeft') setCtrlLeft(true); });
addEventListener('keyup', e => { if (e.code === 'ControlLeft') setCtrlLeft(false); });
// After Alt+Tab the keyup never comes, so forget the key when focus leaves.
addEventListener('blur', () => setCtrlLeft(false));
document.addEventListener('visibilitychange', () => setCtrlLeft(false));
function placeProbeTip() {
  probeTip.hidden = !(pointer.visible && pointer.mouse && pointer.id === -1 && ctrlLeft);
  if (probeTip.hidden || !world) return;
  const [w] = stageSize();
  const x = camera.x + (pointer.x + .5) * camera.scale, y = camera.y + (pointer.y + .5) * camera.scale;
  const gap = (radius + 2) * camera.scale;
  const left = x + gap + 230 < w;
  probeTip.style.left = (left ? x + gap : x - gap) + 'px';
  probeTip.style.top = y + 'px';
  probeTip.style.transform = left ? 'translateY(-50%)' : 'translate(-100%, -50%)';
}
function readProbe() {
  // Keep the host's watched positions in step with the cursor and the pin.
  syncWatch();
  if (!pointer.visible) {
    element('probe').textContent = '';
    element('probe-chip').textContent = '';
    return;
  }
  // In worker mode the watch cache answers for the cursor cell, valid only
  // while it was sent for that very cell; before the first answer the last
  // line stays up rather than flash a stale world's reading.
  const key = pointer.x + ',' + pointer.y;
  const sample = workerMode ? (probeKey === key ? probeSample : null) : sampleCell(world, pointer.x, pointer.y);
  if (!sample) return;
  const r = probe(sample, view);
  element('probe').textContent = probeLine(r, pointer.x, pointer.y);
  element('probe-chip').textContent = r.name + ' · ' + r.value;
  if (!probeTip.hidden) {
    (probeTip.children[0] as HTMLElement).style.background = swatch(r.kind);
    probeTip.children[1].textContent = r.name + (r.detail ? ' · ' + r.detail : '');
    probeTip.children[2].textContent = r.value;
    probeTip.children[3].textContent = 'x ' + pointer.x + ' · y ' + pointer.y;
  }
  // In the heat view the legend marks where the probed temperature sits.
  const marker = legend.querySelector<HTMLElement>('.marker');
  if (marker && view === 'heat') {
    const t = sample.kind ? sample.temp : sample.heat;
    marker.hidden = false;
    marker.style.left = heatIndex(t) / 2.55 + '%';
    marker.firstElementChild!.textContent = formatTemperature(Math.round(t));
  }
}

// ---- Wheel ----------------------------------------------------------------
// Wheel changes the radius over the chamber; Ctrl + wheel (and a touchpad
// pinch, which browsers report as Ctrl + wheel) zooms at the cursor; Shift +
// wheel pans sideways. The listener sits on the stage so the letterbox never
// lets the page itself zoom.
stage.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) {
    const [x, y] = stagePoint(e);
    const delta = Math.max(-50, Math.min(50, e.deltaY * (e.deltaMode ? 25 : 1)));
    setView(zoomAt(camera, Math.exp(-delta * 0.01), x, y, minScale()));
  } else if (e.shiftKey) {
    setView(pan(camera, -(e.deltaY || e.deltaX), 0));
  } else if (e.target === canvas) {
    changeRadius(radius - Math.sign(e.deltaY));
  }
}, {passive:false});

// ---- Painting ---------------------------------------------------------------
// The UI never edits the world directly: it submits commands that the session
// applies right before the next step (and every frame while paused).
function engineTool(): Tool {
  return tool === 'line' || tool === 'picker' || tool === 'select' || tool === 'rect' || tool === 'text' || tool === 'decor' ? 'draw' : tool;
}
// Zamiana with a picked target limits drawing to that material.
const replaceWith = (): Material | undefined => replaceOn && replaceTarget && toolInfo(tool).replace ? replaceTarget : undefined;
function paint(x: number, y: number) {
  lastPaint = { x, y };
  if (tool === 'decor') {
    edit({ type: 'decor', x, y, radius, shape: brushShape, color: pointer.erase ? 0 : decorColor });
  } else if (tool === 'fill' && !pointer.erase) {
    const target = replaceWith();
    if (target === undefined) { edit({ type: 'fill', x, y, material }); return; }
    // Zamiana fires the fill only on the target material. In worker mode the
    // kind under the cursor is the host's answer: the watch cache when it is
    // for this very cell, otherwise one sample asked for right now.
    if (link) {
      const key = x + ',' + y;
      if (probeKey === key && probeSample) {
        if (probeSample.kind === target) edit({ type: 'fill', x, y, material });
        return;
      }
      void link.probe(x, y).then(sample => {
        if (sample && sample.kind === target) edit({ type: 'fill', x, y, material });
      }, () => { /* the host is gone; its onError reloads */ });
      return;
    }
    if (world.kind[y * world.width + x] === target) edit({ type: 'fill', x, y, material });
  } else {
    edit({ type: 'brush', x, y, radius, tool: engineTool(), erase: pointer.erase, material, dx: pointer.dx, dy: pointer.dy,
      shape: brushShape, strength: STRENGTHS[strength], replace: replaceWith() });
  }
  dirty = true;
}
// Continuous Bresenham segment, stamped with the active brush cell by cell.
function drawLine(x0: number, y0: number, x1: number, y1: number) {
  lastPaint = { x: x1, y: y1 };
  edit({ type: 'line', x0, y0, x1, y1, radius, tool: engineTool(), erase: pointer.erase, material, dx: pointer.dx, dy: pointer.dy,
    shape: brushShape, strength: STRENGTHS[strength], replace: replaceWith() });
  dirty = true;
}
// A non-invasive rubber band the view strokes over the chamber while a line
// is aimed. It never touches the simulated world.
function strokeLinePreview() {
  const anchor = lineAnchor;
  if (!anchor || pointer.id === -1) { renderer.setRubberBand(null); return; }
  const from = anchor.x === pointer.x && anchor.y === pointer.y && lastPaint ? lastPaint : anchor;
  renderer.setRubberBand({ x0: from.x + .5, y0: from.y + .5, x1: pointer.x + .5, y1: pointer.y + .5, radius, erase: pointer.erase });
}
// The cell under a stage-relative CSS position. #sheet carries the camera as
// translate(x, y) over a box of world.width*scale, so this is locate's old
// canvas-rect division with the rect folded into the camera — and one rect
// read per frame (the input pump's) instead of one per pointer event.
function cellAt(x: number, y: number): [number, number] {
  return [bounded((x - camera.x) / camera.scale, world.width - 1), bounded((y - camera.y) / camera.scale, world.height - 1)];
}
function moveTo(p: StagePointer, stroke: boolean) {
  const [x, y] = cellAt(p.x, p.y);
  pointer.dx = x - pointer.x; pointer.dy = y - pointer.y;
  if (stroke && lineAnchor) {
    dirty = true;
  } else if (stroke && !(tool === 'fill' && !pointer.erase) && tool !== 'picker') {
    const steps = Math.ceil(Math.hypot(pointer.dx, pointer.dy) / Math.max(1, radius * .6));
    for (let n = 1; n <= steps; n++) {
      paint(Math.round(pointer.x + pointer.dx * n / steps), Math.round(pointer.y + pointer.dy * n / steps));
    }
  }
  pointer.x = x; pointer.y = y; pointer.visible = true;
  pointer.mouse = p.type === POINTER_MOUSE;
  updateCursor();
}
function pickUnderPointer() {
  const pick = (k: Material) => {
    // With Zamiana on, the pipette picks what to replace, not what to paint.
    if (replaceOn) {
      if (k) { replaceTarget = k; syncOptions(); }
      return;
    }
    if (families.some(f => f.items.includes(k))) chooseMaterial(k);
  };
  if (link) {
    // The cell under the cursor lives on the host; one sample answers.
    void link.probe(pointer.x, pointer.y).then(sample => { if (sample) pick(sample.kind); }, () => { /* the host is gone */ });
    return;
  }
  pick(world.kind[pointer.y * world.width + pointer.x] as Material);
}

// ---- Rectangles, selection and stamps ----------------------------------------
// Rectangle and Zaznacz drag a box on the board. A selection can be copied,
// cut, deleted or kept as a stamp; Ctrl+V puts the copied region on the
// cursor as a translucent ghost (R turns it, Shift+R mirrors it) and a click
// places it through a "paste" command, so Undo takes it back.
interface Box { x: number, y: number, w: number, h: number }
let dragBox: { x0: number, y0: number, erase: boolean, square: boolean } | null = null;
let selection: Box | null = null;
let clip: Uint8Array | null = null;
let pasting: { region: Uint8Array, width: number, height: number, rotation: number, flip: boolean, url: string } | null = null;
const marquee = element('marquee');
const ghost = element<HTMLImageElement>('stamp-ghost');
function boxBetween(x0: number, y0: number, x1: number, y1: number, square: boolean): Box {
  let w = Math.abs(x1 - x0) + 1, h = Math.abs(y1 - y0) + 1;
  if (square) w = h = Math.max(w, h);
  let x = x1 >= x0 ? x0 : x0 - w + 1, y = y1 >= y0 ? y0 : y0 - h + 1;
  x = Math.max(0, x); y = Math.max(0, y);
  return { x, y, w: Math.min(w, world.width - x), h: Math.min(h, world.height - y) };
}
function showBox(box: Box | null, kind: 'rect' | 'erase' | 'selection' = 'rect') {
  marquee.hidden = !box;
  if (!box) return;
  marquee.className = 'marquee ' + (kind === 'rect' ? '' : kind);
  marquee.style.left = box.x * 100 / world.width + '%';
  marquee.style.top = box.y * 100 / world.height + '%';
  marquee.style.width = box.w * 100 / world.width + '%';
  marquee.style.height = box.h * 100 / world.height + '%';
}
function clearSelection() {
  selection = null;
  if (!dragBox) showBox(null);
  syncSelectionBar();
}
function syncSelectionBar() {
  element('select-size').textContent = selection ? s.ui.selectSize(selection.w, selection.h) : s.ui.dragToSelect;
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-sel]')) {
    const off = b.dataset.sel === 'paste' ? !clip : !selection;
    b.setAttribute('aria-disabled', String(off));
  }
  if (pasting) {
    const [w, h] = pasting.rotation % 2 ? [pasting.height, pasting.width] : [pasting.width, pasting.height];
    element('paste-size').textContent = s.ui.stampSize(w, h);
  }
}
function finishBox() {
  const drag = dragBox!;
  dragBox = null;
  const box = boxBetween(drag.x0, drag.y0, pointer.x, pointer.y, drag.square);
  if (tool === 'rect') {
    showBox(null);
    pushUndo();
    edit({ type: 'rect', x0: box.x, y0: box.y, x1: box.x + box.w - 1, y1: box.y + box.h - 1,
      erase: drag.erase, material, filled: rectFilled, replace: drag.erase ? undefined : replaceWith() });
    dirty = true;
  } else {
    selection = box;
    showBox(box, 'selection');
    syncSelectionBar();
  }
}
// The region as the live chamber holds it: in worker mode that is the host's
// (the page's mirror is never stepped), asked in order with the edits sent
// before it; otherwise the page's own world, synchronously.
function regionOf(box: Box): Uint8Array | Promise<Uint8Array> {
  session.flush();
  return link ? link.packRegion(box.x, box.y, box.w, box.h) : packRegion(world, box.x, box.y, box.w, box.h);
}
async function copySelection(cut = false) {
  // The box is taken now: the selection can be cleared (Esc) while the host
  // answers, and the copy, the erase and the toast all belong to this box.
  const box = selection && { ...selection };
  if (!box) return;
  let region: Uint8Array;
  try {
    region = await regionOf(box);
  } catch {
    toast(s.ui.hostLost, { icon: 'warn', timeout: 9000 });
    return;
  }
  clip = region;
  if (cut) {
    // Only now that the copy is in hand does the cut erase.
    eraseSelection(box);
  }
  syncSelectionBar();
  toast(s.ui.copied(cut, box.w, box.h), { icon: cut ? 'cut' : 'copy', timeout: 3500 });
}
function eraseSelection(box: Box | null = selection) {
  if (!box) return;
  pushUndo();
  const { x, y, w, h } = box;
  edit({ type: 'rect', x0: x, y0: y, x1: x + w - 1, y1: y + h - 1, erase: true, material, filled: true });
  dirty = true;
}
// A stamp's look: the region pasted into a scratch World and rendered, with
// its empty cells see-through.
function renderRegion(region: Uint8Array, rotation: number, flip: boolean) {
  const { width, height } = regionSize(region);
  const [w, h] = rotation % 2 ? [height, width] : [width, height];
  const scratch = new World(w, h);
  pasteRegion(scratch, region, 0, 0, rotation, flip);
  const raster = new Raster(w, h);
  raster.paint(scratch, 'matter');
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const pixels = new ImageData(new Uint8ClampedArray(raster.bytes), w, h);
  for (let i = 0; i < w * h; i++) if (!scratch.kind[i]) pixels.data[i * 4 + 3] = 0;
  out.getContext('2d')!.putImageData(pixels, 0, 0);
  return out;
}
function startPaste(region: Uint8Array) {
  const { width, height } = regionSize(region);
  stopPaste();
  pasting = { region, width, height, rotation: 0, flip: false, url: '' };
  refreshGhost();
  syncOptions();
  updateCursor();
  canvas.focus({ preventScroll: true });
}
function stopPaste() {
  if (!pasting) return;
  pasting = null;
  ghost.hidden = true;
  syncOptions();
  updateCursor();
}
function refreshGhost() {
  if (!pasting) return;
  ghost.src = pasting.url = renderRegion(pasting.region, pasting.rotation, pasting.flip).toDataURL();
  syncSelectionBar();
  placeStampGhost();
}
function turnPaste(flip: boolean) {
  if (!pasting) return;
  if (flip) pasting.flip = !pasting.flip; else pasting.rotation = (pasting.rotation + 1) % 4;
  refreshGhost();
}
// The ghost is centred on the pointer cell.
function stampCorner(): [number, number] {
  const [w, h] = pasting!.rotation % 2 ? [pasting!.height, pasting!.width] : [pasting!.width, pasting!.height];
  return [pointer.x - (w >> 1), pointer.y - (h >> 1)];
}
function placeStampGhost() {
  ghost.hidden = !pasting || !pointer.visible;
  if (ghost.hidden || !world) return;
  const [w, h] = pasting!.rotation % 2 ? [pasting!.height, pasting!.width] : [pasting!.width, pasting!.height];
  const [x, y] = stampCorner();
  ghost.style.left = x * 100 / world.width + '%';
  ghost.style.top = y * 100 / world.height + '%';
  ghost.style.width = w * 100 / world.width + '%';
  ghost.style.height = h * 100 / world.height + '%';
}
function placeStamp() {
  if (!pasting) return;
  if (shared && !shared.isHost) {
    toast(s.room.stampsHost, { icon: 'stamp', timeout: 4000 });
    stopPaste();
    return;
  }
  const [x, y] = stampCorner();
  pushUndo();
  session.submit({ type: 'paste', region: pasting.region, x, y, rotation: pasting.rotation, flip: pasting.flip });
  session.flush();
  link?.send({ type: 'paste', region: pasting.region, x, y, rotation: pasting.rotation, flip: pasting.flip });
  dirty = true;
  stopPaste();
  void shared?.resyncAll();
}
async function keepAsStamp() {
  // Everything below awaits; Esc (or a new drag) meanwhile changes `selection`
  // and the library can close, so the box and the store are pinned up front.
  const box = selection && { ...selection }, saves = store;
  if (!box || !saves) return;
  let region: Uint8Array;
  try {
    region = await regionOf(box);
  } catch {
    toast(s.ui.hostLost, { icon: 'warn', timeout: 9000 });
    return;
  }
  const look = renderRegion(region, 0, false);
  const thumbnail = await new Promise<Blob | null>(resolve => look.toBlob(resolve, 'image/png'));
  const data = await deflate(region);
  const now = Date.now();
  const name = s.ui.stampSize(box.w, box.h);
  try {
    await saves.put({ id: newId(), kind: 'stamp', name, created: now, updated: now, thumbnail, width: box.w, height: box.h,
      version: 1, bytes: data.length, origin: chamberTitle(), mode: 'solo', players: 1, data });
    toast(s.ui.stampSaved(name), { icon: 'stamp', action: { label: s.ui.openStamps, run: () => void library.open('stamps') } });
  } catch (error) {
    toast(isQuotaError(error) ? library.quota : s.ui.stampSaveFailed((error as Error).message), { icon: 'warn' });
  }
}
const selectionActions: Record<string, () => void> = {
  copy: () => void copySelection(),
  cut: () => void copySelection(true),
  delete: () => eraseSelection(),
  stamp: () => void keepAsStamp(),
  paste: () => { if (clip) startPaste(clip); },
};
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-sel]')) {
  b.onclick = () => { if (b.getAttribute('aria-disabled') !== 'true') selectionActions[b.dataset.sel!](); };
}
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-paste]')) {
  b.onclick = () => (b.dataset.paste === 'cancel' ? stopPaste() : turnPaste(b.dataset.paste === 'flip'));
}

// ---- Labels and decoration -----------------------------------------------------
// Labels are notes pinned to cells (DOM over the board, scaled with --cell);
// decoration is paint on particles. Both change the chamber only through
// session commands, so Undo, saves and a shared chamber see them.
let labelSize = 1;
let editingLabel: Label | null = null;
const DECOR_HEXES = ['#f3f1e9', '#e3cd98', '#e8a46a', '#e07a6c', '#d9a6e0', '#8fb7e8', '#9fd39a', '#5a5b60'];
// RGBA in the engine's byte order, alpha 90 %.
const decorOf = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((230 << 24) | ((n & 255) << 16) | ((n >> 8 & 255) << 8) | (n >> 16 & 255)) >>> 0;
};
let decorColor = decorOf('#e3cd98');
// The swatch names come from s.ui.decorColors; rebuilt on a language switch.
function renderDecorColors() {
  const names = s.ui.decorColors;
  const box = element('decor-colors');
  box.replaceChildren(...DECOR_HEXES.map((hex, n) => {
    const name = names[n];
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-label', name);
    b.title = name;
    b.dataset.color = String(decorOf(hex));
    b.style.background = hex;
    b.onclick = () => { decorColor = decorOf(hex); syncOptions(); };
    return b;
  }));
}
renderDecorColors();
element<HTMLInputElement>('decor-custom').oninput = e => { decorColor = decorOf((e.target as HTMLInputElement).value); syncOptions(); };
const decorShow = element<HTMLInputElement>('decor-show');
try { decorShow.checked = localStorage.getItem('osyp.decor') !== 'hidden'; } catch { /* no storage */ }
// Decoration visibility lives in two rasterizers: the page's, presenting its
// own frames, and the host's, painting the worker's. Keep both in step.
function setDecor(v: boolean) {
  renderer.showDecor = v;
  link?.setDecorShow(v);
}
decorShow.onchange = () => {
  setDecor(decorShow.checked);
  try { localStorage.setItem('osyp.decor', decorShow.checked ? 'shown' : 'hidden'); } catch { /* no storage */ }
  saveAccount();
  dirty = true;
};
element('decor-clear').onclick = () => {
  pushUndo();
  edit({ type: 'decor-clear' });
  dirty = true;
  toast('Wyczyszczono dekoracje · Ctrl+Z przywraca', { icon: 'decor', timeout: 4000 });
};
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-label-size]')) {
  b.onclick = () => {
    labelSize = Number(b.dataset.labelSize);
    if (editingLabel) { editingLabel.size = labelSize as 0 | 1 | 2; labelEditor?.classList.remove('s0', 's1', 's2'); labelEditor?.classList.add('s' + labelSize); }
    syncOptions();
  };
}
const labelsBox = element('labels');
// With the text tool a click on a label (which sits over the canvas) edits it.
labelsBox.addEventListener('pointerdown', e => {
  const hit = (e.target as HTMLElement).closest<HTMLElement>('.board-label:not(.label-editor)');
  if (tool !== 'text' || !hit || e.button !== 0) return;
  e.preventDefault();
  const label = world.labels.find(l => l.id === Number(hit.dataset.id));
  if (label) editLabel(label);
});
let labelsSignature = '';
function renderLabels() {
  const signature = JSON.stringify(world.labels) + (editingLabel?.id ?? '');
  if (signature === labelsSignature) return;
  labelsSignature = signature;
  labelsBox.replaceChildren(...world.labels.filter(l => l.id !== editingLabel?.id).map(l => {
    const el = document.createElement('span');
    el.className = 'board-label s' + l.size;
    el.dataset.id = String(l.id);
    el.textContent = l.text;
    el.style.left = l.x * 100 / world.width + '%';
    el.style.top = (l.y + .5) * 100 / world.height + '%';
    return el;
  }));
  if (labelEditor) labelsBox.append(labelEditor);
}
let labelEditor: HTMLInputElement | null = null;
function editLabel(label: Label) {
  finishLabel(true);
  editingLabel = { ...label };
  labelSize = label.size;
  const input = labelEditor = document.createElement('input');
  input.className = 'label-editor board-label s' + label.size;
  input.value = label.text;
  input.maxLength = 120;
  input.setAttribute('aria-label', s.ui.labelAria);
  input.style.left = label.x * 100 / world.width + '%';
  input.style.top = (label.y + .5) * 100 / world.height + '%';
  input.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); finishLabel(true); }
    if (e.key === 'Escape') { e.preventDefault(); finishLabel(false); }
  };
  input.onblur = () => finishLabel(true);
  labelsSignature = '';
  renderLabels();
  syncOptions();
  requestAnimationFrame(() => { input.focus(); input.select(); });
}
function finishLabel(commit: boolean, remove = false) {
  if (!editingLabel || !labelEditor) return;
  const label = { ...editingLabel, text: remove ? '' : labelEditor.value };
  const before = world.labels.find(l => l.id === label.id);
  editingLabel = null;
  labelEditor = null;
  if (commit && (label.text.trim() !== (before?.text ?? '') || label.size !== before?.size) && (before || label.text.trim())) {
    pushUndo();
    edit({ type: 'label', label });
  }
  labelsSignature = '';
  renderLabels();
  syncOptions();
  canvas.focus({ preventScroll: true });
}
element('label-delete').onmousedown = e => e.preventDefault();
element('label-delete').onclick = () => finishLabel(true, true);

// Touch: a finger only starts painting after it moves ~6 px or lifts (a tap);
// holding still for 0.4 s picks the material under it (pipette). A second
// finger turns the touch into a pinch/pan gesture and takes back anything the
// first finger already painted. Mouse and pen paint immediately. The stage
// input pump below measures the slop and the stillness; pendingTouch is just
// the finger that has decided nothing yet, twoFinger the live gesture.
let pendingTouch = -1;
let strokeBanked = false;
let twoFinger: { start: Viewport, cx: number, cy: number } | null = null;
function beginStroke(lineMode: boolean) {
  if ((lineMode || tool === 'line') && tool !== 'decor' && !(tool === 'fill' && !pointer.erase)) {
    // The line lands on release; the live world stays untouched while aiming.
    lineAnchor = { x: pointer.x, y: pointer.y };
  } else {
    pushUndo();
    strokeBanked = true;
    paint(pointer.x, pointer.y);
  }
}
function cancelStroke() {
  pendingTouch = -1;
  if (strokeBanked) {
    // A running stroke keeps the newest entry raw (settleHistory waits for
    // it), so this is synchronous; the inflate path is only a safety net.
    const snapshot = undoRing.pop();
    if (snapshot?.raw) restore(snapshot.raw);
    else if (snapshot) queueHistory(async () => restore(await bytesOf(snapshot)));
    syncHistory();
  }
  strokeBanked = false;
  lineAnchor = null;
  if (dragBox) { dragBox = null; showBox(selection, 'selection'); }
  pointer.id = -1;
  pointer.erase = false;
}
// ---- The stage's hands ---------------------------------------------------
// All chamber pointers arrive through the zorzajs input pump: painting, the
// rectangle tool's drag, middle-button panning and the two-finger gesture,
// each frame with the browser's coalesced samples in between. The wheel keeps
// its own DOM listener (the chamber reads its shiftKey raw there), and label
// clicks belong to the labels layer, which the pump's UI gate lets through.
const hands = createStageInput(stage, {
  down(p) {
    if (twoFinger || pointer.id !== -1 || (p.button !== 0 && p.button !== 2)) return;
    canvas.focus({ preventScroll: true });
    moveTo(p, false);
    // Ctrl + click pins the inspector to this cell.
    if (p.button === 0 && (p.ctrl || p.meta) && !pasting) {
      inspector!.pin(pointer.x, pointer.y);
      return;
    }
    // A stamp on the cursor: click places it, right-click drops it.
    if (pasting) {
      if (p.button === 0) placeStamp(); else stopPaste();
      return;
    }
    // Pipette (the tool, or Alt + click with any tool) picks and never paints;
    // right-click still erases even while Pipeta is active.
    if (p.button === 0 && (p.alt || tool === 'picker')) {
      pickUnderPointer();
      return;
    }
    pointer.dx = pointer.dy = 0;
    pointer.id = p.id;
    pointer.erase = p.button === 2;
    updateCursor();
    if (tool === 'text') {
      // Editing an existing label belongs to the labels layer; what reaches
      // the chamber is a demand for a new one.
      pointer.id = -1;
      if (p.button !== 0) return;
      editLabel({ id: world.labels.reduce((m, l) => Math.max(m, l.id), 0) + 1, x: pointer.x, y: pointer.y, text: '', size: labelSize as 0 | 1 | 2 });
      return;
    }
    if (tool === 'rect' || tool === 'select') {
      if (tool === 'select') selection = null;
      dragBox = { x0: pointer.x, y0: pointer.y, erase: pointer.erase, square: p.shift };
      showBox(boxBetween(pointer.x, pointer.y, pointer.x, pointer.y, false), tool === 'select' ? 'selection' : pointer.erase ? 'erase' : 'rect');
      return;
    }
    // A finger waits for its verdict: 6 px becomes a stroke, 400 ms of
    // stillness the pipette, a quiet lift a single painted cell.
    if (p.type === POINTER_TOUCH) { pendingTouch = p.id; return; }
    beginStroke(p.shift);
  },
  move(p) {
    if (twoFinger) return;
    if (pendingTouch === p.id) return; // the verdict is still out
    if (dragBox && pointer.id === p.id) {
      moveTo(p, false);
      dragBox.square = p.shift;
      showBox(boxBetween(dragBox.x0, dragBox.y0, pointer.x, pointer.y, dragBox.square), tool === 'select' ? 'selection' : dragBox.erase ? 'erase' : 'rect');
      return;
    }
    if (pointer.id === -1 || pointer.id === p.id) moveTo(p, pointer.id === p.id);
  },
  sample(p) {
    // The path between two move records: paint along it while a stroke runs,
    // and let the rubber band follow the freshest sample while a line aims.
    if (twoFinger || pendingTouch !== -1) return;
    if (pointer.id === p.id || lineAnchor) moveTo(p, true);
  },
  up(p, cancelled) {
    if (cancelled) {
      if (pendingTouch === p.id) pendingTouch = -1;
      if (pointer.id === p.id) cancelStroke();
      return;
    }
    if (pointer.id !== p.id) return;
    if (pendingTouch !== -1) {
      // A tap: paint once where the finger touched.
      pendingTouch = -1;
      beginStroke(false);
    }
    strokeBanked = false;
    pointer.id = -1;
    if (dragBox) finishBox();
    if (lineAnchor) {
      // Commit on top of the live world: bank its current state, then stamp the
      // line. A Shift-click with no movement continues from the last painted cell.
      const anchor = lineAnchor;
      lineAnchor = null;
      pushUndo();
      const from = anchor.x === pointer.x && anchor.y === pointer.y && lastPaint ? lastPaint : anchor;
      drawLine(from.x, from.y, pointer.x, pointer.y);
      dirty = true;
    }
    pointer.erase = false;
    pointer.visible = p.type === POINTER_MOUSE && canvas.matches(':hover');
    updateCursor();
  },
  leave() {
    if (pointer.id === -1) { pointer.visible = false; updateCursor(); readProbe(); }
  },
  dragStart(p) {
    // 6 px of travel: the finger meant to paint, not to tap or to pick.
    if (pendingTouch !== p.id || pointer.id !== p.id) return;
    pendingTouch = -1;
    moveTo(p, false);
    beginStroke(false);
  },
  longPress(p) {
    if (pointer.id !== p.id) return; // the pipette only follows the live stroke
    pendingTouch = -1;
    pickUnderPointer();
    pointer.id = -1;
  },
  pinchStart(cx, cy) {
    cancelStroke();
    pendingTouch = -1;
    twoFinger = { start: camera, cx, cy };
  },
  pinchMove(cx, cy, scale) {
    if (twoFinger) setView(pinch(twoFinger.start, [twoFinger.cx, twoFinger.cy], 1, [cx, cy], scale, minScale()));
  },
  pinchEnd(moved, ms) {
    twoFinger = null;
    // A quick two-finger tap that barely moved is undo, as in drawing apps.
    if (!moved && ms < 250) undo();
  },
  pan(dx, dy) { setView(pan(camera, dx, dy)); },
});
canvas.onblur = () => { pointer.visible = false; updateCursor(); };
// Clicking a toolbar button with the mouse hands focus back to the chamber,
// so Space keeps pausing instead of pressing the button again.
document.addEventListener('click', e => {
  const btn = (e.target as HTMLElement).closest('.topbar button, .rail button, .options button, .zoom button');
  if (btn && e.detail > 0 && !komoraOpen) canvas.focus({preventScroll:true});
});

// ---- Keyboard ---------------------------------------------------------------
const toolKeys: Record<string, UiTool> = Object.fromEntries(TOOLS.map(t => [t.key.toLowerCase(), t.id]));
document.addEventListener('keydown', e => {
  const target = e.target as HTMLElement;
  if (e.key === 'Escape' && komoraOpen) { setKomora(false); komora.focus(); return; }
  if (e.key === 'Escape' && !toolMenu.hidden) { setToolMenu(false); moreButton.focus(); return; }
  if (e.key === 'Escape' && !modalOpen() && (pasting || selection)) {
    if (pasting) stopPaste(); else clearSelection();
    return;
  }
  if (e.key === 'Escape' && !modalOpen() && inspector!.pinned) { inspector!.unpin(); return; }
  const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName);
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !modalOpen() && !typing) {
    const key = e.key.toLowerCase();
    if (key === 'c' && e.shiftKey && selection) { e.preventDefault(); void keepAsStamp(); return; }
    if (key === 'c' && selection) { e.preventDefault(); copySelection(); return; }
    if (key === 'x' && selection) { e.preventDefault(); copySelection(true); return; }
    if (key === 'v' && clip) { e.preventDefault(); startPaste(clip); return; }
    if (key === 'z' || key === 'y') {
      e.preventDefault();
      if (key === 'y' || (key === 'z' && e.shiftKey)) redo(); else undo();
      return;
    }
    if (key === 's' && e.shiftKey) { e.preventDefault(); exportPyre(); return; }
    if (key === 's') { e.preventDefault(); void saveToLibrary(); return; }
    if (key === 'o') { e.preventDefault(); void library.open(); return; }
  }
  if (e.altKey && !e.ctrlKey && !e.metaKey && !modalOpen() && e.key.startsWith('Arrow')) {
    // Alt + arrows pan the view from the keyboard.
    e.preventDefault();
    const step = 80;
    setView(pan(camera, (Number(e.key === 'ArrowLeft') - Number(e.key === 'ArrowRight')) * step,
      (Number(e.key === 'ArrowUp') - Number(e.key === 'ArrowDown')) * step));
    return;
  }
  if (modalOpen() || komoraOpen || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)) return;
  if (target === canvas && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter'].includes(e.key)) {
    e.preventDefault();
    pointer.dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    pointer.dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    pointer.x = bounded(pointer.x + pointer.dx * (e.shiftKey ? 5 : 1), world.width - 1);
    pointer.y = bounded(pointer.y + pointer.dy * (e.shiftKey ? 5 : 1), world.height - 1);
    pointer.visible = true;
    pointer.mouse = false;
    updateCursor();
    if (e.key === 'Enter') { pushUndo(); paint(pointer.x, pointer.y); }
    return;
  }
  if (e.code === 'Space' && target.tagName !== 'BUTTON') { e.preventDefault(); if (!e.repeat) setPaused(!paused); }
  if (e.key === '.') singleStep();
  if (e.key === '<' || e.key === '>') setTempo(shiftTempo(world.settings.tempo, e.key === '>' ? 1 : -1));
  if (e.key === '[' || e.key === ']') changeRadius(radius + (e.key === ']' ? 1 : -1));
  if (e.key === '+' || e.key === '=') zoomBy(1.25);
  if (e.key === '-') zoomBy(0.8);
  if (e.key === '0') fitWhole();
  if (/^[1-7]$/.test(e.key)) chooseView(VIEWS[Number(e.key) - 1].id);
  if (e.key === '/') { e.preventDefault(); searchInput.focus(); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && selection) { e.preventDefault(); eraseSelection(); return; }
  if (e.key.toLowerCase() === 'r' && pasting) { turnPaste(e.shiftKey); return; }
  if (e.key.toLowerCase() === 'z') { toggleReplace(); return; }
  if (toolKeys[e.key.toLowerCase()]) { stopPaste(); chooseTool(toolKeys[e.key.toLowerCase()]); }
  if (e.key.toLowerCase() === 'q') chooseShape(SHAPES[(SHAPES.indexOf(brushShape) + 1) % SHAPES.length]);
  if (e.key === '?') help();
  if (e.key === '*') toggleFavoriteMaterial();
});

// ---- Start ------------------------------------------------------------------
paintIcons();
renderDockTools();
chooseTool('draw');
chooseShape('circle');
chooseView('matter');
switchScene('section');
renderPanel();
syncHistory();
renderTempo();
initTooltips();
new ResizeObserver(() => (viewMode === 'home' ? fitSheet() : viewMode === 'whole' ? fitWhole() : applyView())).observe(stage);

let previous = performance.now(), statsAt = previous, frames = 0, paintClock = previous, minimapAt = 0;
let gpuAlive = true;
// One presented frame. A lost device makes Zorza throw; say it once and let
// the rest of the loop (menus, minimap, room) live on until the reload.
function paintView() {
  if (!gpuAlive) return;
  try {
    if (workerMode) {
      if (lastFrame) {
        // A frame the host painted: present it and hand the buffer straight
        // back as the next spare, so the rotation keeps turning.
        const f = lastFrame;
        lastFrame = null;
        if (f.w === hostW && f.h === hostH && f.b.length === hostW * hostH * 4) {
          renderer.presentBytes(f.b, f.ov);
          gotHostFrame = true;
          link?.spare(f.b);
        } else {
          // Painted before a resize: it does not fit the canvas any more.
          // Drop it (no recycling) and give the host a buffer that fits, so
          // the rotation does not stall.
          link?.spare(new Uint8ClampedArray(hostW * hostH * 4));
        }
      } else if (!gotHostFrame) {
        // Boot, before the host's first frame: the mirror is exactly what
        // was handed over, so it presents truthfully for once.
        renderer.draw(world, view);
      }
      // Otherwise the last presented frame simply stays on the canvas.
    } else {
      renderer.draw(world, view);
    }
    dirty = false;
    strokeLinePreview();
  } catch (error) {
    gpuAlive = false;
    console.error('Pyre: the Zorza view stopped presenting.', error);
    toast(s.ui.gpuLost, { icon: 'warn' });
  }
}
function frame(now: number) {
  const elapsed = Math.min(100, now - previous);
  previous = now;
  // The stage's hands speak first: every pointer record and gesture of the
  // frame lands before the repainting tick, the command flush and the steps.
  hands.frame(now);
  // A lost device stops presenting silently; the player hears about it once.
  if (gpuAlive && renderer.lost) {
    gpuAlive = false;
    toast(s.ui.gpuLost, { icon: 'warn' });
  }
  // The host's pause always follows the page's state, modals and a hidden
  // tab included: a blocked simulation must not keep stepping behind them.
  syncHostPause();
  if (!simBlocked()) {
    if (pointer.id !== -1 && pendingTouch === -1 && !lineAnchor && !dragBox && tool !== 'picker' && (tool !== 'fill' || pointer.erase) && now - paintClock >= 35) {
      paint(pointer.x, pointer.y);
      paintClock = now;
    }
    // Queued commands land right before the next step, or at once in pause.
    if (session.flush()) { dirty = true; changedSinceAutosave = true; inLibrary = false; }
    renderLabels();
    // Linked edges set passages, blocked rows and the neighbours' ghost air
    // before any step runs.
    if (edges) edges.prepare(world, now);
    // A solo chamber may live on the worker host; shared and linked stay on
    // this thread, and the handover (host pack/unpack) bridges the two. The
    // check is central, so every mode path lands here without new call sites.
    if (workerMode !== hostWanted()) {
      if (hostWanted()) startHost(); else stopHost();
    }
    if (workerMode) {
      // The host steps; frames keep the page's paint, counters and clock
      // moving on their own.
    } else if (shared) {
      // The shared chamber advances in lockstep slots; the host's tempo sets
      // how fast frames come, guests just keep up.
      accumulator += elapsed;
      const slot = 1000 / (STEP_HZ * (shared.isHost ? world.settings.tempo : 1));
      let slots = 0;
      while (accumulator >= slot && slots < 8) {
        // A throw here would end the requestAnimationFrame loop for good.
        try { shared.tick(); } catch (error) { console.error('[pyre] shared tick failed', error); }
        accumulator -= slot; slots++;
      }
      if (accumulator > slot * 8) accumulator = 0;
      if (paused !== shared.paused || element('state').children[1].textContent !== (shared.paused && shared.pausedBy ? s.room.pausedBy(nameOf(shared.pausedBy)) : s.room.pausedPlain)) showPaused(shared.paused, shared.pausedBy);
    } else if (!paused) {
      accumulator += elapsed;
      // The chamber's tempo scales the step rate (40 steps/s at 1×).
      const stepMs = 1000 / (STEP_HZ * world.settings.tempo);
      while (accumulator >= stepMs) {
        world.step();
        accumulator -= stepMs;
        dirty = true;
        changedSinceAutosave = true;
        stepsInWindow++;
      }
    }
  }
  // Edge reports run even while a dialog or the Komora menu holds the
  // simulation: the neighbour must read that as a pause, not as silence.
  if (edges) {
    edges.report(world, paused || simBlocked(), now);
    updateEdgeSignals(now);
  }
  // The rubber band rides along every redraw: putImageData wipes the canvas,
  // so the overlay is stroked again right after each fresh frame.
  if (dirty) paintView();
  // The minimap copies the painted frame at most ten times a second; it never
  // renders the world a second time.
  if (!minimap.hidden && now - minimapAt >= 100) {
    copyMinimap();
    minimapAt = now;
  }
  frames++;
  checkTempo(now);
  if (now - statsAt >= 250) {
    element('particles').textContent = particles(workerMode ? simCount : world.count);
    element('fps').textContent = s.ui.fps(Math.round(frames * 1000 / (now - statsAt)));
    element('steps').textContent = s.ui.stepsPerSecond(STEP_HZ * world.settings.tempo);
    syncTime();
    readProbe();
    inspector!.read();
    // Edge states change with time (silence after 1.5 s), so the bars refresh
    // on the stats clock even when nothing else happens.
    if (edges) renderEdgeBars(now);
    frames = 0; statsAt = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- Room: modes, the shared chamber and presence ----------------------------
// Inside a Stellarr voice channel the room has one state, decided by the host
// through a command: the menu, or a round of a mode on a scene. Solo gives
// everyone their own chamber; the shared chamber runs one world in lockstep.
type Mode = 'solo' | 'shared' | 'linked';
interface RoomState { mode: 'menu' | Mode; scene: Scene; startedAt: number; round: number }
const INITIAL_ROOM: RoomState = { mode: 'menu', scene: 'section', startedAt: 0, round: 0 };
let room: StellarrSession | null = null;
let roomState: RoomState = { ...INITIAL_ROOM };
let people: Person[] = [];
let hostId = '';
let joinedRound = -1;
let menuMode: Mode = 'solo';
let pickingForMenu = false;
const presence = new Presence(element('presence'));
const myId = () => room?.context.me.id ?? '';
const nameOf = (id: string) => people.find(p => p.id === id)?.name ?? (id ? s.room.someone : '');
const voice = () => !!room && room.context.launchMode === 'voice';
const others = () => people.filter(p => p.connected && p.id !== myId()).length;

// The mode texts live in s.room[mode] as [label, short, long].
const MODES: Mode[] = ['solo', 'shared', 'linked'];
const modeText = (mode: Mode) => (s.room as unknown as Record<Mode, [string, string, string]>)[mode];
function modeBlocked(mode: Mode): string {
  if (mode === 'solo') return '';
  if (!voice()) return s.room.needVoice;
  if (!others()) return s.room.needPairShort;
  return '';
}

// Host-only actions: a guest proposes instead, the host decides.
const PROPOSALS = new Set(['reset', 'clear', 'import', 'scene']);
const proposalWhat = (action: string) => (s.room.actions as Record<string, string>)[action];
function hostOnly(action: string, what: string, scene?: Scene): boolean {
  if (!shared || shared.isHost) return true;
  room?.send('osyp:prop', { a: action, s: scene ?? null }, { to: shared.host });
  toast(s.room.proposed(what, nameOf(shared.host)), { icon: 'check', timeout: 5000 });
  return false;
}
function onProposal(data: { a?: string, s?: string | null }, from: string) {
  if (!shared?.isHost || !data?.a || !PROPOSALS.has(data.a)) return;
  const scene = scenes.some(x => x[0] === data.s) ? data.s as Scene : null;
  const what = data.a === 'scene' && scene ? `scena „${sceneTitle(scene)}”` : proposalWhat(data.a);
  toast(`${nameOf(from)} proponuje: ${what}`, {
    icon: 'check', timeout: 60000,
    action: {
      label: s.room.applyAll, run: () => {
        if (data.a === 'scene' && scene) startRound('shared', scene);
        else if (data.a === 'clear') startRound('shared', 'empty');
        else if (data.a === 'reset') startRound('shared', roomState.scene);
        else if (data.a === 'import') filePicker.click();
      },
    },
  });
}

// A new round of a mode on a scene: the room decides through the host.
function startRound(mode: Mode, scene: Scene) {
  if (!room || !voice()) {
    menuDialog.close();
    leaveShared();
    leaveLinked();
    pushUndo();
    switchScene(scene);
    return;
  }
  void room.commands.submit('start', { mode, scene }).catch(error => toast(s.room.startFailed((error as Error).message), { icon: 'warn' }));
}
// The scene picker's start: in the menu it starts a round; in a shared
// chamber the host restarts it for everyone (after a confirmation).
function startScene(id: Scene) {
  if (pickingForMenu) {
    pickingForMenu = false;
    startRound(menuMode, id);
    return;
  }
  if (shared) {
    if (!hostOnly('scene', s.room.actions.scene, id)) return;
    void confirmAction(s.room.changeScene, s.room.changeSceneBody(sceneTitle(id), people.filter(p => p.connected).map(p => p.name).join(', ')), s.room.changeSceneBtn)
      .then(ok => { if (ok) startRound('shared', id); });
    return;
  }
  pushUndo();
  switchScene(id);
}

function applyRoom(state: RoomState, first: boolean) {
  roomState = { ...INITIAL_ROOM, ...state };
  if (roomState.mode === 'menu') {
    leaveShared();
    leaveLinked();
    joinedRound = -1;
    openMenu();
    return;
  }
  // A round started while this person was here: everyone goes in. Arriving
  // into a running round shows it in the menu first ("Dołącz do gry").
  if (roomState.round === joinedRound) return renderMenu();
  if (first) { openMenu(); return; }
  enterRound();
}
function enterRound() {
  joinedRound = roomState.round;
  menuDialog.close();
  if (roomState.mode === 'shared') enterShared(roomState.scene);
  else if (roomState.mode === 'linked') {
    leaveShared();
    leaveLinked();
    pushUndo();
    switchScene(roomState.scene);
    enterLinked();
  } else {
    leaveShared();
    leaveLinked();
    pushUndo();
    switchScene(roomState.scene);
  }
}

// ---- The shared chamber itself
const SHARED_COMMANDS = new Set(['brush', 'line', 'fill', 'rect', 'decor', 'decor-clear', 'label', 'component', 'step']);
const sharedInfo = () => ({ width: world.width, height: world.height, labels: world.labels });
const sharedEngine = {
  apply: (command: Json, from: string) => {
    // Anything from the network is rebuilt by the validator first; every peer
    // reaches the same verdict, so a refused command is refused everywhere.
    const c = validateCommand(command, sharedInfo());
    if (!c) return;
    // Settings belong to the host; everything else any player may do.
    if (!SHARED_COMMANDS.has(c.type) && !(c.type === 'settings' && from === shared?.host)) return;
    session.submit(c);
    session.flush();
  },
  sanitize: (commands: Json[]) => sanitizeCommands(commands, sharedInfo()),
  step: () => world.step(),
  pack: async () => deflate(packWorld(world)),
  load: async (bytes: Uint8Array) => {
    const raw = await inflate(bytes);
    unpackWorld(raw);
    session.submit({ type: 'load', snapshot: raw });
    session.flush();
    adopt(session.world);
    setOrigin({ scene: roomState.scene });
  },
  hash: () => fnv1a(packWorld(world)),
  revision: SIM_REVISION,
};
let hostSnapshots: { at: number, bytes: Uint8Array }[] = [];
let snapshotTimer = 0;
function enterShared(scene: Scene) {
  leaveShared();
  leaveLinked();
  if (!room) return;
  const transport = { me: myId(), send: (kind: string, data: Json | Uint8Array, to?: string) => room!.send('osyp:' + kind, data as never, to ? { to } : undefined) };
  shared = new Lockstep(transport, sharedEngine);
  shared.onFrame = frame => {
    dirty = true;
    if (frame.c.some(c => (c as { type?: string })?.type === 'settings')) settingsPanel.sync();
  };
  shared.onSnapshot = () => {
    element('joining').hidden = true;
    element('joining').firstElementChild!.textContent = s.room.download;
    dirty = true;
    settingsPanel.sync();
  };
  // Another build of Pyre hosts the room: its chamber would drift apart from
  // ours on the first step, so say why we never join instead.
  shared.onMismatch = () => {
    const joining = element('joining');
    joining.hidden = false;
    joining.firstElementChild!.textContent = s.room.otherVersion;
    joining.lastElementChild!.textContent = s.room.otherVersionHint;
  };
  stopPaste();
  undoRing.length = redoRing.length = 0;
  syncHistory();
  if (hostId === myId()) switchScene(scene);
  else {
    const joining = element('joining');
    joining.hidden = false;
    joining.lastElementChild!.textContent = s.room.sharedWith(people.filter(p => p.connected && p.id !== myId()).map(p => p.name).join(', '));
  }
  shared.setHost(hostId);
  presence.setWorld(world.width, world.height);
  // The host keeps a snapshot every two minutes instead of Undo.
  hostSnapshots = [];
  snapshotTimer = window.setInterval(() => {
    if (!shared?.isHost) return;
    void deflate(packWorld(world)).then(bytes => { hostSnapshots = [...hostSnapshots, { at: Date.now(), bytes }].slice(-5); });
  }, 120_000);
  renderPlayers();
  syncSharedMenu();
  announceVisibility();
  scheduleHandover();
}
// While the host is away (within the platform's grace time) the frames stop;
// say why, and that the role moves on if they do not come back.
function showHostAway() {
  if (!shared || shared.isHost || shared.waiting) return;
  const host = people.find(p => p.id === shared!.host);
  const joining = element('joining');
  const away = !!host && !host.connected;
  joining.hidden = !away;
  if (!away) return;
  joining.firstElementChild!.textContent = s.room.hostGone(host!.name);
  joining.lastElementChild!.textContent = s.room.hostWaiting;
}
function leaveShared() {
  if (!shared) return;
  shared = null;
  clearInterval(snapshotTimer);
  presence.clear();
  element('joining').hidden = true;
  showPaused(false);
  renderPlayers();
  syncSharedMenu();
}
function syncSharedMenu() {
  komoraMenu.querySelector<HTMLElement>('[data-action=snapshots]')!.hidden = !shared?.isHost;
}
const snapshotTime = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit' });
function showHostSnapshots() {
  if (!shared?.isHost) return;
  const list = document.createElement('div');
  list.className = 'scene-list';
  if (!hostSnapshots.length) list.textContent = s.room.firstSnap;
  for (const snap of [...hostSnapshots].reverse()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<b></b><span></span>';
    b.lastElementChild!.textContent = s.room.restoreSnap;
    b.firstElementChild!.textContent = s.room.snapAt(snapshotTime.format(snap.at));
    b.onclick = async () => {
      dialog.close();
      const raw = await inflate(snap.bytes);
      session.submit({ type: 'load', snapshot: raw });
      session.flush();
      adopt(session.world);
      void shared?.resyncAll();
    };
    list.append(b);
  }
  showDialog(s.room.snapshotsTitle, list);
}

// ---- Linked chambers: edges, signals and the chamber map -------------------
// The ring order must be identical on every client, so it comes from sorted
// ids, recomputed whenever participants or seats change.
function ringOrder(): string[] {
  const connected = people.filter(p => p.connected).map(p => p.id);
  return linkOrder(room?.seats.get() ?? [], connected);
}
function refreshRing() {
  if (!edges || !room) return;
  const { left, right } = ring(ringOrder(), myId());
  edges.setNeighbours(left, right);
  renderEdgeBars();
  if (mapDialog.open) renderChamberMap();
}
function enterLinked() {
  leaveShared();
  leaveLinked();
  if (!room) return;
  // Every edge message carries different particles, so none may be dropped
  // as "latest": no { latest: true } here.
  edges = new LinkedEdges({ send: (bytes, to) => room!.send('osyp:edge', bytes, { to }) });
  edges.onArrive = (side, _from, list) => noteArrivals(side, list);
  stopPaste();
  // Undo would restore particles that already crossed to a neighbour.
  undoRing.length = redoRing.length = 0;
  syncHistory();
  refreshRing();
  renderPlayers();
  syncLinkedMenu();
  sendThumbnail();
  thumbTimer = window.setInterval(sendThumbnail, 3000);
}
function leaveLinked() {
  if (!edges) return;
  edges.close(world);
  edges = null;
  clearInterval(thumbTimer);
  for (const url of thumbnails.values()) URL.revokeObjectURL(url);
  thumbnails.clear();
  edgeArrivals[0].length = edgeArrivals[1].length = 0;
  if (mapDialog.open) mapDialog.close();
  renderEdgeBars();
  renderPlayers();
  syncLinkedMenu();
}
function syncLinkedMenu() {
  komoraMenu.querySelector<HTMLElement>('[data-action=map]')!.hidden = !edges;
}

// The neighbour's colour along each touching edge, with a word for the state
// (never colour alone). The bars live on the sheet, so they follow zoom/pan.
const edgeBars = [element('edge-left'), element('edge-right')];
const EDGE_LABEL: Record<EdgeState, string> = {
  get none() { return ''; },
  get waiting() { return s.room.edgeWaiting; },
  get open() { return s.room.edgeOpen; },
  get paused() { return s.room.edgePaused; },
  get silent() { return s.room.edgeSilent; },
};
function renderEdgeBars(now = performance.now()) {
  for (const side of [0, 1] as const) {
    const bar = edgeBars[side];
    const id = edges?.neighbours[side];
    bar.hidden = !id;
    if (!edges || !id) continue;
    const state = edges.state(side, now);
    bar.dataset.state = state;
    bar.style.setProperty('--edge', colorOf(people, id));
    bar.querySelector('span')!.textContent = `${nameOf(id)} · ${EDGE_LABEL[state]}`;
  }
}
// "Nadpływa…" under the bar: the most common material of the last second,
// refreshed at most twice a second, hidden after 2 s without arrivals.
const edgeArrivals: { kind: number, at: number }[][] = [[], []];
let signalAt = 0;
function noteArrivals(side: 0 | 1, list: { kind: number }[]) {
  const now = performance.now();
  const tally = edgeArrivals[side];
  for (const t of list) if (materials[t.kind]) tally.push({ kind: t.kind, at: now });
  if (tally.length > 4000) tally.splice(0, tally.length - 4000);
}
function updateEdgeSignals(now: number) {
  for (const list of edgeArrivals) while (list.length && now - list[0].at > 2000) list.shift();
  if (now - signalAt < 500) return;
  signalAt = now;
  for (const side of [0, 1] as const) {
    const signal = edgeBars[side].querySelector<HTMLElement>('.edge-signal')!;
    const id = edges?.neighbours[side];
    const kind = id ? incomingKind(edgeArrivals[side], now, 1000) || incomingKind(edgeArrivals[side], now, 2000) : 0;
    signal.hidden = !kind;
    if (kind) signal.textContent = s.room.incoming(materials[kind].name, nameOf(id!));
  }
}

// Chamber map: a 160×90 PNG of the canvas every 3 s, and a read-only window
// showing the ring (thumbnails, names, arrows). Newest thumbnail wins.
const thumbnails = new Map<string, string>();
let thumbTimer = 0;
function sendThumbnail() {
  if (!edges || !room) return;
  const small = document.createElement('canvas');
  small.width = 160;
  small.height = 90;
  const ctx = small.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(frameMirror(), 0, 0, small.width, small.height);
  small.toBlob(blob => {
    if (!blob || !edges || !room) return;
    void blob.arrayBuffer().then(bytes => room!.send('osyp:th', new Uint8Array(bytes), { latest: true }));
  }, 'image/png');
  if (mapDialog.open) renderChamberMap();
}
const mapDialog = element<HTMLDialogElement>('chamber-map');
function renderChamberMap() {
  const order = ringOrder();
  const box = element('map-ring');
  box.replaceChildren();
  if (order.length < 2) {
    const p = document.createElement('p');
    p.className = 'map-empty';
    p.textContent = s.room.needPair;
    box.append(p);
    return;
  }
  order.forEach((id, n) => {
    if (n) {
      const arrow = document.createElement('span');
      arrow.className = 'map-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      arrow.textContent = '↔';
      box.append(arrow);
    }
    const card = document.createElement('figure');
    card.className = 'map-cell';
    const img = document.createElement('img');
    img.alt = '';
    const url = id === myId() ? canvas.toDataURL() : thumbnails.get(id);
    if (url) img.src = url;
    const name = document.createElement('figcaption');
    name.textContent = nameOf(id) + (id === myId() ? s.room.you : '');
    card.append(img, name);
    box.append(card);
  });
  const note = document.createElement('p');
  note.className = 'map-note';
  note.textContent = order.length === 2 ? s.room.cylinder : s.room.ring;
  box.append(note);
}
function openChamberMap() {
  renderChamberMap();
  if (!mapDialog.open) mapDialog.showModal();
}
mapDialog.querySelector<HTMLButtonElement>('[data-map=close]')!.onclick = () => mapDialog.close();

// ---- Players and presence
const playersChip = element('players');
const playersPop = element('players-pop');
function renderPlayers() {
  playersChip.hidden = !shared && !edges;
  if (!shared && !edges) { playersPop.hidden = true; return; }
  const here = people.filter(p => p.connected);
  const stack = document.createElement('span');
  stack.className = 'stack';
  stack.append(...here.slice(0, 4).map(p => avatar(p, colorOf(people, p.id), 24)));
  const count = document.createElement('span');
  count.className = 'count';
  count.textContent = peopleText(here.length);
  playersChip.replaceChildren(stack, count);
  playersChip.setAttribute('aria-label', `${shared ? s.room.sharedChamber : s.room.linkedChambers}: ${peopleText(here.length)}`);
  if (!playersPop.hidden) renderPlayersPop();
}
function renderPlayersPop() {
  const rows = people.map(p => {
    const row = document.createElement('div');
    row.className = 'row';
    const text = document.createElement('div');
    text.style.flex = '1';
    text.style.minWidth = '0';
    const name = document.createElement('b');
    name.textContent = p.name + (p.id === myId() ? s.room.you : '');
    const status = document.createElement('small');
    status.textContent = [p.id === hostId ? s.room.host : '', p.connected ? '' : s.room.dropped].filter(Boolean).join(' · ') || s.room.player;
    text.append(name, document.createElement('br'), status);
    row.append(avatar(p, colorOf(people, p.id), 26), text);
    if (shared && hostId === myId() && p.id !== myId() && p.connected) {
      const give = document.createElement('button');
      give.type = 'button';
      give.textContent = s.room.passHost;
      give.onclick = () => void room?.host.transfer(p.id).catch(() => toast(s.room.passFailed, { icon: 'warn' }));
      row.append(give);
    }
    return row;
  });
  const note = document.createElement('p');
  note.textContent = shared ? s.room.brushNote : s.room.edgeNote;
  if (edges) {
    const map = document.createElement('button');
    map.type = 'button';
    map.className = 'players-map';
    map.textContent = s.room.mapTitle;
    map.onclick = () => {
      playersPop.hidden = true;
      playersChip.setAttribute('aria-expanded', 'false');
      openChamberMap();
    };
    playersPop.replaceChildren(...rows, map, note);
    return;
  }
  playersPop.replaceChildren(...rows, note);
}
playersChip.onclick = () => {
  const open = playersPop.hidden;
  playersPop.hidden = !open;
  playersChip.setAttribute('aria-expanded', String(open));
  if (!open) return;
  renderPlayersPop();
  const at = playersChip.getBoundingClientRect();
  playersPop.style.top = at.bottom + 6 + 'px';
  playersPop.style.left = Math.max(8, Math.min(innerWidth - 308, at.left)) + 'px';
};
document.addEventListener('pointerdown', e => {
  if (!playersPop.hidden && !playersPop.contains(e.target as Node) && !playersChip.contains(e.target as Node)) {
    playersPop.hidden = true;
    playersChip.setAttribute('aria-expanded', 'false');
  }
});
// A host whose tab goes to the background stops the animation frames that
// drive the lockstep, which would freeze everyone. After 2 s hidden it hands
// the role to a visible, seated player (lowest id on a tie); the new host
// re-anchors everyone with a snapshot. Nobody visible: the chamber waits.
const visibility = new Map<string, boolean>();
function announceVisibility() {
  if (shared && room) room.send('osyp:vis', { v: document.visibilityState === 'visible' ? 1 : 0 });
}
let handoverTimer = 0;
function scheduleHandover() {
  clearTimeout(handoverTimer);
  if (!shared?.isHost || document.visibilityState === 'visible') return;
  handoverTimer = window.setTimeout(() => {
    if (!shared?.isHost || document.visibilityState === 'visible' || !room) return;
    const next = successor(people, visibility, room.seats.get(), myId());
    if (next) void room.host.transfer(next).catch(() => { /* someone else already took over */ });
  }, 2000);
}
document.addEventListener('visibilitychange', () => {
  announceVisibility();
  scheduleHandover();
  // A hidden tab runs no frames: one forced pause report keeps the neighbour
  // from pouring particles into a queue nobody drains for 1.5 s.
  if (edges && document.visibilityState === 'hidden') edges.report(world, true, performance.now(), true);
});
// My brush, for the others: at most ~12 updates a second, newest wins.
let cursorSentAt = 0;
function sendCursor(hide = false) {
  if (!shared || !room) return;
  const now = performance.now();
  if (!hide && now - cursorSentAt < 80) return;
  cursorSentAt = now;
  room.send('osyp:cur', hide ? { h: 1 } : { x: pointer.x, y: pointer.y, r: radius, sh: brushShape, t: tool }, { latest: true });
}
canvas.addEventListener('pointermove', () => sendCursor());
canvas.addEventListener('pointerleave', () => sendCursor(true));

// ---- Main menu
const menuDialog = element<HTMLDialogElement>('main-menu');
function openMenu() {
  if (!menuDialog.open) menuDialog.showModal();
  renderMenu();
}
async function renderMenu() {
  if (!menuDialog.open) return;
  const $ = <T extends HTMLElement>(sel: string) => menuDialog.querySelector<T>(sel)!;
  const conn = !room ? s.menu.soloConn : room.connection.get() === 'connected' ? s.menu.connected : room.connection.get() === 'reconnecting' ? s.menu.reconnecting : s.menu.lost;
  $('.mm-conn').textContent = conn;
  const here = people.filter(p => p.connected);
  $('.mm-room').hidden = !room;
  $('.mm-room-label').textContent = s.room.inRoom(here.length);
  $('.mm-people').replaceChildren(...here.map(p => avatar(p, colorOf(people, p.id), 26)));
  // A round already running that this person has not joined yet.
  const running = !!room && roomState.mode !== 'menu' && roomState.round !== joinedRound;
  $('.mm-running').hidden = !running;
  if (running) {
    const minutes = Math.max(0, Math.round((room!.now() - roomState.startedAt) / 60000));
    $('.mm-running p').textContent = `${modeText(roomState.mode as Mode)[0]} · ${sceneTitle(roomState.scene)} · ${s.room.runningSince(minutes)}`;
  }
  const iAmHost = !room || !voice() || hostId === myId();
  const modes = $('.mm-modes');
  modes.replaceChildren(...MODES.map(id => {
    const label = modeText(id)[0];
    const short = modeText(id)[1];
    const blocked = modeBlocked(id);
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(id === menuMode));
    if (blocked) b.setAttribute('aria-disabled', 'true');
    b.innerHTML = '<b></b><small></small>';
    b.firstElementChild!.textContent = label;
    b.lastElementChild!.textContent = blocked || short;
    b.onclick = () => { if (!blocked && iAmHost) { menuMode = id; void renderMenu(); } };
    return b;
  }));
  if (modeBlocked(menuMode)) menuMode = 'solo';
  $('.mm-who').textContent = iAmHost ? '' : s.room.whoPicks(nameOf(hostId));
  for (const sel of ['[data-mm=start]', '[data-mm=scene]']) $(sel).setAttribute('aria-disabled', String(!iAmHost));
  const mode = modeText(menuMode);
  $('.mm-mode-text').textContent = mode[2];
  const preview = $<HTMLImageElement>('.mm-preview img');
  preview.src = canvas.toDataURL();
  $('.mm-preview span').textContent = `${mode[0]} · ${sceneTitle(roomState.scene)}`;
  // "Ostatnio": the autosave, when there is one.
  const saved = store?.durable ? await store.get(AUTOSAVE_ID) : undefined;
  const recent = $('.mm-recent');
  recent.hidden = !saved || running;
  if (saved) {
    if (saved.thumbnail) $<HTMLImageElement>('.mm-recent img').src = URL.createObjectURL(saved.thumbnail);
    $('.mm-recent b').textContent = saved.origin;
    $('.mm-recent small').textContent = `${s.room.solo[0]} · ${sinceSaved(saved.updated)}`;
  }
}
menuDialog.querySelector<HTMLButtonElement>('[data-mm=start]')!.onclick = e => {
  if ((e.currentTarget as HTMLElement).getAttribute('aria-disabled') === 'true') return;
  startRound(menuMode, roomState.scene);
};
menuDialog.querySelector<HTMLButtonElement>('[data-mm=scene]')!.onclick = e => {
  if ((e.currentTarget as HTMLElement).getAttribute('aria-disabled') === 'true') return;
  pickingForMenu = true;
  menuDialog.close();
  scenePicker.open();
};
menuDialog.querySelector<HTMLButtonElement>('[data-mm=join]')!.onclick = () => enterRound();
menuDialog.querySelector<HTMLButtonElement>('[data-mm=continue]')!.onclick = async () => {
  const saved = await store?.get(AUTOSAVE_ID);
  menuDialog.close();
  leaveShared();
  leaveLinked();
  if (saved) await openSnapshot(saved.data, saved.source?.startsWith('scene:') ? { scene: saved.source.slice(6) as Scene } : { file: saved.origin, bytes: new Uint8Array() });
};
menuDialog.querySelector<HTMLButtonElement>('[data-mm=library]')!.onclick = () => { menuDialog.close(); void library.open(); };
menuDialog.querySelector<HTMLButtonElement>('[data-mm=settings]')!.onclick = () => { menuDialog.close(); settingsPanel.open(); };
menuDialog.querySelector<HTMLButtonElement>('[data-mm=help]')!.onclick = () => { menuDialog.close(); help(); };
menuDialog.querySelector<HTMLButtonElement>('[data-mm=close]')!.onclick = () => menuDialog.close();
// Leaving the picker without a pick returns to the menu it came from.
element('scene-picker').addEventListener('close', () => {
  if (pickingForMenu) { pickingForMenu = false; openMenu(); }
});

function joinRoom(session: StellarrSession) {
  room = session;
  // Every client registers the host's handler, so whoever is host decides.
  session.commands.handle('start', (data, _meta, state) => {
    const d = data as { mode?: string, scene?: string };
    const mode = d.mode === 'shared' || d.mode === 'linked' ? d.mode : 'solo';
    const scene = scenes.some(x => x[0] === d.scene) ? d.scene as Scene : 'section';
    return { patch: { mode, scene, startedAt: session.now(), round: Number((state as unknown as RoomState).round ?? 0) + 1 } as never };
  });
  for (const kind of ['f', 'snap', 'in', 'need', 'hello', 'h']) {
    session.on('osyp:' + kind, (data, meta) => shared?.receive(kind, data as never, meta.from));
  }
  session.on('osyp:cur', (data, meta) => { if (shared) presence.move(meta.from, data as unknown as Cursor); });
  session.on('osyp:prop', (data, meta) => onProposal(data as never, meta.from));
  session.on('osyp:vis', (data, meta) => visibility.set(meta.from, !!(data as { v?: number })?.v));
  // Edge reports use performance.now(), the same clock as `now` in the frame
  // loop, so silence and report cadence line up.
  session.on('osyp:edge', (data, meta) => {
    if (edges && data instanceof Uint8Array) edges.receive(data, meta.from, world, performance.now());
  });
  session.on('osyp:th', (data, meta) => {
    if (!(data instanceof Uint8Array)) return;
    const prev = thumbnails.get(meta.from);
    if (prev) URL.revokeObjectURL(prev);
    thumbnails.set(meta.from, URL.createObjectURL(new Blob([data as Uint8Array<ArrayBuffer>], { type: 'image/png' })));
    if (mapDialog.open) renderChamberMap();
  });
  session.participants.subscribe(list => {
    people = list.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, connected: p.connected }));
    presence.setPeople(people);
    refreshRing();
    renderPlayers();
    showHostAway();
    void renderMenu();
  });
  // Seats can change without a participant change (claim/release): the ring
  // follows them too.
  session.seats.subscribe(() => refreshRing());
  session.host.subscribe(id => {
    hostId = id ?? '';
    shared?.setHost(hostId);
    showHostAway();
    scheduleHandover();
    renderPlayers();
    syncSharedMenu();
    settingsPanel.sync();
    void renderMenu();
  });
  // Connection states are announced with a shape and a word, never colour alone.
  let lastStatus = session.connection.get();
  session.connection.subscribe(status => {
    if ((shared || edges) && status !== lastStatus) {
      if (status === 'reconnecting') toast(s.menu.reconnectToast, { icon: 'warn', timeout: 8000 });
      else if (status === 'connected' && lastStatus === 'reconnecting') toast(s.menu.reconnectedToast, { icon: 'check', timeout: 3000 });
      else if (status === 'closed') {
        // The edges become walls again; the chamber stays for saving.
        leaveLinked();
        toast(s.menu.endedToast, { icon: 'warn', timeout: 12000 });
      }
    }
    lastStatus = status;
    void renderMenu();
  });
  if (!voice()) return;
  let first = true;
  session.state.subscribe(state => {
    applyRoom(state as unknown as RoomState, first);
    first = false;
  });
}

// ---- Stellarr ---------------------------------------------------------------
// Inside a Stellarr frame the chamber joins the session; the mode menu and the
// shared chamber build on it. Solo play starts at once and never waits.
export let stellarr: StellarrSession | null = null;
// A small handle for tests and the console: read the chamber, hash it, edit.
(window as unknown as { pyre: object }).pyre = {
  world: () => world,
  hash: () => fnv1a(packWorld(world)),
  edit: (command: Command) => edit(command),
  shared: () => shared && { host: shared.host, next: shared.next, paused: shared.paused, waiting: shared.waiting, isHost: shared.isHost },
  linked: () => edges && {
    me: myId(),
    neighbours: [...edges.neighbours],
    states: [edges.state(0, performance.now()), edges.state(1, performance.now())],
    waiting: world.waiting,
    outbox: world.outbox.length,
  },
  room: () => roomState,
};
// The solo shell follows the browser language; inside a frame the session's
// locale takes over a moment later. Everything repaints in place on a switch.
document.title = s.app.title;
if (lang.get() === 'en') applyDom();
lang.subscribe(() => {
  applyDom();
  document.title = s.app.title;
  renderRail(); renderDockTools(); renderMoreButton(); renderToolHead();
  renderViews(); renderViewMenu(); chooseView(view); renderTempo();
  renderPaletteHead(); renderPanel(); renderCard(); renderDecorColors();
  chooseShape(brushShape); syncOptions();
  element('scene-name').textContent = 'scene' in origin ? sceneTitle(origin.scene) : origin.file.replace(/\.osyp$/i, '');
  showPaused(paused, shared?.pausedBy ?? '');
  settingsPanel.sync();
  void renderMenu();
});
joinStellarr(INITIAL_ROOM as never).then(joined => {
  stellarr = joined;
  if (!joined) return;
  wakeAllowed = joined.capabilities.includes('display.wakeLock');
  setWakeLock(wakeAllowed && !paused);
  document.documentElement.dataset.stellarr = joined.context.launchMode;
  joined.locale.subscribe(code => lang.set(code));
  joined.theme.subscribe(({ mode, colors }) => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    for (const [key, hex] of Object.entries(colors)) root.style.setProperty(`--stellarr-${key}`, hex);
  });
  joined.device.subscribe(device => { document.documentElement.dataset.device = device; });
  lang.set(joined.locale.get());
  void loadAccount();
  joinRoom(joined);
});
