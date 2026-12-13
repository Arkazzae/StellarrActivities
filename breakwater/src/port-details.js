import { M } from './materials.js'
import { frame } from './harbour.js'
import { lampCells } from './fixtures.js'

function desk({box},x,z){
  box(x,0,z,18,1,7,M.Timber)
  for(const a of [x,x+15]) box(a,1,z,3,6,7,M.Wood)
  box(x,7,z,18,1,7,M.Plank)
  box(x+5,8,z+2,3,2,2,M.Black)
  box(x+2,10,z+1,9,6,1,M.Iron)
  box(x+3,11,z+2,7,4,1,M.TealLight)
  box(x+4,12,z+3,3,1,1,M.Cream)
  box(x+3,8,z+5,8,1,2,M.Iron)
  box(x+14,8,z+3,2,2,2,M.Red)
  box(x+16,9,z+3,1,1,1,M.Red)
  for(const a of [x+5,x+10]) for(const b of [z+9,z+13])box(a,0,b,1,4,1,M.Iron)
  box(x+5,4,z+9,6,1,5,M.TealDark)
  box(x+5,5,z+13,6,6,1,M.Teal)
}
export function portDetails(world,level) {
  const g=frame(world,level.lights)
  const {box}=g
  // Green switch just inside the sliding doors.
  box(213,9,198,3,5,1,M.Iron)
  box(214,11,199,1,1,1,M.Leaf)
  box(213,0,198,1,10,1,M.Iron)
  const hall=g.sub(176,0,76)
  desk(hall,64,100)
  for(const x of [6,12,18,24]){
    hall.box(x,9,9,2,4,2,M.RedDark)
    hall.box(x,13,9,2,1,2,M.Tin)
  }
  // Manuals, parts bins and jars at the back of the dockmaster's office.
  const office=g.sub(348,0,284,3)
  desk(office,24,16)
  for(const x of [2,64]){
    for(const z of [24,42]) office.box(x,0,z,2,20,2,M.Timber)
    for(let y=1;y<=19;y+=6){
      office.box(x,y,24,2,1,19,M.Plank)
      if(y===19) continue
      for(let z=26;z<41;z+=2) office.box(x,y+1,z,2,2+(z+y)%3,2,[M.Teal,M.Red,M.Cream,M.Blue,M.Wood][(z+y)%5])
    }
  }
  level.lamps=lampCells(world,179,270,80,192,42)
}
