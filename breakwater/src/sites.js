import { DEPTH, EXTENSION, QUAY, WATERFRONT, WEST, WIDTH, inCity, shore } from './geography.js'

// What a map tells the engine about its ground. The voxels come from the
// builders in district.js and mole.js. All values are in metres.
// left/right   where the land of a row begins and ends
// contains     whether somebody can stand there, with a margin to the water
// rural        turf and loam instead of paving under the surface
// haze         how thick the air is, against the town between its hills
// walls        retaining walls as [x,z,x2,z2], the land lies on the left
const mill = {
  id:'mill', title:'Mill District', sector:'Hotel Square', width:WIDTH, depth:DEPTH,
  size:'240 × 144 m',
  apron:EXTENSION, haze:1, rural:x=>x<WEST,
  left:shore, right:z=>z<QUAY ? WIDTH : WATERFRONT,
  contains:inCity,
  walls:[[WEST,-EXTENSION,WIDTH+EXTENSION,-EXTENSION],[WIDTH+EXTENSION,-EXTENSION,WIDTH+EXTENSION,QUAY],
    [WIDTH+EXTENSION,QUAY,WATERFRONT,QUAY],[WATERFRONT,QUAY,WATERFRONT,DEPTH+EXTENSION],
    [WATERFRONT,DEPTH+EXTENSION,WEST,DEPTH+EXTENSION]],
  intro:'Press E to open doors, raise gates or get in a car. Use the yellow panels to retract the supports under the hotel’s winter garden or the water tower.',
  route:'Find the old mine west of town, take the sewer steps by the bus stop, or drive east to the ferry landing.',
}

// A walled island. The southern lane ends at a slip for boats on the east side.
export const SPAN = 72, SLIP = {x:64,z:42,end:47}
const slipped = z => z>=SLIP.z && z<SLIP.end
const mole = {
  id:'mole', title:'Copper Mole', sector:'Bridge Street', width:SPAN, depth:SPAN,
  size:'72 × 72 m',
  apron:0, haze:.42, rural:()=>false,
  left:()=>0, right:z=>slipped(z) ? SLIP.x : SPAN,
  contains(x,z,margin=0) {
    if (!(x>=margin && z>=margin && x<=SPAN-margin && z<=SPAN-margin)) return false
    return x<=SLIP.x-margin || z<=SLIP.z-margin || z>=SLIP.end+margin
  },
  walls:[[0,0,SPAN,0],[SPAN,0,SPAN,SLIP.z],[SPAN,SLIP.z,SLIP.x,SLIP.z],[SLIP.x,SLIP.z,SLIP.x,SLIP.end],
    [SLIP.x,SLIP.end,SPAN,SLIP.end],[SPAN,SLIP.end,SPAN,SPAN],[SPAN,SPAN,0,SPAN],[0,SPAN,0,0]],
  intro:'A small island packed with things to bring down. Fell the chimney, take the piers out from under the viaduct, or fold the car park floor by floor.',
  route:'The timber yard burns well. The yellow panels drop the crane load, release the gasholder and sound the horn.',
}

export const sites = {mill,mole}
export const siteOf = id => Object.hasOwn(sites,id) ? sites[id] : null
