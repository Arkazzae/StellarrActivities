// The device layer: DOM listeners append raw records to a queue; beginFrame()
// applies them in order and writes one stable snapshot that everything else
// reads until the next beginFrame():
//
//   keyboard / mouse / pointers / pads   device state and gameplay-gated views
//   controls / controlEdges              flat control-id space (codes.ts) for bindings
//   processors                           touch controls, look, gestures, action maps,
//                                        run inside beginFrame() in a fixed order
//
// Frame semantics: a press and a release inside one frame are both applied, so
// `pressed` and `released` are each true for exactly one frame and the control
// value is 1 for that frame. With `fixedStep`, call beginTick() at the start of
// every simulation tick: held and axis values are the same in every tick of a
// frame, control and action edges go to the first tick only and carry over when
// a frame runs none. Per-frame quantities (mouse and wheel motion, look deltas,
// gestures, hover and drag) are not latched: read them once per frame, or bind
// wheel steps to button actions (WheelUp / WheelDown), whose edges are.
//
// Nothing here allocates per frame. Listeners allocate only what the browser
// hands them (events, getCoalescedEvents() arrays); getGamepads() allocates its
// array, so it is called only after a gamepad has been seen.

import {
  CONTROL_COUNT, CONTROL_PRESSED, CONTROL_RELEASED, CTRL_MOUSE_BASE, CTRL_MOUSE_X, CTRL_MOUSE_Y, CTRL_POINTER, CTRL_TOUCH_BASE,
  CTRL_WHEEL_DOWN, CTRL_WHEEL_LEFT, CTRL_WHEEL_RIGHT, CTRL_WHEEL_UP, CTRL_WHEEL_X, CTRL_WHEEL_Y, KEY_CAPACITY, MAX_PADS,
  MOUSE_BUTTONS, PAD_AXIS_SLOTS, PAD_BUTTON_SLOTS, PAD_LT, PAD_RT, POINTER_MOUSE, TOUCH_CONTROL_SLOTS, buttonsToMask,
  keyIndexOrRegister, padAxisControl, padButtonControl,
} from './codes.js';
import {
  DEFAULT_UI_SELECTOR, isUiTarget,                                                                                                
                                                                                                                                        
} from './host.js';
import {
  applyKeyDown, applyKeyUp, beginKeyboardFrame, createKeyboardState, reconcileModifiers, releaseAllKeys, resetKeyboard, syncKey,
                     
} from './keyboard.js';
import {
  applyPointer, applyPointerCancel, applyPointerLeave, applyPointerSample, beginPointerFrame, cancelAllPointers, countPointers,
  createPointerState, pointerTypeCode, releaseMouseButtons, resetPointers, setPointerArea, syncPointer,                   
} from './pointer.js';
import {
  clearPadEdges, createPadState, defaultPadSettings, pollPads, processPads, resetPads, rumble,                                 
} from './gamepad.js';
import {
  EV_BLUR, EV_CONTEXT_MENU, EV_FOCUS, EV_KEY_DOWN, EV_KEY_UP, EV_LOCK_CHANGE, EV_LOCK_ERROR, EV_PTR_CANCEL, EV_PTR_DOWN,
  EV_PTR_LEAVE, EV_PTR_MOVE, EV_PTR_SAMPLE, EV_PTR_UP, EV_RESET, EV_RESIZE, EV_SYNC_KEY, EV_SYNC_POINTER, EV_TEXT_FOCUS,
  EV_VISIBILITY, EV_WHEEL, LOCK_ERR_BLOCKED, LOCK_ERR_NOT_SUPPORTED, LOCK_ERR_OTHER, LOCK_ERR_SECURITY, LOCK_ERR_UNAVAILABLE, MOD_ALT, MOD_CTRL,
  MOD_KNOWN, MOD_META, MOD_SHIFT, P_BUTTON, P_BUTTONS, P_HEIGHT, P_MODIFIERS, P_MOVE_X, P_MOVE_Y, P_PRESSURE, P_PRIMARY, P_TILT_X, P_TILT_Y,
  P_TWIST, P_TYPE, P_WIDTH, P_X, P_Y, PAYLOAD, POINTER_FIELDS, clearScratch, createQueue, push,                 
} from './queue.js';
import {
  TAG_PRELUDE, beginBlock, createReplayer, endBlock, peekTag, readBlock, rewindReplayer, writeEvent, writePad,
                               
} from './recorder.js';
import { createInputStats,                 } from './stats.js';

export const CLAIM_KEYBOARD = 1;
export const CLAIM_POINTER = 2;
export const CLAIM_GAMEPAD = 4;
export const CLAIM_ALL = 7;

/** Gesture hook kinds: the DOM events that carry user activation. */
export const GESTURE_POINTER_DOWN = 1;
export const GESTURE_POINTER_UP = 2;
export const GESTURE_KEY_DOWN = 3;
/** Called synchronously inside a DOM event handler, where user activation is available. */
                                                                                   

/** One wheel notch in CSS px (Chrome on Windows and Linux reports 100 per notch). */
export const WHEEL_NOTCH_PX = 100;
/** WheelEvent.DOM_DELTA_LINE in CSS px: three lines (Firefox's notch) make one notch. */
export const WHEEL_LINE_PX = WHEEL_NOTCH_PX / 3;

                               
                                                                                                                
                               
                                                                                            
                             
                                      
                                   
                                                
                                                                                
                     
                                                                                                        
                  
                   
                    
                                                                                                 
                               
                                                                                            
                         
                                                                                                  
                                         
                                                                                                 
                        
                                                                                                 
                    
                                                                             
                      
                                                                                                    
                               
                                                                                                 
                      
                                                                   
                      
                                                                                            
                   
                                                                                                                                           
                            
                              
                                                 
                 
                  
 

                               
                                
                                                                                                                          
                             
                                                                  
                                
                                 
                                              
                                 
                                                   
                                
                                                                             
                               
                                               
                                 
 

                            
                               
                   
            
            
               
               
                                            
             
             
                                                             
                
                
                  
                                                                                        
                  
                  
                 
                 
                                                                            
               
                                
                                   
                                    
 

                          
                           
                                 
                        
                
                                  
                                                            
                                          
                                                                                                                         
                                             
                                             
                                               
                                              
                                             
                                                
                                                 
                                     
                                        
                          
                                                                         
 

                                 
                                                                                       
                         
                             
                                                     
                
                                                   
                 
 

                        
                                  
                            
                                  
                         
                                                                                  
                                  
                                                                                                 
                                    
                                                                      
                                  
                             
                                                                              
                                  
                             
                              
                                       
                                                                                                                      
               
             
                
                   
                   
                                                              
                       
                                                           
                
                 
              
                                               
                  
                                                                        
                    
                                                                               
                        
                           
                                                  
                             
                                                                
                           
                          
                      
                                                                                        
                          
                     
                     
                                                        
                      
                                 
                    
                                                                                                  
                            
                              
                                 
                                     
                                                                                                             
                                                            
                          
                                                                                                                 
                                                   
                                                                                         
                              
                        
                                                                                     
                                                                                    
                     
                                                                  
                      
                                                                              
                                                             
                                                                                          
                      
                                        
                                           
                                                                                            
                                                     
                                                   
                                      
                                                                     
                                    
                                           
                                   
                                                     
                     
                 
 

