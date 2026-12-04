// Pointer state: mouse, pen and touch from Pointer Events, tracked in slots by
// pointerId. Coordinates are CSS pixels relative to the input element's
// top-left corner, plus NDC (x right, y up, [−1, 1]) relative to its size.

import { POINTER_MOUSE, POINTER_PEN, POINTER_TOUCH } from './codes.js';
import {
  P_BUTTON, P_BUTTONS, P_HEIGHT, P_MOVE_X, P_MOVE_Y, P_PRESSURE, P_PRIMARY, P_TILT_X, P_TILT_Y, P_TWIST, P_TYPE, P_WIDTH, P_X, P_Y,
} from './queue.js';

export const DEFAULT_POINTER_SLOTS = 16;

                                 
                            
                
                            
                           
                           
                                  
                              
                                             
                  
 

                               
                            
                                                                                                
                            
                          
                                                     
                            
                               
                                                                                    
                               
                                               
                               
                                
                                                                         
                               
                                                                             
                             
                              
                                                                                                          
                             
                                 
                                                                              
                              
                           
                           
                              
                              
                                            
                            
                            
                                                                                                      
                               
                               
                                  
                               
                               
                               
                               
                                
                               
                               
                                  
                                  
                                                                                  
                             
                                
                                
                                   
                                                               
                
                                                 
                 
                  
                                                           
                    
                     
              
                                                                                            
                 
                 
                 
                                                                                 
               
                                                                            
                    
                                                                                                      
                               
 

export function createPointerState(capacity = DEFAULT_POINTER_SLOTS, sampleCapacity = 1024)               {
  const f = ()               => new Float32Array(capacity);
  const u = ()             => new Uint8Array(capacity);
  return {
    capacity,
    used: u(), id: new Int32Array(capacity), type: u(), primary: u(), buttons: u(), pressed: u(), released: u(),
    contact: u(), began: u(), lifted: u(), ended: u(), cancelled: u(), inside: u(),
    x: f(), y: f(), ndcX: f(), ndcY: f(), dx: f(), dy: f(), moveX: f(), moveY: f(),
    pressure: f(), tiltX: f(), tiltY: f(), twist: f(), width: f(), height: f(), downX: f(), downY: f(),
    downTime: new Float64Array(capacity), lastTime: new Float64Array(capacity), owner: new Int32Array(capacity),
    frameX: f(), frameY: f(),
    samples: {
      capacity: sampleCapacity, count: 0, slot: new Uint8Array(sampleCapacity), x: new Float32Array(sampleCapacity),
      y: new Float32Array(sampleCapacity), pressure: new Float32Array(sampleCapacity), time: new Float64Array(sampleCapacity), dropped: 0,
    },
    mouse: -1, active: 0, touches: 0, areaWidth: 0, areaHeight: 0, dpr: 1,
    wheelX: 0, wheelY: 0, wheelZ: 0, zoom: 0, coalesced: 0, clock: new Float64Array(1),
  };
}

export function pointerTypeCode(type        )         {
  return type === 'touch' ? POINTER_TOUCH : type === 'pen' ? POINTER_PEN : POINTER_MOUSE;
}

/** Frees a slot and zeroes it, so a state hash does not depend on stale values. */
function freeSlot(p              , s        )       {
  p.used[s] = 0; p.id[s] = 0; p.type[s] = 0; p.primary[s] = 0; p.owner[s] = 0;
  p.buttons[s] = 0; p.pressed[s] = 0; p.released[s] = 0; p.contact[s] = 0;
  p.began[s] = 0; p.lifted[s] = 0; p.ended[s] = 0; p.cancelled[s] = 0; p.inside[s] = 0;
  p.x[s] = 0; p.y[s] = 0; p.ndcX[s] = 0; p.ndcY[s] = 0; p.dx[s] = 0; p.dy[s] = 0; p.moveX[s] = 0; p.moveY[s] = 0;
  p.pressure[s] = 0; p.tiltX[s] = 0; p.tiltY[s] = 0; p.twist[s] = 0; p.width[s] = 0; p.height[s] = 0;
  p.downX[s] = 0; p.downY[s] = 0; p.downTime[s] = 0; p.lastTime[s] = 0; p.frameX[s] = 0; p.frameY[s] = 0;
  if (p.mouse === s) p.mouse = -1;
}

