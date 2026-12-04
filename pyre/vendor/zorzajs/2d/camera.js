import { fail } from '../core/assert.js';

                                  
             
             
                
                                                                                
                      
 

                                                 

export class Camera2D {
  #x = 0;
  #y = 0;
  #zoom = 1;
  pixelSnap         ;

  constructor(options                  = {}) {
    this.pixelSnap = options.pixelSnap ?? false;
    this.setView(options.x ?? 0, options.y ?? 0, options.zoom ?? 1);
  }

  get x()         { return this.#x; }
  get y()         { return this.#y; }
  /** CSS pixels per world unit. */
  get zoom()         { return this.#zoom; }

  setView(x        , y        , zoom = this.#zoom)       {
    if (!finite32(x) || !finite32(y) || !finite32(zoom) || Math.fround(zoom) <= 0 ||
      !finite32(x * zoom) || !finite32(y * zoom)) {
      fail('2D camera: expected a finite center and positive zoom');
    }
    this.#x = x;
    this.#y = y;
    this.#zoom = zoom;
  }
}

export function finite32(n        )          {
  return Number.isFinite(Math.fround(n));
}

/** CSS position of the world origin on an axis. Rendering and picking share the snap. */
export function screenOffset(center        , zoom        , cssSize        , pixels        , snap         )         {
  const offset = cssSize * 0.5 - center * zoom;
  if (!snap || pixels === 0 || cssSize === 0) return offset;
  const ratio = pixels / cssSize;
  return Math.round(offset * ratio) / ratio;
}
