// "Scena startowa": the modal that replaces the chamber with a scene, an empty
// chamber or a saved .osyp file. Previews are rendered from the real scenes,
// once, one scene per task so the open dialog never stalls a frame.
import { World } from './world.js';
import { loadScene, scenes,            } from './scenes.js';
import { Raster } from './raster.js';
import { WORLD_HEIGHT, WORLD_WIDTH } from './viewport.js';
import { s } from './i18n.js';

// Nazwy i opisy czytane z katalogu w chwili użycia — przełączenie języka nie
// wymaga przeładowania modułu.
export const SCENE_INFO                        = {
  get section() { return s.sceneInfo.section; },
  get density() { return s.sceneInfo.density; },
  get cycle() { return s.sceneInfo.cycle; },
  get circuit() { return s.sceneInfo.circuit; },
  get optics() { return s.sceneInfo.optics; },
  get electrolysis() { return s.sceneInfo.electrolysis; },
  get stabilizer() { return s.sceneInfo.stabilizer; },
  get piston() { return s.sceneInfo.piston; },
  get antipowder() { return s.sceneInfo.antipowder; },
  get fireworks() { return s.sceneInfo.fireworks; },
  get crystals() { return s.sceneInfo.crystals; },
  get garden() { return s.sceneInfo.garden; },
  get foundry() { return s.sceneInfo.foundry; },
  get lake() { return s.sceneInfo.lake; },
  get empty() { return s.sceneInfo.empty; },
};

export const sceneName = (id       ) => s.scenes[id];

/** A load error in words a player can act on; the chamber never changes on failure. */
export function describeLoadError(error         ) {
  const message = error instanceof Error ? error.message : String(error);
  if (/bad magic|too short/.test(message)) return s.picker.notOsyp;
  if (/unsupported snapshot version/.test(message)) return s.picker.otherVersion;
  if (/unknown material/.test(message)) return s.picker.unknownMaterials;
  if (/too large/.test(message)) return s.picker.tooBig;
  return s.picker.corrupted;
}

                              
                                                                  
                          
                                                                           
                            
                                                                              
                                      
                                    
                   
                                       
                      
 

const PREVIEW_STEPS = 4;

export function initScenePicker(dialog                   , hooks             ) {
  const $ =                        (selector        ) => dialog.querySelector   (selector) ;
  const list = $                ('[role=listbox]');
  const preview = $                  ('.picker-preview img');
  const previewBox = $                ('.picker-preview');
  const title = $                    ('.picker-detail h3');
  const text = $                      ('.picker-detail p');
  const error = $                ('.picker-error');
  const startButton = $                   ('[data-picker=start]');
  const files = document.createElement('input');
  files.type = 'file';
  files.accept = '.osyp';
  files.hidden = true;
  dialog.append(files);

  const ids = [...scenes.map(sc => sc[0]).filter(id => id !== 'empty'), 'empty']           ;
  const images = new Map               ();
  const options = new Map                          ();
  let selected        = 'section';

  const group = (label        ) => {
    const div = document.createElement('div');
    div.className = 'picker-group';
    div.setAttribute('role', 'presentation');
    div.textContent = label;
    return div;
  };
  list.append(group(s.picker.experiments));
  for (const id of ids) {
    if (id === 'empty') list.append(group(s.picker.other));
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'option');
    option.dataset.scene = id;
    option.innerHTML = `<span class="thumb"></span><span class="label"><b></b><small class="desc"></small></span><span class="pill">${s.picker.current}</span>`;
    option.querySelector('b') .textContent = sceneName(id);
    option.querySelector('.desc') .textContent = SCENE_INFO[id];
    if (id === 'empty') option.querySelector('.thumb') .classList.add('blank');
    option.onclick = () => select(id, false);
    option.ondblclick = () => begin();
    options.set(id, option);
    list.append(option);
  }

  function select(id       , focus = true) {
    selected = id;
    for (const [key, option] of options) {
      const on = key === id;
      option.setAttribute('aria-selected', String(on));
      option.tabIndex = on ? 0 : -1;
    }
    const option = options.get(id) ;
    if (focus) option.focus();
    option.scrollIntoView({ block: 'nearest' });
    title.textContent = sceneName(id);
    text.textContent = SCENE_INFO[id];
    previewBox.classList.toggle('blank', id === 'empty');
    const url = images.get(id);
    preview.hidden = id === 'empty' || !url;
    if (url) preview.src = url;
    preview.alt = id === 'empty' ? '' : s.picker.preview(sceneName(id));
    startButton.textContent = hooks.phone() ? s.picker.start(sceneName(id)) : s.picker.startThis;
  }

  function begin() {
    dialog.close();
    hooks.start(selected);
  }

  list.onkeydown = e => {
    const at = ids.indexOf(selected);
    const go = (n        ) => { e.preventDefault(); select(ids[(n + ids.length) % ids.length]); };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(ids.length - 1);
    else if (e.key === 'Enter') { e.preventDefault(); begin(); }
  };
  startButton.onclick = begin;
  for (const close of dialog.querySelectorAll                   ('[data-picker=close]')) close.onclick = () => dialog.close();
  $                   ('[data-picker=file]').onclick = () => files.click();
  $                   ('[data-picker=library]').onclick = () => { dialog.close(); hooks.openLibrary(); };
  files.onchange = async () => {
    const file = files.files?.[0];
    files.value = '';
    if (!file) return;
    try {
      await hooks.openFile(file);
      dialog.close();
    } catch (problem) {
      error.textContent = s.picker.openFailed(file.name, describeLoadError(problem));
      error.hidden = false;
    }
  };
  // A click on the backdrop (outside the panel) closes the dialog.
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });

  // Previews: one scene per task, rastered at full chamber size and shown
  // scaled down; the World and Raster are dropped once every image exists.
  let rendering = false;
  async function renderPreviews() {
    if (rendering || images.size === ids.length - 1) return;
    rendering = true;
    const world = new World(WORLD_WIDTH, WORLD_HEIGHT);
    const canvas = document.createElement('canvas');
    canvas.width = world.width;
    canvas.height = world.height;
    const raster = new Raster(world.width, world.height);
    for (const id of ids) {
      if (id === 'empty' || images.has(id)) continue;
      await new Promise(resolve => setTimeout(resolve, 0));
      loadScene(world, id);
      for (let n = 0; n < PREVIEW_STEPS; n++) world.step();
      raster.paint(world, 'matter');
      canvas.getContext('2d') .putImageData(new ImageData(raster.bytes, world.width, world.height), 0, 0);
      const blob = await new Promise             (resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      images.set(id, url);
      const thumb = options.get(id) .querySelector             ('.thumb') ;
      thumb.style.backgroundImage = `url("${url}")`;
      if (id === selected) select(id, false);
    }
    rendering = false;
  }

  return {
    open() {
      const current = hooks.current();
      for (const [id, option] of options) option.classList.toggle('current', id === current);
      error.hidden = true;
      dialog.showModal();
      select(current ?? 'section');
      void renderPreviews();
    },
  };
}