/** Start of a frame: frees slots that ended last frame and clears per-frame fields. */
export function beginPointerFrame(p              )       {
  for (let s = 0; s < p.capacity; s++) {
    if (!p.used[s]) continue;
    if (p.ended[s]) { freeSlot(p, s); continue; }
    p.pressed[s] = 0; p.released[s] = 0; p.began[s] = 0; p.lifted[s] = 0; p.cancelled[s] = 0;
    p.dx[s] = 0; p.dy[s] = 0; p.moveX[s] = 0; p.moveY[s] = 0;
    p.frameX[s] = p.x[s]; p.frameY[s] = p.y[s];
  }
  p.samples.count = 0;
  p.wheelX = 0; p.wheelY = 0; p.wheelZ = 0; p.zoom = 0; p.coalesced = 0;
}

/** Slot of a live (not ended) pointer, or −1. */
export function findSlot(p              , id        )         {
  for (let s = 0; s < p.capacity; s++) if (p.used[s] && !p.ended[s] && p.id[s] === id) return s;
  return -1;
}

function allocSlot(p              , id        , type        )         {
  for (let s = 0; s < p.capacity; s++) {
    if (p.used[s]) continue;
    p.used[s] = 1; p.id[s] = id; p.type[s] = type; p.owner[s] = 0;
    p.buttons[s] = 0; p.pressed[s] = 0; p.released[s] = 0; p.contact[s] = 0;
    p.began[s] = 0; p.lifted[s] = 0; p.ended[s] = 0; p.cancelled[s] = 0; p.inside[s] = 0;
    p.dx[s] = 0; p.dy[s] = 0; p.moveX[s] = 0; p.moveY[s] = 0;
    if (type === POINTER_MOUSE) p.mouse = s;
    return s;
  }
  return -1;
}

/** Appends a sample at d[o], d[o + 1] (x, y) with pressure d[o + po]. */
function sample(p              , s        , d              , o        , po        )       {
  const b = p.samples;
  if (b.count >= b.capacity) { b.dropped++; return; }
  const i = b.count++;
  b.slot[i] = s; b.x[i] = d[o]; b.y[i] = d[o + 1]; b.pressure[i] = d[o + po]; b.time[i] = p.clock[0];
}

/** Moves slot s to the position at d[o], d[o + 1]. */
function setPosition(p              , s        , d              , o        )       {
  if (!p.used[s]) return;
  const x = d[o], y = d[o + 1];
  p.dx[s] += x - p.x[s];
  p.dy[s] += y - p.y[s];
  p.x[s] = x; p.y[s] = y;
  updateNdc(p, s);
}

function updateNdc(p              , s        )       {
  const x = p.x[s], y = p.y[s], w = p.areaWidth, h = p.areaHeight;
  p.ndcX[s] = w > 0 ? (x / w) * 2 - 1 : 0;
  p.ndcY[s] = h > 0 ? 1 - (y / h) * 2 : 0;
  p.inside[s] = x >= 0 && y >= 0 && x < w && y < h ? 1 : 0;
}

function copyFields(p              , s        , d              , o        )       {
  p.primary[s] = d[o + P_PRIMARY];
  p.pressure[s] = d[o + P_PRESSURE];
  p.tiltX[s] = d[o + P_TILT_X]; p.tiltY[s] = d[o + P_TILT_Y]; p.twist[s] = d[o + P_TWIST];
  p.width[s] = d[o + P_WIDTH]; p.height[s] = d[o + P_HEIGHT];
}

function setButtons(p              , s        , mask        )       {
  const old = p.buttons[s];
  p.pressed[s] |= mask & ~old;
  p.released[s] |= old & ~mask;
  p.buttons[s] = mask;
  const contact = mask !== 0 ? 1 : 0;
  if (contact && !p.contact[s]) {
    p.began[s] = 1; p.downX[s] = p.x[s]; p.downY[s] = p.y[s]; p.downTime[s] = p.clock[0];
  } else if (!contact && p.contact[s]) {
    p.lifted[s] = 1;
    if (p.type[s] === POINTER_TOUCH) p.ended[s] = 1;
  }
  p.contact[s] = contact;
}

/** Pointer down, move and up records share one path: position, fields, then buttons. */
export function applyPointer(p              , kind                        , id        , d              , o        )         {
  let s = findSlot(p, id);
  const type = d[o + P_TYPE];
  if (s < 0) {
    // A move from a hovering mouse or pen creates its slot; a touch must begin with a down.
    if (kind === 'up' || (kind === 'move' && type === POINTER_TOUCH)) return -1;
    s = allocSlot(p, id, type);
    if (s < 0) return -1;
    p.x[s] = d[o + P_X]; p.y[s] = d[o + P_Y]; p.frameX[s] = p.x[s]; p.frameY[s] = p.y[s];
  }
  setPosition(p, s, d, o + P_X);
  copyFields(p, s, d, o);
  p.moveX[s] += d[o + P_MOVE_X];
  p.moveY[s] += d[o + P_MOVE_Y];
  p.lastTime[s] = p.clock[0];
  let mask = d[o + P_BUTTONS];
  // A touch is in contact from its down to its up whatever `buttons` says (some
  // browsers report 0 on touch moves); pens report hover through `buttons`, and an
  // up always ends contact.
  if (p.type[s] === POINTER_TOUCH) mask = kind === 'up' ? 0 : mask | 1;
  else if (kind === 'up' && p.type[s] !== POINTER_MOUSE) mask = 0;
  setButtons(p, s, mask);
  sample(p, s, d, o + P_X, P_PRESSURE - P_X);
  return s;
}

