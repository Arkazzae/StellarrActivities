// One cell's worth of state, as a plain record. The cursor probe, the status
// bar and the pinned inspector read a cell through this, never through the
// World itself: in worker mode the chamber lives on another thread, and the
// worker answers cell questions with the very same record (see sim-worker-app
// .ts). Keeping the readers off World is what lets the page stay a view.
import { materials,               } from './materials.js';
                                        

                             
                 
               
                                                               
                  
                      
                                                                   
                      
               
                
               
                                                                           
               
               
               
                  
                      
                                                                        
                     
                
                
               
 

/** Reads one cell plus its air block and gravity column, for probe/inspect. */
export function sampleCell(world       , x        , y        )             {
  const i = y * world.width + x, a = world.air.map[i];
  return {
    kind: world.kind[i]            ,
    temp: world.temp[i],
    content: world.content[i],
    meltProduct: world.meltProduct[i],
    chargeUntil: world.chargeUntil[i],
    life: world.life[i],
    drift: world.drift[i],
    fall: world.fall[i],
    heat: world.air.heat[a],
    airU: world.air.u[a],
    airV: world.air.v[a],
    airLift: world.air.lift[a],
    airPressure: world.air.pressure[a],
    columnLoad: world.columnLoad[i],
    gravX: world.gravity.gx[a],
    gravY: world.gravity.gy[a],
    tick: world.tick,
  };
}

/** World.pressureAt, from the sample: the block's air plus the liquid head. */
export function samplePressure(s            ) {
  return s.airPressure + (s.kind !== 0 && materials[s.kind].phase !== 'gas' ? s.columnLoad : 0);
}