function globalOf   (name        )           {
  const g = globalThis                           ;
  return (g[name]                 ) ?? null;
}

const FNV_OFFSET = 0x811c9dc5, FNV_PRIME = 0x01000193;

export function createInput(options               = {})        {
  const element = options.element ?? null;
  const win                    = options.window !== undefined ? options.window : globalOf            ('window');
  const doc                           = options.document !== undefined ? options.document : globalOf                   ('document');
  const nav                       = options.navigator !== undefined ? options.navigator : globalOf               ('navigator');
  const injectedNow = options.now ?? null;
  const hasPerformance = typeof performance !== 'undefined';
  const perf = injectedNow ?? (hasPerformance ? () => performance.now() : () => Date.now());
  const uiSelector = options.uiSelector ?? DEFAULT_UI_SELECTOR;
  const fixedStep = options.fixedStep ?? false;
  const preventKeys = options.preventKeys ?? 'bound';
  const capture = options.capture ?? true;
  const coalesced = options.coalesced ?? true;
  const focusOnDown = options.focusOnPointerDown ?? true;
  const preventMenu = options.preventContextMenu ?? true;
  const preventWheel = options.preventWheel ?? true;
  const timing = options.timing ?? true;
  const padProbe = options.padProbeInterval ?? 60;

  const q = createQueue(options.events ?? 1024);
  const kb = createKeyboardState();
  const ptr = createPointerState(options.pointers ?? 16, options.samples ?? 1024);
  const pads = createPadState({ ...defaultPadSettings(), ...options.pads });
  const stats = createInputStats();
  const controls = new Float32Array(CONTROL_COUNT);
  const frameEdges = new Uint8Array(CONTROL_COUNT);
  const pendingEdges = fixedStep ? new Uint8Array(CONTROL_COUNT) : frameEdges;
  const controlEdges = fixedStep ? new Uint8Array(CONTROL_COUNT) : frameEdges;
  const keyPrevent = new Uint8Array(KEY_CAPACITY);
  const claims = new Int32Array(3);
  const processors                   = [];
  const hooks                = [];
  const named = new Map                ();
  const namedSize = new Map                ();
  let nextControl = CTRL_TOUCH_BASE;

  let recorder                  = null;
  let replayer                  = null;
  let replayLoop = false;
  let replayEnd                      = null;
  let lockPending = false, lockUnadjusted = false;
  // Chrome rejects the request's promise and then fires pointerlockerror for the same
  // failure; the rejection names the cause, so the event that follows it is not counted.
  let lockEventAfterRejection = false;
  let unadjustedRefused = false;
  let rectLeft = 0, rectTop = 0, rectW = options.width ?? 0, rectH = options.height ?? 0, rectDpr = 1;
  let ro                            = null;

  const unadjustedOptions = { unadjustedMovement: true };
  const focusOptions = { preventScroll: true };

  const mouse            = {
    present: false, x: 0, y: 0, ndcX: 0, ndcY: 0, dx: 0, dy: 0, moveX: 0, moveY: 0, inside: false,
    scrollX: 0, scrollY: 0, stepsX: 0, stepsY: 0, zoom: 0,
    held: b => b >= 0 && b < MOUSE_BUTTONS && ptr.mouse >= 0 && !input.pointerBlocked && ((ptr.buttons[ptr.mouse] >> b) & 1) === 1,
    pressed: b => b >= 0 && b < MOUSE_BUTTONS && (controlEdges[CTRL_MOUSE_BASE + b] & CONTROL_PRESSED) !== 0,
    released: b => b >= 0 && b < MOUSE_BUTTONS && (controlEdges[CTRL_MOUSE_BASE + b] & CONTROL_RELEASED) !== 0,
  };

  const keyboard               = {
    state: kb,
    held: k => k >= 0 && k < KEY_CAPACITY && kb.down[k] === 1 && kb.owner[k] === 0 && !input.keyboardBlocked,
    pressed: k => k >= 0 && k < KEY_CAPACITY && (controlEdges[k] & CONTROL_PRESSED) !== 0,
    released: k => k >= 0 && k < KEY_CAPACITY && (controlEdges[k] & CONTROL_RELEASED) !== 0,
    repeated: k => k >= 0 && k < KEY_CAPACITY && kb.repeatCount[k] > 0 && kb.owner[k] === 0 && !input.keyboardBlocked,
    rawHeld: k => k >= 0 && k < KEY_CAPACITY && kb.down[k] === 1,
    heldFor: k => k >= 0 && k < KEY_CAPACITY && kb.down[k] === 1 ? Math.max(0, (input.time - kb.pressTime[k]) * 0.001) : 0,
    pressTime: k => k >= 0 && k < KEY_CAPACITY ? kb.pressTime[k] : 0,
  };

  const anyStick = (stick        )         => {
    let best = -1, bm = -1;
    for (let i = 0; i < MAX_PADS; i++) {
      if (!pads.connected[i]) continue;
      const o = i * PAD_AXIS_SLOTS + stick * 2;
      const m = pads.axes[o] * pads.axes[o] + pads.axes[o + 1] * pads.axes[o + 1];
      if (m > bm) { bm = m; best = i; }
    }
    return best;
  };
  const padOk = (i        )          => i >= 0 && i < MAX_PADS && pads.connected[i] === 1;
  const padView          = {
    state: pads, settings: pads.settings, count: 0,
    connected: i => padOk(i),
    axis: (i, a) => padOk(i) && a >= 0 && a < PAD_AXIS_SLOTS ? pads.axes[i * PAD_AXIS_SLOTS + a] : 0,
    stickX: (i, s) => { const p = i < 0 ? anyStick(s) : i; return padOk(p) ? pads.axes[p * PAD_AXIS_SLOTS + s * 2] : 0; },
    stickY: (i, s) => { const p = i < 0 ? anyStick(s) : i; return padOk(p) ? -pads.axes[p * PAD_AXIS_SLOTS + s * 2 + 1] : 0; },
    button: (i, b) => padOk(i) && b >= 0 && b < PAD_BUTTON_SLOTS ? pads.buttons[i * PAD_BUTTON_SLOTS + b] : 0,
    held: (i, b) => b >= 0 && b < PAD_BUTTON_SLOTS && !input.padBlocked && (i < 0 ? anyHeld(b) : padOk(i) && ((pads.held[i] >>> b) & 1) === 1),
    pressed: (i, b) => b >= 0 && b < PAD_BUTTON_SLOTS && (controlEdges[padButtonControl(i, b)] & CONTROL_PRESSED) !== 0,
    released: (i, b) => b >= 0 && b < PAD_BUTTON_SLOTS && (controlEdges[padButtonControl(i, b)] & CONTROL_RELEASED) !== 0,
    connectedNow: i => i >= 0 && i < MAX_PADS && pads.connectedEdge[i] === 1,
    disconnectedNow: i => i >= 0 && i < MAX_PADS && pads.connectedEdge[i] === 2,
    id: i => i >= 0 && i < MAX_PADS ? pads.ids[i] : '',
    rumble: (i, strong, weak, ms) => !input.replaying && rumble(pads, i, strong, weak, ms),
  };
  function anyHeld(b        )          {
    for (let i = 0; i < MAX_PADS; i++) if (pads.connected[i] && (pads.held[i] >>> b) & 1) return true;
    return false;
  }

  // ------------------------------------------------------------ ingestion

  const mods = (e                                                                                )         =>
    MOD_KNOWN | (e.shiftKey ? MOD_SHIFT : 0) | (e.ctrlKey ? MOD_CTRL : 0) | (e.altKey ? MOD_ALT : 0) | (e.metaKey ? MOD_META : 0);

  function fillPointer(e                  )               {
    const s = clearScratch(q);
    s[P_TYPE] = pointerTypeCode(e.pointerType);
    s[P_X] = e.clientX - rectLeft;
    s[P_Y] = e.clientY - rectTop;
    s[P_BUTTONS] = buttonsToMask(e.buttons | 0);
    s[P_BUTTON] = e.button | 0;
    s[P_PRESSURE] = e.pressure ?? 0;
    s[P_TILT_X] = e.tiltX ?? 0;
    s[P_TILT_Y] = e.tiltY ?? 0;
    s[P_TWIST] = e.twist ?? 0;
    s[P_WIDTH] = e.width ?? 1;
    s[P_HEIGHT] = e.height ?? 1;
    s[P_PRIMARY] = e.isPrimary === false ? 0 : 1;
    s[P_MOVE_X] = e.movementX ?? 0;
    s[P_MOVE_Y] = e.movementY ?? 0;
    s[P_MODIFIERS] = mods(e);
    return s;
  }

  const runHooks = (kind        , pointerType        , key        )       => {
    input.activationUsed = false;
    for (let i = 0; i < hooks.length; i++) hooks[i](kind, pointerType, key);
  };

  const fromUi = (e                      )          => element !== null && e.target !== element && e.target !== undefined && isUiTarget(e.target, uiSelector);

  const onPointerDown           = (e                  ) => {
    if (fromUi(e)) return;
    refreshRect();
    if (capture && element?.setPointerCapture) { try { element.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } }
    if (focusOnDown && element?.focus && doc && doc.activeElement !== element) { try { element.focus(focusOptions); } catch { /* not focusable */ } }
    fillPointer(e);
    push(q, EV_PTR_DOWN, e.pointerId, e.timeStamp, POINTER_FIELDS);
    runHooks(GESTURE_POINTER_DOWN, pointerTypeCode(e.pointerType), -1);
  };

  const onPointerMove           = (e                  ) => {
    if (coalesced && typeof e.getCoalescedEvents === 'function') {
      const list = e.getCoalescedEvents();
      const n = list.length;
      // The last coalesced sample is the event itself.
      for (let i = 0; i < n - 1; i++) {
        const c = list[i];
        const s = clearScratch(q);
        s[0] = c.clientX - rectLeft; s[1] = c.clientY - rectTop; s[2] = c.pressure ?? 0;
        push(q, EV_PTR_SAMPLE, e.pointerId, c.timeStamp, 3);
      }
    }
    fillPointer(e);
    push(q, EV_PTR_MOVE, e.pointerId, e.timeStamp, POINTER_FIELDS);
  };

  const onPointerUp           = (e                  ) => {
    fillPointer(e);
    push(q, EV_PTR_UP, e.pointerId, e.timeStamp, POINTER_FIELDS);
    runHooks(GESTURE_POINTER_UP, pointerTypeCode(e.pointerType), -1);
  };

  const onPointerCancel           = (e                  ) => {
    clearScratch(q);
    push(q, EV_PTR_CANCEL, e.pointerId, e.timeStamp, 0);
  };

  const onPointerLeave           = (e                  ) => {
    clearScratch(q);
    push(q, EV_PTR_LEAVE, e.pointerId, e.timeStamp, 0);
  };

  const onWheel           = (e                ) => {
    if (fromUi(e)) return;
    if (preventWheel && e.preventDefault) e.preventDefault();
    const unit = e.deltaMode === 1 ? WHEEL_LINE_PX : e.deltaMode === 2 ? (rectH > 0 ? rectH : 800) : 1;
    const s = clearScratch(q);
    s[0] = e.deltaX * unit; s[1] = e.deltaY * unit; s[2] = (e.deltaZ ?? 0) * unit; s[3] = e.ctrlKey ? 1 : 0;
    push(q, EV_WHEEL, 0, e.timeStamp, 4);
  };

  const onContextMenu           = (e                                                                  ) => {
    if (fromUi(e)) return;
    if (preventMenu && e.preventDefault) e.preventDefault();
    const s = clearScratch(q);
    s[0] = preventMenu ? 1 : 0;
    push(q, EV_CONTEXT_MENU, 0, e.timeStamp, 1);
  };

  const keyChar = (e              )         => {
    const key = e.key;
    if (!key || e.ctrlKey || e.metaKey) return 0;
    const n = key.length;
    if (n === 1) return key.charCodeAt(0);
    if (n === 2) { const c = key.codePointAt(0) ?? 0; return c > 0xffff ? c : 0; }
    return 0;
  };

  const shouldPrevent = (k        , e              , ui        )          =>
    !ui && !e.metaKey && (preventKeys === 'all' || (preventKeys === 'bound' && keyPrevent[k] === 1));

  const onKeyDown           = (e              ) => {
    if (e.isComposing) return;
    const k = keyIndexOrRegister(e.code);
    if (k === 0) return;
    const ui = claims[0] > 0 || isUiTarget(e.target, uiSelector) ? 1 : 0;
    const s = clearScratch(q);
    s[0] = e.repeat ? 1 : 0; s[1] = keyChar(e); s[2] = mods(e); s[3] = ui;
    push(q, EV_KEY_DOWN, k, e.timeStamp, 4);
    if (shouldPrevent(k, e, ui) && e.preventDefault) e.preventDefault();
    if (!e.repeat && e.code !== 'Escape') runHooks(GESTURE_KEY_DOWN, -1, k);
  };

  const onKeyUp           = (e              ) => {
    const k = keyIndexOrRegister(e.code);
    if (k === 0) return;
    const s = clearScratch(q);
    s[0] = mods(e);
    push(q, EV_KEY_UP, k, e.timeStamp, 1);
    if (shouldPrevent(k, e, isUiTarget(e.target, uiSelector) ? 1 : 0) && e.preventDefault) e.preventDefault();
  };

  const isWindowEvent = (e                      )          => e.target === undefined || e.target === null || e.target === win;
  const onBlur           = (e                                         ) => {
    if (!isWindowEvent(e)) return;
    clearScratch(q);
    push(q, EV_BLUR, 0, e.timeStamp ?? perf(), 0);
  };
  const onFocus           = (e                                         ) => {
    if (!isWindowEvent(e)) return;
    clearScratch(q);
    push(q, EV_FOCUS, 0, e.timeStamp ?? perf(), 0);
  };
  const onVisibility           = (e                       ) => {
    const s = clearScratch(q);
    s[0] = !doc || doc.visibilityState !== 'hidden' ? 1 : 0;
    push(q, EV_VISIBILITY, 0, e.timeStamp ?? perf(), 1);
  };
  const onLockChange           = (e                       ) => {
    const s = clearScratch(q);
    s[0] = doc && element && doc.pointerLockElement === element ? 1 : 0;
    push(q, EV_LOCK_CHANGE, 0, e.timeStamp ?? perf(), 1);
  };
  const pushLockError = (code        , time        )       => {
    const s = clearScratch(q);
    s[0] = code;
    push(q, EV_LOCK_ERROR, 0, time, 1);
  };
  const onLockError           = (e                       ) => {
    // A promise-returning request reports through its rejection, which names the cause;
    // the event may come before it (ignored while pending) or after it (ignored once).
    if (lockPending) return;
    if (lockEventAfterRejection) { lockEventAfterRejection = false; return; }
    input.lockErrorName = 'pointerlockerror'; input.lockErrorMessage = '';
    pushLockError(LOCK_ERR_OTHER, e.timeStamp ?? perf());
  };
  let textFocusState = false;
  const setTextFocus = (focused         , time        )       => {
    if (focused === textFocusState) return;
    textFocusState = focused;
    const s = clearScratch(q);
    s[0] = focused ? 1 : 0;
    push(q, EV_TEXT_FOCUS, 0, time, 1);
  };
  const onFocusIn           = (e                                         ) => {
    setTextFocus(e.target !== element && isUiTarget(e.target, uiSelector), e.timeStamp ?? perf());
  };
  const onFocusOut           = (e                                                ) => {
    setTextFocus(e.relatedTarget !== element && isUiTarget(e.relatedTarget, uiSelector), e.timeStamp ?? perf());
  };
  const onPadConnected           = () => { pads.known = true; };
  const onResize           = () => { refreshRect(); };

  function refreshRect()       {
    const dpr = win && typeof win.devicePixelRatio === 'number' && win.devicePixelRatio > 0 ? win.devicePixelRatio : 1;
    let w = rectW, h = rectH;
    if (element) {
      const r = element.getBoundingClientRect();
      rectLeft = r.left; rectTop = r.top; w = r.width; h = r.height;
    }
    if (w !== rectW || h !== rectH || dpr !== rectDpr) {
      rectW = w; rectH = h; rectDpr = dpr;
      const s = clearScratch(q);
      s[0] = w; s[1] = h; s[2] = dpr;
      push(q, EV_RESIZE, 0, perf(), 3);
    }
  }

  // ------------------------------------------------------------ pointer lock and full screen

  // Decided here, where the message is known, so replays (which keep only the code) agree.
  const BLOCKED_MESSAGE = /sandbox|allow-pointer-lock|permission|policy|not allowed|denied/i;
  const classifyLockError = (e         )         => {
    const o = e && typeof e === 'object' ? e                                          : null;
    const name = o ? String(o.name ?? '') : '';
    if (name === 'SecurityError') return BLOCKED_MESSAGE.test(String(o?.message ?? '')) ? LOCK_ERR_BLOCKED : LOCK_ERR_SECURITY;
    return name === 'NotSupportedError' ? LOCK_ERR_NOT_SUPPORTED : LOCK_ERR_OTHER;
  };
  const noteLockError = (e         )       => {
    const o = e && typeof e === 'object' ? e                                          : null;
    input.lockErrorName = o ? String(o.name ?? 'Error') : String(e);
    input.lockErrorMessage = o ? String(o.message ?? '') : '';
  };
  const onLockResolved = ()       => { lockPending = false; };
  const onLockRejected = (e         )       => {
    lockPending = false;
    lockEventAfterRejection = true;
    noteLockError(e);
    const code = classifyLockError(e);
    if (code === LOCK_ERR_NOT_SUPPORTED && lockUnadjusted && element?.requestPointerLock) {
      // unadjustedMovement is not available here: ask again for plain movement, and from now on.
      lockUnadjusted = false;
      unadjustedRefused = true;
      issueLock(false);
      return;
    }
    pushLockError(code, perf());
  };
  function issueLock(unadjusted         )       {
    let r                      ;
    try {
      r = unadjusted ? element .requestPointerLock (unadjustedOptions) : element .requestPointerLock ();
    } catch (e) {
      noteLockError(e);
      pushLockError(classifyLockError(e), perf());
      return;
    }
    lockEventAfterRejection = false;
    if (r && typeof (r                 ).then === 'function') {
      lockPending = true;
      lockUnadjusted = unadjusted;
      (r                 ).then(onLockResolved, onLockRejected);
    }
  }

  // ------------------------------------------------------------ frame

  function applyEvents()       {
    const d = q.data;
    for (let i = 0; i < q.count; i++) {
      const kind = q.kind[i], code = q.code[i], o = i * PAYLOAD;
      kb.clock[0] = q.time[i];
      ptr.clock[0] = q.time[i];
      switch (kind) {
        case EV_KEY_DOWN:
          reconcileModifiers(kb, d[o + 2]);
          applyKeyDown(kb, code, d[o + 1], d[o + 3]);
          break;
        case EV_KEY_UP:
          applyKeyUp(kb, code);
          reconcileModifiers(kb, d[o]);
          break;
        case EV_PTR_DOWN: case EV_PTR_MOVE: case EV_PTR_UP:
          reconcileModifiers(kb, d[o + P_MODIFIERS]);
          applyPointer(ptr, kind === EV_PTR_DOWN ? 'down' : kind === EV_PTR_MOVE ? 'move' : 'up', code, d, o);
          break;
        case EV_PTR_SAMPLE: applyPointerSample(ptr, code, d, o); break;
        case EV_PTR_CANCEL: applyPointerCancel(ptr, code); break;
        case EV_PTR_LEAVE: applyPointerLeave(ptr, code); break;
        case EV_WHEEL:
          if (d[o + 3]) ptr.zoom -= d[o + 1] * 0.01;
          else { ptr.wheelX += d[o]; ptr.wheelY += d[o + 1]; ptr.wheelZ += d[o + 2]; }
          break;
        case EV_BLUR:
          input.focused = false;
          releaseAllKeys(kb);
          cancelAllPointers(ptr);
          break;
        case EV_FOCUS: input.focused = true; break;
        case EV_VISIBILITY:
          input.visible = d[o] === 1;
          if (!input.visible) { releaseAllKeys(kb); cancelAllPointers(ptr); }
          break;
        case EV_LOCK_CHANGE:
          input.locked = d[o] === 1;
          if (input.locked) { input.lockError = 0; input.lockEverSucceeded = true; }
          break;
        case EV_LOCK_ERROR: input.lockError = d[o]; stats.lockErrors++; break;
        case EV_RESIZE:
          input.width = d[o]; input.height = d[o + 1]; input.dpr = d[o + 2] || 1;
          setPointerArea(ptr, input.width, input.height, input.dpr);
          break;
        case EV_CONTEXT_MENU: if (!d[o]) releaseMouseButtons(ptr); break;
        case EV_TEXT_FOCUS: input.textFocused = d[o] === 1; break;
        case EV_RESET: resetDevices(false); break;
        case EV_SYNC_KEY: syncKey(kb, code, d[o]); break;
        case EV_SYNC_POINTER: syncPointer(ptr, code, d, o); break;
      }
    }
    stats.events = q.count;
    stats.eventsTotal += q.count;
    q.count = 0;
  }

  function writeControls()       {
    const c = controls, e = frameEdges;
    c.fill(0);
    e.fill(0);
    input.keyboardBlocked = input.textFocused || claims[0] > 0;
    input.pointerBlocked = claims[1] > 0;
    input.padBlocked = claims[2] > 0;
    if (!input.keyboardBlocked) {
      for (let k = 0; k < KEY_CAPACITY; k++) {
        if (kb.owner[k]) continue;
        const pc = kb.pressCount[k], rc = kb.releaseCount[k];
        if (kb.down[k] || pc) c[k] = 1;
        if (pc) e[k] |= CONTROL_PRESSED;
        if (rc) e[k] |= CONTROL_RELEASED;
      }
    }
    if (!input.pointerBlocked) {
      const m = ptr.mouse;
      if (m >= 0) {
        const held = ptr.buttons[m], pr = ptr.pressed[m], rl = ptr.released[m];
        for (let b = 0; b < MOUSE_BUTTONS; b++) {
          const id = CTRL_MOUSE_BASE + b;
          if (((held | pr) >> b) & 1) c[id] = 1;
          if ((pr >> b) & 1) e[id] |= CONTROL_PRESSED;
          if ((rl >> b) & 1) e[id] |= CONTROL_RELEASED;
        }
        c[CTRL_MOUSE_X] = ptr.moveX[m];
        c[CTRL_MOUSE_Y] = -ptr.moveY[m];
      }
      let contact = 0, began = 0, lifted = 0;
      for (let s = 0; s < ptr.capacity; s++) {
        if (!ptr.used[s] || ptr.owner[s]) continue;
        if (ptr.type[s] === POINTER_MOUSE) {
          if ((ptr.buttons[s] | ptr.pressed[s]) & 1) contact = 1;
          if (ptr.pressed[s] & 1) began = 1;
          if (ptr.released[s] & 1) lifted = 1;
        } else {
          if (ptr.contact[s] || ptr.began[s]) contact = 1;
          if (ptr.began[s]) began = 1;
          if (ptr.lifted[s]) lifted = 1;
        }
      }
      c[CTRL_POINTER] = contact;
      e[CTRL_POINTER] = (began ? CONTROL_PRESSED : 0) | (lifted ? CONTROL_RELEASED : 0);
      const sx = ptr.wheelX / WHEEL_NOTCH_PX, sy = ptr.wheelY / WHEEL_NOTCH_PX;
      c[CTRL_WHEEL_X] = sx; c[CTRL_WHEEL_Y] = -sy;
      if (sy < 0) { c[CTRL_WHEEL_UP] = -sy; e[CTRL_WHEEL_UP] = CONTROL_PRESSED | CONTROL_RELEASED; }
      if (sy > 0) { c[CTRL_WHEEL_DOWN] = sy; e[CTRL_WHEEL_DOWN] = CONTROL_PRESSED | CONTROL_RELEASED; }
      if (sx < 0) { c[CTRL_WHEEL_LEFT] = -sx; e[CTRL_WHEEL_LEFT] = CONTROL_PRESSED | CONTROL_RELEASED; }
      if (sx > 0) { c[CTRL_WHEEL_RIGHT] = sx; e[CTRL_WHEEL_RIGHT] = CONTROL_PRESSED | CONTROL_RELEASED; }
    }
    if (!input.padBlocked) {
      const any = padButtonControl(-1, 0);
      for (let i = 0; i < MAX_PADS; i++) {
        if (!pads.connected[i] && !pads.released[i]) continue;
        const bo = i * PAD_BUTTON_SLOTS, ao = i * PAD_AXIS_SLOTS;
        const held = pads.held[i], pr = pads.pressed[i], rl = pads.released[i], std = pads.standard[i];
        const base = padButtonControl(i, 0);
        for (let b = 0; b < PAD_BUTTON_SLOTS; b++) {
          const isTrigger = std && (b === PAD_LT || b === PAD_RT);
          const v = isTrigger ? pads.buttons[bo + b] : (held >>> b) & 1;
          const ed = ((pr >>> b) & 1 ? CONTROL_PRESSED : 0) | ((rl >>> b) & 1 ? CONTROL_RELEASED : 0);
          c[base + b] = v;
          e[base + b] = ed;
          if (v > c[any + b]) c[any + b] = v;
          e[any + b] |= ed;
        }
        const abase = padAxisControl(i, 0), aany = padAxisControl(-1, 0);
        for (let a = 0; a < PAD_AXIS_SLOTS; a++) {
          let v = pads.axes[ao + a];
          if (std && (a === 1 || a === 3)) v = -v;
          c[abase + a] = v;
          const cur = c[aany + a];
          if ((v < 0 ? -v : v) > (cur < 0 ? -cur : cur)) c[aany + a] = v;
        }
      }
    }
  }

  function updateMouseView()       {
    const m = ptr.mouse;
    mouse.present = m >= 0;
    if (m >= 0) {
      mouse.x = ptr.x[m]; mouse.y = ptr.y[m]; mouse.ndcX = ptr.ndcX[m]; mouse.ndcY = ptr.ndcY[m];
      mouse.dx = ptr.dx[m]; mouse.dy = ptr.dy[m]; mouse.moveX = ptr.moveX[m]; mouse.moveY = ptr.moveY[m];
      mouse.inside = ptr.inside[m] === 1;
    } else {
      mouse.dx = 0; mouse.dy = 0; mouse.moveX = 0; mouse.moveY = 0; mouse.inside = false;
    }
    mouse.scrollX = ptr.wheelX; mouse.scrollY = ptr.wheelY;
    mouse.stepsX = ptr.wheelX / WHEEL_NOTCH_PX; mouse.stepsY = ptr.wheelY / WHEEL_NOTCH_PX;
    mouse.zoom = ptr.zoom;
  }

  function writePrelude(rec          )       {
    beginBlock(rec, TAG_PRELUDE, input.time);
    const s = q.scratch;
    s.fill(0);
    writeEvent(rec, EV_RESET, 0, input.time, s, 0);
    s[0] = input.width; s[1] = input.height; s[2] = input.dpr;
    writeEvent(rec, EV_RESIZE, 0, input.time, s, 0);
    s.fill(0);
    writeEvent(rec, input.focused ? EV_FOCUS : EV_BLUR, 0, input.time, s, 0);
    s[0] = input.visible ? 1 : 0; writeEvent(rec, EV_VISIBILITY, 0, input.time, s, 0);
    s[0] = input.textFocused ? 1 : 0; writeEvent(rec, EV_TEXT_FOCUS, 0, input.time, s, 0);
    s[0] = input.locked ? 1 : 0; writeEvent(rec, EV_LOCK_CHANGE, 0, input.time, s, 0);
    for (let k = 0; k < KEY_CAPACITY; k++) {
      if (!kb.down[k]) continue;
      s[0] = kb.owner[k];
      writeEvent(rec, EV_SYNC_KEY, k, input.time, s, 0);
    }
    for (let p = 0; p < ptr.capacity; p++) {
      if (!ptr.used[p] || ptr.ended[p]) continue;
      s.fill(0);
      s[P_TYPE] = ptr.type[p]; s[P_X] = ptr.x[p]; s[P_Y] = ptr.y[p]; s[P_BUTTONS] = ptr.buttons[p];
      s[P_PRESSURE] = ptr.pressure[p]; s[P_TILT_X] = ptr.tiltX[p]; s[P_TILT_Y] = ptr.tiltY[p]; s[P_TWIST] = ptr.twist[p];
      s[P_WIDTH] = ptr.width[p]; s[P_HEIGHT] = ptr.height[p]; s[P_PRIMARY] = ptr.primary[p];
      // Sync records carry the owning helper in the button field.
      s[P_BUTTON] = ptr.owner[p];
      writeEvent(rec, EV_SYNC_POINTER, ptr.id[p], input.time, s, 0);
    }
    for (let i = 0; i < MAX_PADS; i++) writePad(rec, pads, i, true);
    endBlock(rec, 0);
  }

  /** Pads are kept when a prelude's RESET runs: its pad records were read before its events apply. */
  function resetDevices(withPads = true)       {
    resetKeyboard(kb);
    resetPointers(ptr);
    if (withPads) resetPads(pads);
    input.focused = false; input.visible = true; input.textFocused = false; input.locked = false; input.lockError = 0;
    setPointerArea(ptr, input.width, input.height, input.dpr);
  }

  const flagBytes = new Float32Array(8);
  const hashViews               = [
    kb.down, ptr.used, ptr.type, ptr.buttons, ptr.pressed, ptr.released, ptr.contact, ptr.began, ptr.lifted, ptr.ended,
    pads.connected, pads.standard, frameEdges,
    ...[ptr.id, ptr.x, ptr.y, ptr.moveX, ptr.moveY, ptr.pressure, pads.axes, pads.buttons, pads.held, controls, flagBytes]
      .map(a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)),
  ];

  function stateHash()         {
    const f = flagBytes;
    f[0] = input.focused ? 1 : 0; f[1] = input.visible ? 1 : 0; f[2] = input.textFocused ? 1 : 0; f[3] = input.locked ? 1 : 0;
    f[4] = input.width; f[5] = input.height; f[6] = input.lockError; f[7] = kb.held;
    let h = FNV_OFFSET | 0;
    for (let v = 0; v < hashViews.length; v++) {
      const b = hashViews[v];
      for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], FNV_PRIME);
    }
    // 30 bits: always a small integer, so returning it never allocates; 0 means "unchecked".
    return (h & 0x3fffffff) || 1;
  }

  function startReplayBlock()          {
    const rp = replayer ;
    if (rp.done) {
      if (!replayLoop) { finishReplay(); return false; }
      rewindReplayer(rp);
      applyPreludeIfAny();
    }
    stats.ignored += q.count;
    q.count = 0;
    if (!readBlock(rp, q, pads)) { finishReplay(); return false; }
    return true;
  }

  function applyPreludeIfAny()       {
    const rp = replayer ;
    resetDevices();
    for (let i = 0; i < processors.length; i++) processors[i].reset?.();
    if (peekTag(rp) !== TAG_PRELUDE) return;
    q.count = 0;
    readBlock(rp, q, pads);
    applyEvents();
    processPads(pads);
    clearPadEdges(pads);
    beginKeyboardFrame(kb);
    beginPointerFrame(ptr);
    pads.rawDirty.fill(0);
  }

  function finishReplay()       {
    const cb = replayEnd;
    replayer = null; replayEnd = null;
    input.replaying = false;
    resetDevices();
    for (let i = 0; i < processors.length; i++) processors[i].reset?.();
    pushInitialState();
    if (cb) cb();
  }

  function beginFrame(now         )       {
    // performance.now() called directly stays an unboxed double in optimised code; through a closure it may be boxed.
    const t0 = !timing ? 0 : injectedNow === null && hasPerformance ? performance.now() : perf();
    let frameNow = now ?? (timing ? t0 : perf());
    beginKeyboardFrame(kb);
    beginPointerFrame(ptr);
    if (input.replaying && startReplayBlock()) {
      frameNow = replayer .now;
      input.replayFrame++;
      stats.replayFrame = input.replayFrame;
    } else {
      // Pads are normally announced by gamepadconnected; while none is known, look once
      // in a while too (getGamepads() allocates its array, so not every frame).
      if (!pads.known && padProbe > 0 && stats.frame > 0 && stats.frame % padProbe === 0) probePads();
      pollPads(pads, nav);
    }
    const prev = input.time;
    input.time = frameNow;
    let dt = stats.frame === 0 ? 0 : (frameNow - prev) * 0.001;
    if (!(dt > 0)) dt = 0; else if (dt > 0.1) dt = 0.1;
    input.dt = dt;
    input.frame++;
    stats.frame = input.frame;

    if (recorder) {
      beginBlock(recorder, 2, frameNow);
      for (let i = 0; i < q.count; i++) writeEvent(recorder, q.kind[i], q.code[i], q.time[i], q.data, i * PAYLOAD);
      for (let i = 0; i < MAX_PADS; i++) if (pads.rawDirty[i]) writePad(recorder, pads, i, false);
    }
    stats.dropped = q.dropped; stats.droppedSamples = q.droppedSamples + ptr.samples.dropped;
    stats.queueHighWater = q.highWater;
    applyEvents();
    processPads(pads);
    pads.rawDirty.fill(0);
    writeControls();
    updateMouseView();
    countPointers(ptr);
    padView.count = pads.count;
    for (let i = 0; i < processors.length; i++) processors[i].update(input);
    if (fixedStep) for (let i = 0; i < CONTROL_COUNT; i++) pendingEdges[i] |= frameEdges[i];

    if (recorder) {
      endBlock(recorder, stateHash());
      stats.recordBytes = recorder.length;
      stats.recordFull = recorder.full;
    }
    if (input.replaying && replayer && replayer.hash !== 0 && stateHash() !== replayer.hash) stats.replayMismatches++;

    stats.coalesced = ptr.coalesced;
    stats.coalescedTotal += ptr.coalesced;
    stats.samples = ptr.samples.count;
    stats.activePointers = ptr.active;
    stats.touches = ptr.touches;
    stats.gamepads = pads.count;
    stats.keysHeld = kb.held;
    stats.locked = input.locked;
    stats.focused = input.focused;
    stats.visible = input.visible;
    stats.textFocused = input.textFocused;
    stats.claims = (claims[0] > 0 ? CLAIM_KEYBOARD : 0) | (claims[1] > 0 ? CLAIM_POINTER : 0) | (claims[2] > 0 ? CLAIM_GAMEPAD : 0);
    if (timing) {
      stats.cpuMs = (injectedNow === null && hasPerformance ? performance.now() : perf()) - t0;
      stats.cpuMean += (stats.cpuMs - stats.cpuMean) * (stats.frame < 240 ? 1 / stats.frame : 1 / 240);
    }
  }

  function beginTick()       {
    if (!fixedStep) return;
    controlEdges.set(pendingEdges);
    pendingEdges.fill(0);
    for (let i = 0; i < processors.length; i++) processors[i].tick?.();
  }

  // ------------------------------------------------------------ object

  const input        = {
    keyboard, mouse, pointers: ptr, pads: padView, controls, controlEdges, frameEdges, stats, keyPrevent, queue: q, fixedStep, element,
    time: 0, dt: 0, frame: 0, focused: false, visible: true, textFocused: false,
    width: rectW, height: rectH, dpr: 1,
    locked: false, lockError: 0, lockErrorName: '', lockErrorMessage: '', lockEverSucceeded: false,
    keyboardBlocked: false, pointerBlocked: false, padBlocked: false, activationUsed: false,
    replaying: false, recording: false, replayFrame: 0,
    beginFrame, beginTick,
    claim(mask) {
      if (mask & CLAIM_KEYBOARD) claims[0]++;
      if (mask & CLAIM_POINTER) claims[1]++;
      if (mask & CLAIM_GAMEPAD) claims[2]++;
    },
    release(mask) {
      if (mask & CLAIM_KEYBOARD && claims[0] > 0) claims[0]--;
      if (mask & CLAIM_POINTER && claims[1] > 0) claims[1]--;
      if (mask & CLAIM_GAMEPAD && claims[2] > 0) claims[2]--;
    },
    claimed(mask) {
      return (mask & CLAIM_KEYBOARD && claims[0] > 0) || (mask & CLAIM_POINTER && claims[1] > 0) || (mask & CLAIM_GAMEPAD && claims[2] > 0) ? true : false;
    },
    onGesture(hook) { hooks.push(hook); },
    requestPointerLock(unadjusted = true) {
      if (input.replaying) return false;
      if (!element || typeof element.requestPointerLock !== 'function') {
        input.lockErrorName = 'NotAvailable'; input.lockErrorMessage = '';
        pushLockError(LOCK_ERR_UNAVAILABLE, perf());
        return false;
      }
      stats.lockRequests++;
      issueLock(unadjusted && !unadjustedRefused);
      return true;
    },
    exitPointerLock() {
      if (doc && element && doc.pointerLockElement === element && doc.exitPointerLock) doc.exitPointerLock();
    },
    requestFullscreen(target) {
      const t = target ?? element;
      if (input.replaying || !t || typeof t.requestFullscreen !== 'function') return false;
      input.activationUsed = true;
      try {
        const r = t.requestFullscreen();
        if (r && typeof (r                 ).catch === 'function') (r                 ).catch(() => {});
      } catch { return false; }
      return true;
    },
    record(rec) {
      recorder = rec;
      input.recording = true;
      writePrelude(rec);
    },
    stopRecording() { recorder = null; input.recording = false; },
    replay(bytes, opts = {}) {
      replayer = createReplayer(bytes);
      replayLoop = opts.loop ?? false;
      replayEnd = opts.onEnd ?? null;
      input.replaying = true;
      input.replayFrame = 0;
      q.count = 0;
      applyPreludeIfAny();
    },
    stopReplay() { if (replayer) { replayEnd = null; finishReplay(); } },
    stateHash,
    setArea(width, height, dpr = 1) {
      rectW = width; rectH = height; rectDpr = dpr;
      const s = clearScratch(q);
      s[0] = width; s[1] = height; s[2] = dpr;
      push(q, EV_RESIZE, 0, perf(), 3);
    },
    refreshRect,
    addProcessor(p) {
      processors.push(p);
      processors.sort((a, b) => a.order - b.order);
    },
    removeProcessor(p) {
      const i = processors.indexOf(p);
      if (i >= 0) processors.splice(i, 1);
    },
    defineControl(name, count) {
      if (named.has(name)) throw new Error(`input: control '${name}' is already defined`);
      if (nextControl + count > CTRL_TOUCH_BASE + TOUCH_CONTROL_SLOTS) throw new Error('input: no room for more named controls');
      const id = nextControl;
      nextControl += count;
      named.set(name, id);
      namedSize.set(name, count);
      (input                               ).controlsVersion++;
      return id;
    },
    controlByName(name) { return named.get(name) ?? -1; },
    controlSize(name) { return namedSize.get(name) ?? 0; },
    controlsVersion: 0,
    resetState() { resetDevices(); },
    detach,
  };

  // ------------------------------------------------------------ attach

  const listeners                                                                          = [];
  const on = (t                       , type        , fn          , opts                                    = false)       => {
    if (!t) return;
    t.addEventListener(type, fn, opts);
    listeners.push([t, type, fn, opts]);
  };

  if (element) {
    on(element, 'pointerdown', onPointerDown);
    on(element, 'pointermove', onPointerMove);
    on(element, 'pointerup', onPointerUp);
    on(element, 'pointercancel', onPointerCancel);
    on(element, 'pointerleave', onPointerLeave);
    on(element, 'wheel', onWheel, { passive: false });
    on(element, 'contextmenu', onContextMenu);
    if (options.touchAction ?? true) {
      const st = element.style;
      if (st) {
        st.setProperty('touch-action', 'none');
        st.setProperty('user-select', 'none');
        st.setProperty('-webkit-user-select', 'none');
        st.setProperty('-webkit-touch-callout', 'none');
        st.setProperty('-webkit-tap-highlight-color', 'transparent');
      }
    }
    if (focusOnDown && element.hasAttribute && element.setAttribute && !element.hasAttribute('tabindex')) {
      element.setAttribute('tabindex', '-1');
      element.style?.setProperty('outline', 'none');
    }
    const factory = options.resizeObserver !== undefined ? options.resizeObserver
      : typeof ResizeObserver !== 'undefined' ? (cb            ) => new ResizeObserver(cb) : null;
    if (factory) { ro = factory(() => refreshRect()); ro.observe(element); }
  }
  on(win, 'keydown', onKeyDown);
  on(win, 'keyup', onKeyUp);
  on(win, 'blur', onBlur);
  on(win, 'focus', onFocus);
  on(win, 'resize', onResize);
  on(win, 'scroll', onResize, { capture: true, passive: true });
  on(win, 'gamepadconnected', onPadConnected);
  on(doc, 'visibilitychange', onVisibility);
  on(doc, 'pointerlockchange', onLockChange);
  on(doc, 'pointerlockerror', onLockError);
  on(doc, 'focusin', onFocusIn);
  on(doc, 'focusout', onFocusOut);

  /** Size, focus, visibility and text focus as the DOM reports them now (at attach and after a replay). */
  function pushInitialState()       {
    const t = perf();
    const s = clearScratch(q);
    s[0] = rectW; s[1] = rectH; s[2] = rectDpr;
    push(q, EV_RESIZE, 0, t, 3);
    if (doc) {
      clearScratch(q);
      push(q, doc.hasFocus && doc.hasFocus() ? EV_FOCUS : EV_BLUR, 0, t, 0);
      clearScratch(q)[0] = doc.visibilityState === 'hidden' ? 0 : 1;
      push(q, EV_VISIBILITY, 0, t, 1);
      textFocusState = doc.activeElement !== element && isUiTarget(doc.activeElement, uiSelector);
      clearScratch(q)[0] = textFocusState ? 1 : 0;
      push(q, EV_TEXT_FOCUS, 0, t, 1);
    } else if (win === null) {
      // No DOM: a headless input is focused unless told otherwise.
      clearScratch(q);
      push(q, EV_FOCUS, 0, t, 0);
    }
  }

  // Initial state, applied by the first beginFrame().
  if (element) refreshRect();
  pushInitialState();
  function probePads()       {
    if (!nav || pads.unavailable || typeof nav.getGamepads !== 'function') return;
    try {
      const list = nav.getGamepads();
      for (let i = 0; i < list.length; i++) if (list[i]) pads.known = true;
    } catch { pads.unavailable = true; }
  }
  probePads();

  function detach()       {
    for (const [t, type, fn, opts] of listeners) t.removeEventListener(type, fn, opts);
    listeners.length = 0;
    if (ro) { ro.disconnect(); ro = null; }
    input.exitPointerLock();
  }

  return input;
}
