// Picking without a physics engine: a world-space ray from a pointer and a
// camera, tests against shapes held in typed arrays, and hover / drag state
// machines for board and puzzle games.
//
// Rays are Float32Array(6) [origin, direction] as in core/math/ray.ts; the
// origin lies on the near plane and the direction is unit length, so hit
// distances are metres from the near plane along the view ray.

import * as ray from '../core/math/ray.js';
                                                 
import { Key, MASK_ALL_POINTERS, MASK_MOUSE, MASK_PEN, MASK_TOUCH, OWNER_DRAG, POINTER_MOUSE, POINTER_PEN } from './codes.js';
                                        

export const SHAPE_SPHERE = 1;
export const SHAPE_BOX = 2;
export const SHAPE_OBB = 3;
export const SHAPE_PLANE = 4;
/** Floats per shape in a PickList: sphere cx cy cz r; box min xyz max xyz; obb centre xyz half xyz quat xyzw; plane nx ny nz d. */
export const SHAPE_STRIDE = 10;

                      
                                           
                
                                                         
             
               
                                                                
            
                               
                                
 

export function createHit()      {
  return { index: -1, id: -1, kind: 0, t: Infinity, point: new Float32Array(3), normal: new Float32Array(3) };
}

export function resetHit(h     )      {
  h.index = -1; h.id = -1; h.kind = 0; h.t = Infinity;
  return h;
}

// The tests below read their inputs from arrays and write results into scratch
// arrays rather than taking or returning numbers: V8 boxes a double passed to or
// returned from a function it does not inline, which would allocate per shape per frame.
const res = new Float64Array(1);          // t of the last successful test
const nrm = new Float32Array(3);          // its normal
const localRay = new Float64Array(6);     // ray in an oriented box's frame
const localBox = new Float64Array(6);     // that box, as min/max
const ZERO2 = new Float32Array(2);
const downNdcX = new Float32Array(1), downNdcY = new Float32Array(1);

function record(h     , r                   , index        , id        , kind        )       {
  const t = res[0];
  h.t = t; h.index = index; h.id = id; h.kind = kind;
  h.point[0] = r[0] + r[3] * t; h.point[1] = r[1] + r[4] * t; h.point[2] = r[2] + r[5] * t;
  h.normal[0] = nrm[0]; h.normal[1] = nrm[1]; h.normal[2] = nrm[2];
}

/** Ray r through NDC (xs[i], ys[i]): ray.fromNdc reading its coordinates from arrays. */
function ndcRay(out              , m                   , xs                   , ys                   , i        )       {
  const x = xs[i], y = ys[i];
  let w = m[3] * x + m[7] * y + m[11] + m[15];
  const nx = (m[0] * x + m[4] * y + m[8] + m[12]) / w;
  const ny = (m[1] * x + m[5] * y + m[9] + m[13]) / w;
  const nz = (m[2] * x + m[6] * y + m[10] + m[14]) / w;
  w = m[3] * x + m[7] * y + m[11] * 0.5 + m[15];
  const dx = (m[0] * x + m[4] * y + m[8] * 0.5 + m[12]) / w - nx;
  const dy = (m[1] * x + m[5] * y + m[9] * 0.5 + m[13]) / w - ny;
  const dz = (m[2] * x + m[6] * y + m[10] * 0.5 + m[14]) / w - nz;
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
  out[0] = nx; out[1] = ny; out[2] = nz; out[3] = dx / l; out[4] = dy / l; out[5] = dz / l;
}

