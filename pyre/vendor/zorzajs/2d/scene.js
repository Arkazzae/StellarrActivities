import { fail } from '../core/assert.js';
import { handleSplit, nextGeneration } from '../core/handle.js';
import { acquire, createIndexPool, release as freeSlot,                } from '../core/pool.js';
import { releaseScope,                } from '../gpu/resources.js';
import { finite32 } from './camera.js';
import { QUAD_FLOATS } from './quad.js';

                                                      
/** Linear RGB with straight alpha, all components in [0, 1]. */
                                                                            
                                                                              
                                                     
                                                             
                  
 

                                                                                 
                                  
                     
                    
             
             
                 
                  
                                            
                 
                                                                             
                  
                  
                 
                 
 
                                
             
             
             
             
                                                                             
                 
                  
                 
 

                                 
                          
                        
                                                           
                                                          
 

/** Item handles are scoped to this scene. Higher layers draw later, then insertion order breaks ties. */
                          
                              
                                              
                                                                                                        
                                                                            
                                                                                                                
                                                                                             
                                          
                                                                                                
                                                                             
                                                
                               
                  
 

                                                  
                               
                               
                                           
                                   
                                            
                                   
                
 

const WHITE          = [1, 1, 1, 1];
const REGION = 6;
const TINT = 10;

export function validColor(r        , g        , b        , a        )          {
  return r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1 && a >= 0 && a <= 1;
}

function checkLayer(layer        )       {
  if ((layer | 0) !== layer) fail('2D layer: expected a signed 32-bit integer');
}

function checkSprite(x        , y        , width        , height        , angle        , pivotX        , pivotY        )       {
  if (!finite32(x) || !finite32(y) || !finite32(width) || !finite32(height) || !Number.isFinite(angle) ||
    Math.fround(width) <= 0 || Math.fround(height) <= 0 || !(pivotX >= 0 && pivotX <= 1 && pivotY >= 0 && pivotY <= 1) ||
    !finite32(Math.abs(x) + width + height) || !finite32(Math.abs(y) + width + height)) {
    fail('2D sprite: expected finite coordinates, positive size and a pivot in [0, 1]');
  }
}

function checkRegion(texture           , x        , y        , width        , height        )       {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(width) || !Number.isInteger(height) ||
    x < 0 || y < 0 || width < 1 || height < 1 || x + width > texture.width || y + height > texture.height) {
    fail('2D sprite: pixel region lies outside the texture');
  }
}

function checkLine(x0        , y0        , x1        , y1        , width        )       {
  if (!finite32(x0) || !finite32(y0) || !finite32(x1) || !finite32(y1) || !finite32(width) || Math.fround(width) <= 0 ||
    !finite32(Math.abs(x0) + Math.abs(x1) + width) || !finite32(Math.abs(y0) + Math.abs(y1) + width)) {
    fail('2D line: expected finite endpoints and positive width');
  }
}

export class DrawScene                    {
           mem           ;
           buffer           ;
           clear              ;
           upload                           ;
           batchStart             ;
           batchGroup                         ;
  batchCount = 0;
  visible = 0;
  #destroyed = false;
  #dirty = true;
           #bounds = new Float64Array(4);
           #slots           ;
           #handles             ;
           #generations             ;
           #slotBits        ;
           #slotMask        ;
           #genLimit        ;
           #order             ;
           #layers            ;
           #creation              ;
           #quads              ;
           #spriteLayout              ; // pivotX, pivotY, width, height per slot
           #textures                          ;
           #textureLookup                                       ;
           #white               ;
           #onDestroy                            ;
           #spriteCapacity        ;
           #lineCapacity        ;
  #spriteCount = 0;
  #serial = 0;