/** A coalesced sample: d[o] = x, d[o + 1] = y, d[o + 2] = pressure. */
export function applyPointerSample(p              , id        , d              , o        )       {
  const s = findSlot(p, id);
  if (s < 0) return;
  sample(p, s, d, o, 2);
  p.coalesced++;
}

export function applyPointerCancel(p              , id        )       {
  const s = findSlot(p, id);
  if (s < 0) return;
  cancelSlot(p, s);
}

function cancelSlot(p              , s        )       {
  p.released[s] |= p.buttons[s];
  p.buttons[s] = 0;
  p.cancelled[s] = 1;
  if (p.contact[s]) p.lifted[s] = 1;
  p.contact[s] = 0;
  p.lastTime[s] = p.clock[0];
  // The mouse slot survives (it keeps hovering); everything else ends.
  p.ended[s] = p.type[s] === POINTER_MOUSE ? 0 : 1;
}

export function applyPointerLeave(p              , id        )       {
  const s = findSlot(p, id);
  if (s < 0) return;
  p.inside[s] = 0;
  // A pen out of range ends; a touch has already ended with its up.
  if (p.type[s] === POINTER_PEN && !p.contact[s]) p.ended[s] = 1;
}

/** Focus loss: every contact is cancelled and mouse buttons are released. */
export function cancelAllPointers(p              )       {
  for (let s = 0; s < p.capacity; s++) {
    if (!p.used[s] || p.ended[s]) continue;
    if (p.type[s] === POINTER_MOUSE) {
      if (p.buttons[s]) { p.released[s] |= p.buttons[s]; p.buttons[s] = 0; p.contact[s] = 0; p.lifted[s] = 1; p.cancelled[s] = 1; }
    } else cancelSlot(p, s);
  }
}

/** An unprevented context menu swallows the matching button-up on some platforms. */
export function releaseMouseButtons(p              )       {
  const s = p.mouse;
  if (s < 0 || !p.buttons[s]) return;
  p.released[s] |= p.buttons[s];
  p.buttons[s] = 0;
  p.contact[s] = 0;
  p.lifted[s] = 1;
}

export function syncPointer(p              , id        , d              , o        )       {
  let s = findSlot(p, id);
  if (s < 0) s = allocSlot(p, id, d[o + P_TYPE]);
  if (s < 0) return;
  p.x[s] = d[o + P_X]; p.y[s] = d[o + P_Y]; p.frameX[s] = p.x[s]; p.frameY[s] = p.y[s];
  updateNdc(p, s);
  p.dx[s] = 0; p.dy[s] = 0;
  copyFields(p, s, d, o);
  p.buttons[s] = d[o + P_BUTTONS];
  p.contact[s] = p.buttons[s] !== 0 ? 1 : 0;
  p.downX[s] = p.x[s]; p.downY[s] = p.y[s];
  p.owner[s] = d[o + P_BUTTON];
}

export function setPointerArea(p              , width        , height        , dpr        )       {
  p.areaWidth = width; p.areaHeight = height; p.dpr = dpr;
  for (let s = 0; s < p.capacity; s++) if (p.used[s]) updateNdc(p, s);
}

/** Counts active pointers and touches (end of frame). */
export function countPointers(p              )       {
  let a = 0, t = 0;
  for (let s = 0; s < p.capacity; s++) {
    if (!p.used[s]) continue;
    if (p.type[s] !== POINTER_MOUSE || p.contact[s]) a++;
    if (p.type[s] === POINTER_TOUCH && !p.ended[s]) t++;
  }
  p.active = a; p.touches = t;
}

export function resetPointers(p              )       {
  for (let s = 0; s < p.capacity; s++) freeSlot(p, s);
  p.pressed.fill(0); p.released.fill(0); p.began.fill(0); p.lifted.fill(0);
  p.dx.fill(0); p.dy.fill(0); p.moveX.fill(0); p.moveY.fill(0);
  p.samples.count = 0;
  p.mouse = -1; p.active = 0; p.touches = 0;
  p.wheelX = 0; p.wheelY = 0; p.wheelZ = 0; p.zoom = 0; p.coalesced = 0;
}