/** Sphere (cx, cy, cz, r) at d[o]: nearest t ≥ 0 into res[0] and the normal into nrm. */
function sphereAt(r                   , d                   , o        )          {
  const cx = d[o], cy = d[o + 1], cz = d[o + 2], rad = d[o + 3];
  const ox = r[0] - cx, oy = r[1] - cy, oz = r[2] - cz, dx = r[3], dy = r[4], dz = r[5];
  const a = dx * dx + dy * dy + dz * dz, b = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - rad * rad;
  const disc = b * b - a * c;
  if (disc < 0 || a === 0) return false;
  const sq = Math.sqrt(disc);
  let t = (-b - sq) / a;
  if (t < 0) t = (-b + sq) / a;
  if (t < 0) return false;
  res[0] = t;
  const inv = 1 / rad;
  nrm[0] = (r[0] + dx * t - cx) * inv; nrm[1] = (r[1] + dy * t - cy) * inv; nrm[2] = (r[2] + dz * t - cz) * inv;
  return true;
}

/** Slab test of ray rr against the box min = b[o..o+2], max = b[o+3..o+5]; entry t into res[0], entry face into nrm (t = 0 inside). */
function slabAt(rr                   , b                   , o        )          {
  let tmin = 0, tmax = Infinity, axis = -1, sign = 0;
  for (let k = 0; k < 3; k++) {
    const ok = rr[k], dk = rr[3 + k], lo = b[o + k], hi = b[o + 3 + k];
    if (dk === 0) { if (ok < lo || ok > hi) return false; continue; }
    const inv = 1 / dk;
    let t0 = (lo - ok) * inv, t1 = (hi - ok) * inv, sg = -1;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; sg = 1; }
    if (t0 > tmin) { tmin = t0; axis = k; sign = sg; }
    if (t1 < tmax) tmax = t1;
    if (tmin > tmax) return false;
  }
  res[0] = tmin;
  nrm[0] = 0; nrm[1] = 0; nrm[2] = 0;
  if (axis < 0) { // origin inside: face the ray
    const dx = rr[3], dy = rr[4], dz = rr[5];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    nrm[0] = -dx / l; nrm[1] = -dy / l; nrm[2] = -dz / l;
  } else nrm[axis] = sign;
  return true;
}

/** Oriented box (centre, half extents, unit quaternion) at d[o]. */
function obbAt(r                   , d                   , o        )          {
  const cx = d[o], cy = d[o + 1], cz = d[o + 2];
  const qx = -d[o + 6], qy = -d[o + 7], qz = -d[o + 8], qw = d[o + 9];
  // Origin and direction into the box frame (rotation by the conjugate).
  let vx = r[0] - cx, vy = r[1] - cy, vz = r[2] - cz;
  let tx = 2 * (qy * vz - qz * vy), ty = 2 * (qz * vx - qx * vz), tz = 2 * (qx * vy - qy * vx);
  localRay[0] = vx + qw * tx + (qy * tz - qz * ty);
  localRay[1] = vy + qw * ty + (qz * tx - qx * tz);
  localRay[2] = vz + qw * tz + (qx * ty - qy * tx);
  vx = r[3]; vy = r[4]; vz = r[5];
  tx = 2 * (qy * vz - qz * vy); ty = 2 * (qz * vx - qx * vz); tz = 2 * (qx * vy - qy * vx);
  localRay[3] = vx + qw * tx + (qy * tz - qz * ty);
  localRay[4] = vy + qw * ty + (qz * tx - qx * tz);
  localRay[5] = vz + qw * tz + (qx * ty - qy * tx);
  localBox[0] = -d[o + 3]; localBox[1] = -d[o + 4]; localBox[2] = -d[o + 5];
  localBox[3] = d[o + 3]; localBox[4] = d[o + 4]; localBox[5] = d[o + 5];
  if (!slabAt(localRay, localBox, 0)) return false;
  // Normal back to world space (rotation by q).
  const px = -qx, py = -qy, pz = -qz;
  vx = nrm[0]; vy = nrm[1]; vz = nrm[2];
  tx = 2 * (py * vz - pz * vy); ty = 2 * (pz * vx - px * vz); tz = 2 * (px * vy - py * vx);
  nrm[0] = vx + qw * tx + (py * tz - pz * ty);
  nrm[1] = vy + qw * ty + (pz * tx - px * tz);
  nrm[2] = vz + qw * tz + (px * ty - py * tx);
  return true;
}