  constructor(
    mem           , buffer           , clear              , spriteCapacity        , lineCapacity        ,
    textureLookup                                       , white               , onDestroy                            ,
  ) {
    const capacity = spriteCapacity + lineCapacity;
    this.mem = mem;
    this.buffer = buffer;
    this.clear = clear;
    this.upload = new Float32Array(capacity * QUAD_FLOATS);
    this.batchStart = new Uint32Array(capacity);
    this.batchGroup = Array                     (capacity).fill(null);
    this.#slots = createIndexPool(capacity);
    this.#handles = new Uint32Array(capacity);
    this.#generations = new Uint32Array(capacity);
    const split = handleSplit(capacity);
    this.#slotBits = split.slotBits;
    this.#slotMask = (1 << split.slotBits) - 1;
    this.#genLimit = split.genLimit;
    this.#order = new Uint32Array(capacity);
    this.#layers = new Int32Array(capacity);
    this.#creation = new Float64Array(capacity);
    this.#quads = new Float32Array(capacity * QUAD_FLOATS);
    this.#spriteLayout = new Float64Array(capacity * 4);
    this.#textures = Array                      (capacity).fill(null);
    this.#textureLookup = textureLookup;
    this.#white = white;
    this.#onDestroy = onDestroy;
    this.#spriteCapacity = spriteCapacity;
    this.#lineCapacity = lineCapacity;
  }

  get destroyed()          { return this.#destroyed; }

  #checkOpen()       {
    if (this.#destroyed) fail('2D scene was destroyed');
  }

  #slot(handle        )         {
    this.#checkOpen();
    const slot = handle & this.#slotMask;
    if (handle === 0 || this.#handles[slot] !== handle) fail('2D scene: stale or invalid item handle');
    return slot;
  }

  #insert(slot        , count        )       {
    // Keep insertion order even when a layer changes or a removed slot is reused.
    const layer = this.#layers[slot], serial = this.#creation[slot];
    let low = 0, high = count;
    while (low < high) {
      const middle = (low + high) >>> 1, other = this.#order[middle];
      const otherLayer = this.#layers[other];
      if (otherLayer < layer || (otherLayer === layer && this.#creation[other] < serial)) low = middle + 1;
      else high = middle;
    }
    this.#order.copyWithin(low + 1, low, count);
    this.#order[low] = slot;
    this.#dirty = true;
  }

  #allocate(texture               , layer        )         {
    const slot = acquire(this.#slots);
    if (slot < 0) fail('2D scene capacity exceeded');
    const generation = nextGeneration(this.#generations[slot], this.#genLimit);
    this.#generations[slot] = generation;
    this.#handles[slot] = (generation << this.#slotBits) | slot;
    this.#layers[slot] = layer;
    this.#creation[slot] = this.#serial++;
    this.#textures[slot] = texture;
    texture.users++;
    this.#insert(slot, this.#slots.count - 1);
    return slot;
  }

  #writeQuad(slot        , x        , y        , xx        , xy        , yx        , yy        )       {
    const o = slot * QUAD_FLOATS, q = this.#quads;
    q[o] = x; q[o + 1] = y; q[o + 2] = xx; q[o + 3] = xy; q[o + 4] = yx; q[o + 5] = yy;
    this.#dirty = true;
  }

  #writeRegion(slot        , texture           , x        , y        , width        , height        )       {
    const o = slot * QUAD_FLOATS + REGION, q = this.#quads;
    q[o] = x / texture.width; q[o + 1] = y / texture.height;
    q[o + 2] = width / texture.width; q[o + 3] = height / texture.height;
    this.#dirty = true;
  }

  #writeTint(slot        , r        , g        , b        , a        )       {
    const o = slot * QUAD_FLOATS + TINT, q = this.#quads;
    q[o] = r; q[o + 1] = g; q[o + 2] = b; q[o + 3] = a;
    this.#dirty = true;
  }

