// Inventory indices only identify a held model. The ordered action stream
// also has switches (5), torch cuts (6) and vehicle commands (7 through 73).
export const action = {
  crush:74, bore:75, grip:76, release:77, laser:78, place:79, pulse:80,
}
export const slots = [
  {name:'Sledgehammer',     range:2.4,  command:0},
  {name:'Circular saw',     range:2.1,  command:1},
  {name:'Jackhammer',       range:2.65, command:2},
  {name:'Blowtorch',        range:2.85, command:3, continuous:true},
  {name:'Extinguisher',     range:5.2,  command:4, continuous:true},
  {name:'Hydraulic crusher',range:3.3,  command:action.crush},
  {name:'Tunnel borer',     range:4.5,  command:action.bore,  continuous:true},
  {name:'Gravity grip',     range:9,    command:action.grip,  continuous:true},
  {name:'Cutting laser',    range:25,   command:action.laser, continuous:true},
  {name:'Pulse charge',     range:4,    command:action.place},
]
export const chargeLimit = 3