/** Plane n·p + d = 0 at d[o] (both sides): t ≥ 0 into res[0], the normal facing the ray into nrm. */
function planeAt(r                   , d                   , o        )          {
  const nx = d[o], ny = d[o + 1], nz = d[o + 2];
  const denom = nx * r[3] + ny * r[4] + nz * r[5];
  if (denom === 0) return false;
  const t = -(nx * r[0] + ny * r[1] + nz * r[2] + d[o + 3]) / denom;
  if (t < 0) return false;
  res[0] = t;
  const sg = denom < 0 ? 1 : -1;
  nrm[0] = nx * sg; nrm[1] = ny * sg; nrm[2] = nz * sg;
  return true;
}

// ---------------------------------------------------------------- rays

export const rayFromNdc = ray.fromNdc;

/** Ray through CSS pixel (x, y) of an element of size width × height (y down). */
export function rayFromCss(out              , x        , y        , width        , height        , invViewProj                   )               {
  const nx = width > 0 ? (x / width) * 2 - 1 : 0;
  const ny = height > 0 ? 1 - (y / height) * 2 : 0;
  return ray.fromNdc(out, invViewProj, nx, ny);
}

/** Ray through pointer slot `slot`. Returns false (out untouched) when the slot is empty. */
export function rayFromPointer(out              , input       , slot        , invViewProj                   )          {
  const p = input.pointers;
  if (slot < 0 || slot >= p.capacity || !p.used[slot]) return false;
  ndcRay(out, invViewProj, p.ndcX, p.ndcY, slot);
  return true;
}

/** Same, with the camera's inverse view-projection (camera.ts keeps it current in updateCamera). */
export function rayFromCamera(out              , input       , slot        , camera        )          {
  return rayFromPointer(out, input, slot, camera.invViewProj);
}

// ---------------------------------------------------------------- shape arrays

/** Spheres (cx, cy, cz, r) at `stride` floats each. Updates `hit` when a sphere is nearer; returns its index or −1. */
export function raycastSpheres(r                   , data                   , count        , hit     , stride = 4)         {
  let best = -1;
  for (let i = 0; i < count; i++) {
    if (!sphereAt(r, data, i * stride) || res[0] >= hit.t) continue;
    record(hit, r, i, i, SHAPE_SPHERE);
    best = i;
  }
  return best;
}

/** Axis-aligned boxes (min xyz, max xyz) at `stride` floats each. */
export function raycastBoxes(r                   , data                   , count        , hit     , stride = 6)         {
  let best = -1;
  for (let i = 0; i < count; i++) {
    if (!slabAt(r, data, i * stride) || res[0] >= hit.t) continue;
    record(hit, r, i, i, SHAPE_BOX);
    best = i;
  }
  return best;
}

/** Oriented boxes (centre xyz, half extents xyz, unit quaternion xyzw) at `stride` floats each. */
export function raycastObbs(r                   , data                   , count        , hit     , stride = 10)         {
  let best = -1;
  for (let i = 0; i < count; i++) {
    if (!obbAt(r, data, i * stride) || res[0] >= hit.t) continue;
    record(hit, r, i, i, SHAPE_OBB);
    best = i;
  }
  return best;
}

/** Planes n·p + d = 0 (unit n) at `stride` floats each; both sides hit, the normal faces the ray. */
export function raycastPlanes(r                   , data                   , count        , hit     , stride = 4)         {
  let best = -1;
  for (let i = 0; i < count; i++) {
    if (!planeAt(r, data, i * stride) || res[0] >= hit.t) continue;
    record(hit, r, i, i, SHAPE_PLANE);
    best = i;
  }
  return best;
}

// ---------------------------------------------------------------- pick lists

                           
                            
                
                            
                              
                          
                                                             
                             
                               
                               
 

