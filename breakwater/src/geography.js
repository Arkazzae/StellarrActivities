// Plan coordinates in metres. The old town starts at WEST, and the
// shipyard projects into the sea beyond the fish market at EAST.
export const WEST = 48, EAST = WEST+144, QUAY = 48, WIDTH = EAST+QUAY, DEPTH = 144

// An apron beyond the old city grid carries the coast road and footpath.
// The two bends behind the clinic join it to the last north/south street.
export const WATERFRONT = EAST+13
export const EXTENSION = 20
export const COAST_ROAD = {
  gate:200.75, avenue:196.5, returnX:165.75, south:132, radius:7.75,
  start:34.5, gateRadius:5, narrow:2.375, wide:3.25,
}
const ease = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t)
export function quayLane(z) {
  const {gate,avenue}=COAST_ROAD
  return gate+(avenue-gate)*ease((z-46)/20)
}
export function quayWidth(z) {
  const {narrow,wide}=COAST_ROAD
  return narrow+(wide-narrow)*ease((z-46)/14)
}
// Signed transverse distance. The positive side always faces the sea.
export function quayOffset(x,z) {
  const {gate,avenue,returnX,south,radius,start,gateRadius}=COAST_ROAD
  if(z>=south) {
    const dx=Math.max(0,returnX+radius-x,x-avenue+radius)
    return Math.hypot(dx,z-south)-radius
  }
  if(z<start) return Math.hypot(x-gate+gateRadius,z-start)-gateRadius
  return x-quayLane(z)
}

// Sample on the same quarter-metre rows as the stepped sea wall.
export function shore(z) {
  const v=(Math.floor(z*4)+.5)/4
  return Math.round(8*(4.7+2.35*Math.sin(v*.12)+1.08*Math.sin(v*.31+.7)+
    .61*Math.sin(v*.63+2)+.32*Math.sin(v*1.15)+.15*Math.sin(v*2.7)))/8
}

export function inCity(x,z,margin=0) {
  if (!(x>=margin && z>=margin && x<=WIDTH-margin && z<=DEPTH-margin &&
      (x<=WATERFRONT-margin || z<=QUAY-margin))) return false
  if (x>=10+margin) return true
  const end=Math.floor((z+margin)*4)
  for(let row=Math.floor((z-margin)*4);row<=end;row++)
    if (x-margin<shore(row/4)) return false
  return true
}

// Also evaluated in the ground shader for the wheel ruts. Two branches
// meet the avenues on the west side of the district.
export const trail = z => 24+5.7*Math.sin(z*.097+.3)+2.7*Math.sin(z*.183-.6)
export function roadDistance(x,z) {
  const dx=x-trail(z)
  const bend=2.2*Math.sin((WEST-x)*.23)
  return Math.min(Math.abs(dx),Math.max(-dx,
    Math.min(Math.abs(z-77.75-bend),Math.abs(z-112.25+bend))))
}
