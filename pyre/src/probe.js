import { M, materials,                                      } from './materials.js';
import { formatTemperature } from './temperature.js';
import { s } from './i18n.js';
                                        
import { pumpStrength } from './gravity.js';

// What sits in one cell, read the same way by the cursor probe, the status
// bar and (later) the pinned inspector.
                          
                 
               
                                                                    
                 
                                                                     
                
 

const switchable = new Set        ([M.switch, M.gravPump, M.pump, M.tempSensor, M.pressureSensor, M.cloner, M.drain, M.piston]);

export function probe(world       , x        , y        , view      )          {
  const i = y * world.width + x, a = world.air.map[i];
  const k = world.kind[i]            ;
  const thresholded = k === M.tempSensor || k === M.pressureSensor;
  const parts           = [];
  if (k === M.cloner && world.meltProduct[i]) parts.push('→ ' + materials[world.meltProduct[i]].name);
  if (switchable.has(k)) {
    parts.push(world.content[i]
      ? (thresholded ? s.probe.over : k === M.piston ? s.probe.out : s.probe.on)
      : (thresholded ? s.probe.under : k === M.piston ? s.probe.in : s.probe.off));
  }
  const gx = world.gravity.gx[a], gy = world.gravity.gy[a];
  const value = view === 'pressure' ? world.pressureAt(i).toFixed(2).replace('.', ',').replace('-', '−') + s.probe.unit
    : view === 'gravity' ? s.probe.gravityAt + Math.sqrt(gx * gx + gy * gy).toFixed(2).replace('.', ',')
      : formatTemperature(k ? world.temp[i] : world.air.heat[a]);
  return { kind: k, name: materials[k].name, detail: parts.join(' · '), value };
}

// ---- The pinned inspector ---------------------------------------------------
                           
                
                                                                                    
                
               
               
                                                               
                                
               
 
                                
                     
                           
               
                            
               
 
                             
                 
               
                
               
                   
                                                                           
                
                  
                                                                              
                      
                                  
 

// Słowo fazy czytane z katalogu przy każdym odczycie; pustą komórkę inspektor
// nazywa powietrzem, nie próżnią.
const phaseWord = (phase       ) => phase === 'empty' ? s.probe.air : s.phases[phase];
const fieldText = (q        ) => q.toFixed(2).replace('.', s.probe.decimal);
export const pressureText = (p        ) => Math.abs(p) < .005 ? s.probe.zeroUnits : (p > 0 ? '+' : '−') + Math.abs(p).toFixed(2).replace('.', ',') + s.probe.unit;
const HZ = 40;

export function inspect(world       , x        , y        )             {
  const i = y * world.width + x, a = world.air.map[i];
  const k = world.kind[i]            ;
  const temp = k ? world.temp[i] : world.air.heat[a];
  const vx = k ? world.drift[i] : world.air.u[a], vy = k ? world.fall[i] : world.air.v[a] + world.air.lift[a];
  const life = (k === M.fire || k === M.smoke || k === M.plasma) && world.life[i] ? world.life[i] / HZ : null;
  return {
    kind: k, name: materials[k].name, phase: phaseWord(materials[k].phase), temp,
    pressure: world.pressureAt(i), speed: Math.sqrt(vx * vx + vy * vy), heading: Math.atan2(vy, vx) * 180 / Math.PI,
    life, component: componentInfo(world, i, k),
  };
}

function componentInfo(world       , i        , k          )                       {
  const t = world.temp[i], on = world.content[i] ? 1 : 0;
  const firing = world.chargeUntil[i] > world.tick;
  const ju = (t0        ) => (t0 - 20) * .05;
  const fromJu = (v        ) => 20 + v / .05;
  switch (k) {
    case M.tempSensor:
      return {
        stateLabel: s.probe.mode, states: [s.probe.overThreshold, s.probe.underThreshold], state: on         , live: firing ? s.probe.sends : s.probe.waits,
        setpoint: { label: s.probe.threshold, value: t, text: formatTemperature(t), step: 5, toTemp: v => v, note: s.probe.savedAsShell },
      };
    case M.pressureSensor:
      return {
        stateLabel: s.probe.mode, states: [s.probe.overThreshold, s.probe.underThreshold], state: on         , live: firing ? s.probe.sends : s.probe.waits,
        setpoint: { label: s.probe.threshold, value: ju(t), text: pressureText(ju(t)), step: .05, toTemp: fromJu, note: s.probe.shell(formatTemperature(t)) },
      };
    case M.pump: {
      const target = Math.max(-10, Math.min(10, ju(t)));
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on         , live: s.probe.block + pressureText(world.air.pressure[world.air.map[i]]),
        setpoint: { label: s.probe.setpoint, value: target, text: pressureText(target), step: .1, toTemp: fromJu, note: s.probe.shell(formatTemperature(t)) },
      };
    }
    case M.switch:
      return { stateLabel: s.probe.state, states: [s.probe.open, s.probe.closed], state: on         , live: on ? s.probe.passes : s.probe.breaks, setpoint: null };
    case M.piston:
      return { stateLabel: s.probe.state, states: [s.probe.retract, s.probe.extend], state: on         , live: '', setpoint: null };
    case M.gravPump: {
      // The housing temperature is the field: warm attracts, cold repels.
      const q = pumpStrength(t);
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on         , live: '',
        setpoint: {
          label: s.probe.fieldStrength, value: q, step: .5, note: s.probe.shell(formatTemperature(t)),
          text: q > 0 ? s.probe.attracts(fieldText(q)) : q < 0 ? s.probe.repels(fieldText(-q)) : s.probe.noField,
          toTemp: v => v > 0 ? Math.max(2, Math.min(14, v) / .045) : v < 0 ? Math.min(-2, Math.max(-14, v) / .06) : 0,
        },
      };
    }
    case M.cloner:
    case M.drain:
      return {
        stateLabel: s.probe.state, states: [s.probe.offCap, s.probe.onCap], state: on         , setpoint: null,
        live: k === M.cloner ? (world.meltProduct[i] ? s.probe.feeds + materials[world.meltProduct[i]].name : '')
          : world.meltProduct[i] ? s.probe.catches + materials[world.meltProduct[i]].name : s.probe.catchesAll,
      };
    default:
      return null;
  }
}

// One line for the status bar: "Lawa · 1150 °C · x 350 · y 195".
export function probeLine(r         , x        , y        ) {
  return [r.name, r.detail, r.value, 'x ' + x + ' · y ' + y].filter(Boolean).join(' · ');
}

// Polish counting forms: 1 cząstka, 2–4 cząstki, 5+ cząstek (12–14 cząstek).
export function particles(n        ) {
  const tens = n % 100, ones = n % 10;
  // Katalog widzi tylko przedziały 1 / 2–4 / reszta, a polszczyzna każe 22 czy
  // 1934 liczyć jak "2–4" — formę wyznacza więc rachunek poniżej, katalog tylko
  // podaje słowo w wybranej formie.
  const few = ones >= 2 && ones <= 4 && (tens < 12 || tens > 14);
  return new Intl.NumberFormat('pl-PL').format(n) + ' ' + s.probe.particle(n === 1 ? 1 : few ? 3 : 5);
}