export function createPickList(capacity        )           {
  return {
    capacity, count: 0, kind: new Uint8Array(capacity), data: new Float32Array(capacity * SHAPE_STRIDE),
    id: new Int32Array(capacity), mask: new Uint32Array(capacity), enabled: new Uint8Array(capacity),
  };
}

function addShape(l          , kind        , id        , mask        )         {
  if (l.count >= l.capacity) throw new Error('pick list is full');
  const i = l.count++;
  l.kind[i] = kind; l.id[i] = id; l.mask[i] = mask >>> 0; l.enabled[i] = 1;
  return i;
}

export function addSphere(l          , id        , cx        , cy        , cz        , radius        , mask = 1)         {
  const i = addShape(l, SHAPE_SPHERE, id, mask);
  setSphere(l, i, cx, cy, cz, radius);
  return i;
}
export function setSphere(l          , i        , cx        , cy        , cz        , radius        )       {
  const o = i * SHAPE_STRIDE, d = l.data;
  d[o] = cx; d[o + 1] = cy; d[o + 2] = cz; d[o + 3] = radius;
}
export function addBox(l          , id        , minX        , minY        , minZ        , maxX        , maxY        , maxZ        , mask = 1)         {
  const i = addShape(l, SHAPE_BOX, id, mask);
  setBox(l, i, minX, minY, minZ, maxX, maxY, maxZ);
  return i;
}
export function setBox(l          , i        , minX        , minY        , minZ        , maxX        , maxY        , maxZ        )       {
  const o = i * SHAPE_STRIDE, d = l.data;
  d[o] = minX; d[o + 1] = minY; d[o + 2] = minZ; d[o + 3] = maxX; d[o + 4] = maxY; d[o + 5] = maxZ;
}
export function addObb(l          , id        , cx        , cy        , cz        , hx        , hy        , hz        ,
  qx = 0, qy = 0, qz = 0, qw = 1, mask = 1)         {
  const i = addShape(l, SHAPE_OBB, id, mask);
  setObb(l, i, cx, cy, cz, hx, hy, hz, qx, qy, qz, qw);
  return i;
}
export function setObb(l          , i        , cx        , cy        , cz        , hx        , hy        , hz        ,
  qx        , qy        , qz        , qw        )       {
  const o = i * SHAPE_STRIDE, d = l.data;
  d[o] = cx; d[o + 1] = cy; d[o + 2] = cz; d[o + 3] = hx; d[o + 4] = hy; d[o + 5] = hz;
  d[o + 6] = qx; d[o + 7] = qy; d[o + 8] = qz; d[o + 9] = qw;
}
export function addPlane(l          , id        , nx        , ny        , nz        , d        , mask = 1)         {
  const i = addShape(l, SHAPE_PLANE, id, mask);
  const o = i * SHAPE_STRIDE;
  l.data[o] = nx; l.data[o + 1] = ny; l.data[o + 2] = nz; l.data[o + 3] = d;
  return i;
}

/** Nearest enabled shape whose mask intersects `mask`. Resets and fills `hit`; returns the shape index or −1. */
export function pick(l          , r                   , hit     , mask = 0xffffffff)         {
  resetHit(hit);
  const d = l.data;
  for (let i = 0; i < l.count; i++) {
    if (!l.enabled[i] || (l.mask[i] & mask) === 0) continue;
    const o = i * SHAPE_STRIDE, kind = l.kind[i];
    const ok = kind === SHAPE_SPHERE ? sphereAt(r, d, o) : kind === SHAPE_BOX ? slabAt(r, d, o) : kind === SHAPE_OBB ? obbAt(r, d, o) : kind === SHAPE_PLANE ? planeAt(r, d, o) : false;
    if (ok && res[0] < hit.t) record(hit, r, i, l.id[i], kind);
  }
  return hit.index;
}

// ---------------------------------------------------------------- hover

                        
                                                            
             
                 
                
                                                                                            
                   
                  
               
                    
                             
                                                                                          
                                                              
 

