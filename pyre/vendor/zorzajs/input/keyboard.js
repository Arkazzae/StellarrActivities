// Keyboard state by physical key index (codes.ts). Only Input.beginFrame()
// calls the apply functions, in event order; between frames the arrays are a
// stable snapshot.

import { KEY_CAPACITY, KEY_META, KEY_SHIFT, Key, virtualModifierOf } from './codes.js';
import { MOD_ALT, MOD_CTRL, MOD_KNOWN, MOD_META, MOD_SHIFT } from './queue.js';

export const TEXT_CAPACITY = 64;

                                
                                                         
                            
                                                                                       
                             
                                                                                     
                                
                                                                                             
                                  
                                    
                                   
                                                                                         
                                   
                                     
                                                                                            
                            
                    
                             
               
                                              
                  
     
                                                                                     
                                                                                      
                                                
     
                               
 

export function createKeyboardState()                {
  return {
    down: new Uint8Array(KEY_CAPACITY), owner: new Uint8Array(KEY_CAPACITY), withMeta: new Uint8Array(KEY_CAPACITY),
    pressCount: new Uint8Array(KEY_CAPACITY), releaseCount: new Uint8Array(KEY_CAPACITY), repeatCount: new Uint8Array(KEY_CAPACITY),
    pressTime: new Float64Array(KEY_CAPACITY), releaseTime: new Float64Array(KEY_CAPACITY),
    text: new Int32Array(TEXT_CAPACITY), textCount: 0, held: 0, presses: 0, clock: new Float64Array(1),
  };
}

/** Start of a frame: clears per-frame counts. */
export function beginKeyboardFrame(k               )       {
  k.pressCount.fill(0);
  k.releaseCount.fill(0);
  k.repeatCount.fill(0);
  k.textCount = 0;
  k.presses = 0;
}

function press(k               , i        , ui        )       {
  k.down[i] = 1;
  k.owner[i] = ui;
  if (k.pressCount[i] < 255) k.pressCount[i]++;
  k.pressTime[i] = k.clock[0];
  k.held++;
  k.presses++;
}

function release(k               , i        )       {
  k.down[i] = 0;
  k.withMeta[i] = 0;
  if (k.releaseCount[i] < 255) k.releaseCount[i]++;
  k.releaseTime[i] = k.clock[0];
  k.held--;
}

function updateVirtual(k               , sided        , ui        )       {
  const v = virtualModifierOf(sided);
  if (v < 0) return;
  let l = 0, r = 0;
  if (v === KEY_SHIFT) { l = Key.ShiftLeft; r = Key.ShiftRight; }
  else if (v === Key.Control) { l = Key.ControlLeft; r = Key.ControlRight; }
  else if (v === Key.Alt) { l = Key.AltLeft; r = Key.AltRight; }
  else { l = Key.MetaLeft; r = Key.MetaRight; }
  const any = k.down[l] | k.down[r];
  if (any && !k.down[v]) press(k, v, ui);
  else if (!any && k.down[v]) release(k, v);
}

/**
 * A key-down for a held key is an OS auto-repeat (or a second key-down after a key-up
 * that never arrived) and counts as a repeat; one for a released key is a press, even
 * when flagged as a repeat (the key was held through a focus loss that released it).
 */
export function applyKeyDown(k               , i        , char        , ui        )       {
  if (k.down[i]) {
    if (k.repeatCount[i] < 255) k.repeatCount[i]++;
  } else {
    press(k, i, ui);
    if (k.down[KEY_META] && virtualModifierOf(i) < 0 && i !== KEY_META) k.withMeta[i] = 1;
    updateVirtual(k, i, ui);
  }
  if (char > 0 && !ui && k.textCount < TEXT_CAPACITY) k.text[k.textCount++] = char;
}

export function applyKeyUp(k               , i        )       {
  if (!k.down[i]) return;
  release(k, i);
  updateVirtual(k, i, 0);
  // Releasing Meta: keys pressed during it may never report their key-up.
  if ((i === Key.MetaLeft || i === Key.MetaRight) && !k.down[KEY_META]) {
    for (let j = 0; j < KEY_CAPACITY; j++) if (k.withMeta[j] && k.down[j]) release(k, j);
  }
}

/**
 * Repairs modifiers whose key-up was missed (released while the frame had no
 * focus, or swallowed by a system shortcut): every key and pointer event carries
 * the true modifier state. Only releases, never presses.
 */
export function reconcileModifiers(k               , mods        )       {
  if (!(mods & MOD_KNOWN)) return;
  if (!(mods & MOD_SHIFT) && k.down[KEY_SHIFT]) { applyKeyUp(k, Key.ShiftLeft); applyKeyUp(k, Key.ShiftRight); }
  if (!(mods & MOD_CTRL) && k.down[Key.Control]) { applyKeyUp(k, Key.ControlLeft); applyKeyUp(k, Key.ControlRight); }
  if (!(mods & MOD_ALT) && k.down[Key.Alt]) { applyKeyUp(k, Key.AltLeft); applyKeyUp(k, Key.AltRight); }
  if (!(mods & MOD_META) && k.down[KEY_META]) { applyKeyUp(k, Key.MetaLeft); applyKeyUp(k, Key.MetaRight); }
}

/** Focus loss, hidden page: every held key gets a release this frame. */
export function releaseAllKeys(k               )       {
  if (k.held === 0) return;
  for (let i = 0; i < KEY_CAPACITY; i++) if (k.down[i]) release(k, i);
  k.held = 0;
}

/** Sets a key held without an edge (recording preludes). */
export function syncKey(k               , i        , ui        )       {
  if (k.down[i]) return;
  k.down[i] = 1;
  k.owner[i] = ui;
  k.held++;
}

export function resetKeyboard(k               )       {
  k.down.fill(0); k.owner.fill(0); k.withMeta.fill(0);
  k.pressCount.fill(0); k.releaseCount.fill(0); k.repeatCount.fill(0);
  k.pressTime.fill(0); k.releaseTime.fill(0);
  k.textCount = 0; k.held = 0; k.presses = 0;
}