  #writeSprite(slot        , x        , y        , width        , height        , angle        )       {
    const layout = slot * 4, px = this.#spriteLayout[layout], py = this.#spriteLayout[layout + 1];
    this.#spriteLayout[layout + 2] = width; this.#spriteLayout[layout + 3] = height;
    const c = Math.cos(angle), s = Math.sin(angle);
    const xx = c * width, xy = s * width, yx = -s * height, yy = c * height;
    this.#writeQuad(slot, x - px * xx - py * yx, y - px * xy - py * yy, xx, xy, yx, yy);
  }

  addSprite(options                 )         {
    this.#checkOpen();
    if (this.#spriteCount >= this.#spriteCapacity) fail('2D scene sprite capacity exceeded');
    const texture = this.#textureLookup.get(options.texture);
    if (!texture) fail('2D sprite: texture is destroyed or belongs to another engine');
    const rx = options.region?.x ?? 0, ry = options.region?.y ?? 0;
    const rw = options.region?.width ?? texture.width, rh = options.region?.height ?? texture.height;
    checkRegion(texture, rx, ry, rw, rh);
    const x = options.x ?? 0, y = options.y ?? 0, width = options.width ?? rw, height = options.height ?? rh;
    const angle = options.angle ?? 0, px = options.pivotX ?? 0, py = options.pivotY ?? 0;
    const layer = options.layer ?? 0, tint = options.tint ?? WHITE;
    checkLayer(layer);
    checkSprite(x, y, width, height, angle, px, py);
    if (!validColor(tint[0], tint[1], tint[2], tint[3])) fail('2D tint: expected RGBA components in [0, 1]');
    const slot = this.#allocate(texture, layer);
    this.#spriteCount++;
    this.#spriteLayout[slot * 4] = px; this.#spriteLayout[slot * 4 + 1] = py;
    this.#writeSprite(slot, x, y, width, height, angle);
    this.#writeRegion(slot, texture, rx, ry, rw, rh);
    this.#writeTint(slot, tint[0], tint[1], tint[2], tint[3]);
    return this.#handles[slot];
  }

  setSpritePose(handle        , x        , y        , angle = 0)       {
    const slot = this.#slot(handle), layout = slot * 4;
    if (this.#textures[slot] === this.#white) fail('2D scene: expected a sprite handle');
    const width = this.#spriteLayout[layout + 2], height = this.#spriteLayout[layout + 3];
    checkSprite(x, y, width, height, angle, this.#spriteLayout[layout], this.#spriteLayout[layout + 1]);
    this.#writeSprite(slot, x, y, width, height, angle);
  }

  setSpriteTransform(handle        , x        , y        , width        , height        , angle = 0)       {
    const slot = this.#slot(handle);
    if (this.#textures[slot] === this.#white) fail('2D scene: expected a sprite handle');
    checkSprite(x, y, width, height, angle, this.#spriteLayout[slot * 4], this.#spriteLayout[slot * 4 + 1]);
    this.#writeSprite(slot, x, y, width, height, angle);
  }

  setSpriteRegion(handle        , x        , y        , width        , height        )       {
    const slot = this.#slot(handle), texture = this.#textures[slot] ;
    if (texture === this.#white) fail('2D scene: expected a sprite handle');
    checkRegion(texture, x, y, width, height);
    this.#writeRegion(slot, texture, x, y, width, height);
  }

  #writeLine(slot        , x0        , y0        , x1        , y1        , width        )       {
    const dx = x1 - x0, dy = y1 - y0, length = Math.hypot(dx, dy);
    if (length === 0) {
      this.#writeQuad(slot, x0 - width / 2, y0 - width / 2, width, 0, 0, width);
      return;
    }
    const nx = -dy / length * width, ny = dx / length * width;
    this.#writeQuad(slot, x0 - nx / 2, y0 - ny / 2, dx, dy, nx, ny);
  }

  addLine(options               )         {
    this.#checkOpen();
    if (this.#slots.count - this.#spriteCount >= this.#lineCapacity) fail('2D scene line capacity exceeded');
    const { x0, y0, x1, y1, width = 1, color = WHITE, layer = 0 } = options;
    checkLayer(layer);
    checkLine(x0, y0, x1, y1, width);
    if (!validColor(color[0], color[1], color[2], color[3])) fail('2D tint: expected RGBA components in [0, 1]');
    const slot = this.#allocate(this.#white, layer);
    this.#writeLine(slot, x0, y0, x1, y1, width);
    this.#writeRegion(slot, this.#white, 0, 0, 1, 1);
    this.#writeTint(slot, color[0], color[1], color[2], color[3]);
    return this.#handles[slot];
  }

  setLine(handle        , x0        , y0        , x1        , y1        , width = 1)       {
    const slot = this.#slot(handle);
    if (this.#textures[slot] !== this.#white) fail('2D scene: expected a line handle');
    checkLine(x0, y0, x1, y1, width);
    this.#writeLine(slot, x0, y0, x1, y1, width);
  }

  setTint(handle        , r        , g        , b        , a = 1)       {
    const slot = this.#slot(handle);
    if (!validColor(r, g, b, a)) fail('2D tint: expected RGBA components in [0, 1]');
    this.#writeTint(slot, r, g, b, a);
  }

  setLayer(handle        , layer        )       {
    const slot = this.#slot(handle);
    checkLayer(layer);
    if (this.#layers[slot] === layer) return;
    this.#layers[slot] = layer;
    const index = this.#order.indexOf(slot);
    this.#order.copyWithin(index, index + 1, this.#slots.count);
    this.#insert(slot, this.#slots.count - 1);
  }

  remove(handle        )       {
    const slot = this.#slot(handle), texture = this.#textures[slot] ;
    const index = this.#order.indexOf(slot);
    this.#order.copyWithin(index, index + 1, this.#slots.count);
    this.#handles[slot] = 0;
    this.#textures[slot] = null;
    texture.users--;
    if (texture !== this.#white) this.#spriteCount--;
    freeSlot(this.#slots, slot);
    this.#dirty = true;
  }

  prepare(x0        , y0        , x1        , y1        )          {
    const bounds = this.#bounds;
    if (!this.#dirty && bounds[0] === x0 && bounds[1] === y0 && bounds[2] === x1 && bounds[3] === y1) return false;
    bounds[0] = x0; bounds[1] = y0; bounds[2] = x1; bounds[3] = y1;
    this.#dirty = false;
    const q = this.#quads;
    let visible = 0, batches = 0, previous                      = null;
    for (let i = 0; i < this.#slots.count; i++) {
      const slot = this.#order[i], o = slot * QUAD_FLOATS;
      const x = q[o], y = q[o + 1], xx = q[o + 2], xy = q[o + 3], yx = q[o + 4], yy = q[o + 5];
      if (x + Math.max(0, xx) + Math.max(0, yx) < x0 || x + Math.min(0, xx) + Math.min(0, yx) > x1 ||
        y + Math.max(0, xy) + Math.max(0, yy) < y0 || y + Math.min(0, xy) + Math.min(0, yy) > y1) continue;
      const group = this.#textures[slot] .group;
      if (group !== previous) {
        this.batchStart[batches] = visible;
        this.batchGroup[batches++] = group;
        previous = group;
      }
      const start = visible++ * QUAD_FLOATS;
      for (let j = 0; j < QUAD_FLOATS; j++) this.upload[start + j] = q[o + j];
    }
    this.batchGroup.fill(null, batches, this.batchCount);
    this.batchCount = batches;
    this.visible = visible;
    return true;
  }

  destroy()       {
    if (this.#destroyed) return;
    this.#destroyed = true;
    for (let i = 0; i < this.#slots.count; i++) this.#textures[this.#order[i]] .users--;
    this.#textures.fill(null);
    this.batchGroup.fill(null);
    releaseScope(this.mem);
    this.#onDestroy(this);
  }
}