/** Hover follows the mouse; without one, a touch or pen in contact. */
export function createHover(input       , list          )        {
  const p = input.pointers;
  const h        = {
    id: -1, prevId: -1, index: -1, changed: false, entered: -1, left: -1, hit: createHit(), ray: ray.create(),
    update(ivp, mask = 0xffffffff) {
      let s = -1;
      if (p.mouse >= 0 && p.inside[p.mouse] && !input.pointerBlocked) s = p.mouse;
      else if (!input.pointerBlocked) for (let k = 0; k < p.capacity; k++) if (p.used[k] && p.contact[k] && !p.ended[k]) { s = k; break; }
      h.prevId = h.id;
      if (s >= 0) {
        ndcRay(h.ray, ivp, p.ndcX, p.ndcY, s);
        h.index = pick(list, h.ray, h.hit, mask);
        h.id = h.index >= 0 ? h.hit.id : -1;
      } else { h.index = -1; h.id = -1; resetHit(h.hit); }
      h.changed = h.id !== h.prevId;
      h.entered = h.changed ? h.id : -1;
      h.left = h.changed ? h.prevId : -1;
    },
  };
  return h;
}

// ---------------------------------------------------------------- drag

export const DRAG_IDLE = 0;
export const DRAG_PRESSED = 1;
export const DRAG_DRAGGING = 2;

                              
                                                                      
                     
                                                                              
                  
                        
                                                                                                                               
                                              
                                                             
                     
 

                       
                
                               
                                                          
                   
                   
                 
                   
                                                                                                    
                     
                                                              
             
                
                                                     
               
                    
                              
                                  
                               
                                                                       
                                
                               
                             
                                                                                                   
                                                              
                                                                          
                                                                
                 
 

export function createDrag(input       , list          , o              = {})       {
  const p = input.pointers;
  const threshold = o.threshold ?? 4, button = o.button ?? 0, types = o.pointerTypes ?? MASK_ALL_POINTERS;
  const planeMode = o.plane ?? 'horizontal';
  const cancelKey = o.cancelKey ?? Key.Escape;
  let pid = 0, cancelRequested = false;
  const fwd = ray.create();
  const typeBit = (t        )         => t === POINTER_MOUSE ? MASK_MOUSE : t === POINTER_PEN ? MASK_PEN : MASK_TOUCH;
  const pressedOn = (s        )          => p.type[s] === POINTER_MOUSE ? ((p.pressed[s] >> button) & 1) === 1 : p.began[s] === 1;
  const liftedOn = (s        )          => p.type[s] === POINTER_MOUSE ? ((p.buttons[s] >> button) & 1) === 0 : p.contact[s] === 0;

  function end()       {
    if (d.slot >= 0 && p.owner[d.slot] === OWNER_DRAG && p.id[d.slot] === pid) p.owner[d.slot] = 0;
    d.state = DRAG_IDLE; d.slot = -1;
  }
  function doCancel()       {
    if (d.state === DRAG_DRAGGING) {
      d.cancelled = true;
      d.delta[0] = d.grab[0] - d.position[0]; d.delta[1] = d.grab[1] - d.position[1]; d.delta[2] = d.grab[2] - d.position[2];
      d.position.set(d.grab);
      d.offset.fill(0);
    }
    end();
  }

  const d       = {
    state: DRAG_IDLE, clicked: false, started: false, moved: false, dropped: false, cancelled: false,
    id: -1, index: -1, slot: -1, hit: createHit(),
    grab: new Float32Array(3), position: new Float32Array(3), delta: new Float32Array(3), offset: new Float32Array(3),
    plane: new Float32Array(4), ray: ray.create(),
    setPlane(nx, ny, nz, dd) { d.plane[0] = nx; d.plane[1] = ny; d.plane[2] = nz; d.plane[3] = dd; },
    cancel() { cancelRequested = true; },
    update(ivp, mask = 0xffffffff) {
      d.clicked = false; d.started = false; d.moved = false; d.dropped = false; d.cancelled = false;
      d.delta[0] = 0; d.delta[1] = 0; d.delta[2] = 0;
      if (d.state === DRAG_IDLE) {
        cancelRequested = false;
        if (input.pointerBlocked) return;
        for (let s = 0; s < p.capacity; s++) {
          if (!p.used[s] || p.owner[s] !== 0 || !(types & typeBit(p.type[s])) || !pressedOn(s)) continue;
          // Pick where the press happened: the pointer may have moved on within this frame.
          if (p.began[s] && p.areaWidth > 0 && p.areaHeight > 0) {
            downNdcX[0] = (p.downX[s] / p.areaWidth) * 2 - 1;
            downNdcY[0] = 1 - (p.downY[s] / p.areaHeight) * 2;
            ndcRay(d.ray, ivp, downNdcX, downNdcY, 0);
          } else ndcRay(d.ray, ivp, p.ndcX, p.ndcY, s);
          if (pick(list, d.ray, d.hit, mask) < 0) continue;
          d.state = DRAG_PRESSED; d.slot = s; pid = p.id[s];
          d.id = d.hit.id; d.index = d.hit.index;
          p.owner[s] = OWNER_DRAG;
          d.grab.set(d.hit.point); d.position.set(d.hit.point); d.offset.fill(0);
          const g = d.grab;
          if (planeMode === 'surface') {
            const n = d.hit.normal;
            d.setPlane(n[0], n[1], n[2], -(n[0] * g[0] + n[1] * g[1] + n[2] * g[2]));
          } else if (planeMode === 'camera') {
            ndcRay(fwd, ivp, ZERO2, ZERO2, 0);
            d.setPlane(-fwd[3], -fwd[4], -fwd[5], fwd[3] * g[0] + fwd[4] * g[1] + fwd[5] * g[2]);
          } else d.setPlane(0, 1, 0, -g[1]);
          break;
        }
        if (d.state === DRAG_IDLE) return;
        // A press and release inside one frame is a click.
        if (liftedOn(d.slot)) { d.clicked = true; end(); }
        return;
      }
      const s = d.slot;
      const gone = !p.used[s] || p.id[s] !== pid || p.owner[s] !== OWNER_DRAG;
      if (gone || cancelRequested || p.cancelled[s] || input.pointerBlocked || (cancelKey >= 0 && input.keyboard.pressed(cancelKey))) {
        cancelRequested = false;
        doCancel();
        return;
      }
      if (d.state === DRAG_PRESSED) {
        const dx = p.x[s] - p.downX[s], dy = p.y[s] - p.downY[s];
        if (dx * dx + dy * dy > threshold * threshold) { d.state = DRAG_DRAGGING; d.started = true; }
      }
      if (d.state === DRAG_DRAGGING) {
        ndcRay(d.ray, ivp, p.ndcX, p.ndcY, s);
        if (planeAt(d.ray, d.plane, 0)) {
          const t = res[0];
          const nx = d.ray[0] + d.ray[3] * t, ny = d.ray[1] + d.ray[4] * t, nz = d.ray[2] + d.ray[5] * t;
          d.delta[0] = nx - d.position[0]; d.delta[1] = ny - d.position[1]; d.delta[2] = nz - d.position[2];
          d.position[0] = nx; d.position[1] = ny; d.position[2] = nz;
          d.offset[0] = nx - d.grab[0]; d.offset[1] = ny - d.grab[1]; d.offset[2] = nz - d.grab[2];
          d.moved = d.delta[0] !== 0 || d.delta[1] !== 0 || d.delta[2] !== 0;
        }
      }
      if (liftedOn(s)) {
        if (d.state === DRAG_PRESSED) d.clicked = true; else d.dropped = true;
        end();
      }
    },
  };
  return d;
}
