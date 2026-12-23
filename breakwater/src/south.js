import { plantTrees } from './trees.js'
import { flowers, ivy, shrub, tuft } from './garden.js'
import { M, masonry, steel } from './materials.js'
import { bench, crate, drum, pallet } from './harbour.js'

// Signs are part of the masonry or sheet metal they are painted on.
const type = {
  A:[2,5,7,5,5], B:[6,5,6,5,6], C:[3,4,4,4,3], D:[6,5,5,5,6],
  E:[7,4,6,4,7], I:[7,2,2,2,7], K:[5,5,6,5,5], L:[4,4,4,4,7],
  O:[2,5,5,5,2], P:[6,5,6,4,4], R:[6,5,6,5,5], S:[3,4,2,1,6],
  T:[7,2,2,2,2], U:[5,5,5,5,7], W:[5,5,5,7,5], Y:[5,5,2,2,2],
  Z:[7,1,2,4,7], 8:[7,5,7,5,7],
  1:[2,6,2,2,7], 2:[6,1,2,4,7], N:[5,7,7,7,5], ' ':[0,0,0,0,0],
}
function enamel(g,word,base,ink,scale=1) {
  const {box}=g.of(steel)
  const width = (word.length*4-1)*scale, left = -Math.floor(width/2)
  box(left-2,0,0,width+4,5*scale+4,1,base)
  let x=left
  for (const letter of word) {
    type[letter].forEach((bits,row)=>{
      for (let k=0;k<3;k++) if (bits & (4>>k))
        box(x+k*scale,2+(4-row)*scale,0,scale,scale,1,ink)
    })
    x += 4*scale
  }
}

function seat(g) {
  const {box}=g.of()
  for (const x of [-7,6]) {
    box(x,0,0,2,9,1,M.TealDark)
    box(x,0,4,2,4,1,M.TealDark)
    box(x,3,0,2,1,5,M.TealDark)
  }
  for (let z=0;z<5;z++) box(-9,4,z,19,1,1,z%2?M.Wood:M.Plank)
  for (const y of [6,9]) box(-9,y,0,19,2,1,M.Wood)
}

function timetable(g) {
  const {box}=g.of(steel)
  box(-9,0,0,19,16,1,M.TealDark)
  box(-8,1,1,17,14,1,M.White)
  box(-8,12,1,17,3,1,M.Blue)
  for (let k=0;k<5;k++) {
    box(-7,2+2*k,1,2,1,1,k%2 ? M.Red : M.Teal)
    box(-4,2+2*k,1,6+k%3,1,1,M.Steel)
    box(5,2+2*k,1,3,1,1,M.Steel)
  }
}

// Double-ended streetcar. Both entrances line up with the platforms.
// The bodies of the wheelsets actually support the car, not the steps.
function tram(g) {
  const {box,beam,sub,lamp}=g.of(steel)
  box(-9,4,-54,19,2,109,M.Rubber)
  box(-10,6,-55,21,1,111,M.Timber)
  for (const z of [-48,-38,38,48]) {
    box(-7,2,z-1,15,2,3,M.Steel)
    for (const x of [-6,6]) {
      box(x-1,0,z-2,3,5,5,M.Iron)
      box(x-1,1,z-3,3,3,7,M.Iron)
      box(x-2,1,z-1,5,3,3,M.Steel)
    }
  }
  for (const s of [-1,1]) {
    const end = sub(0,0,s*57,s===1?0:2)
    end.box(-7,5,-1,15,22,2,M.Red)
    end.box(-7,14,0,15,12,1,M.Cream)
    end.box(-6,15,0,13,9,1,M.Rubber)
    end.box(-5,16,0,11,7,1,M.Glass)
    end.beam(-4,15,1,0,20,1,M.Iron)
    end.box(-8,12,1,17,1,1,M.White)
    end.box(-7,5,1,15,2,1,M.Iron)
    end.box(-1,4,2,3,2,2,M.Rubber)
    end.box(-2,8,1,5,4,1,M.Tin)
    end.box(-1,9,2,3,2,1,s<0?M.Lamp:M.Tail)
    for (const x of [-9,7]) {
      end.box(x,6,-2,3,21,2,M.Red)
      end.box(x,14,-1,3,12,1,M.Cream)
      end.box(x,16,-1,3,7,1,M.Glass)
      end.box(x,9,0,3,2,1,M.Orange)
      end.box(x,25,-2,3,1,2,M.White)
    }
    end.box(-4,25,-2,9,7,2,M.Cream)
    enamel(end.sub(0,24,0),'8',M.Black,M.Glow)

    // Controller with a brass handle and a red bell button on the dashboard.
    end.box(-7,7,-4,15,7,3,M.TealDark)
    end.box(-8,14,-5,17,1,4,M.Iron)
    end.box(-1,15,-5,3,1,2,M.Yellow)
    end.box(0,16,-4,1,1,1,s<0?M.Tail:M.Tin)
    end.box(4,15,-4,1,3,1,M.Tin)
    end.box(3,18,-4,3,1,1,M.Timber)
    end.box(-6,15,-4,3,1,1,M.Glow)
    end.box(-7,7,-12,1,19,1,M.Tin)
    end.box(7,7,-12,1,19,1,M.Tin)
    // Gauge bezel, brake handle, pedal and the wiper's spindle.
    end.box(-6,16,-4,3,2,1,M.Rubber)
    end.box(-5,16,-5,1,1,1,M.Cream)
    end.box(4,7,-8,3,1,3,M.Rubber)
    end.box(-4,15,2,1,1,1,M.Tin)
    end.box(-4,24,1,9,1,1,M.RedDark)

    const x=s*10
    box(x,7,-54,1,19,109,M.Red)
    box(x,14,-54,1,12,109,M.Cream)
    for (const z of [-48,-24,-12,0,12,24,48]) {
      box(x,15,z-5,1,9,11,M.Rubber)
      box(x,16,z-4,1,7,9,M.Glass)
      box(x,21,z-4,1,1,9,M.Tin)
    }
    box(x+s,12,-54,1,1,109,M.White)
    box(x+s,6,-55,1,1,111,M.RedDark)
    for (const z of [-40,28]) {
      box(s<0?-11:10,6,z,2,19,13,M.Air)
      box(x,6,z,1,1,13,M.Yellow)
      sub(x,7,s<0?z:z+12,s<0?3:1).door(0,0,0,13,18,'shop',M.Red)
      box(s<0?-12:10,4,z,3,1,13,M.Yellow)
      box(s<0?-14:13,2,z,2,1,13,M.Steel)
      for (const u of [z-1,z+13]) {
        box(x,7,u,1,18,1,M.TealDark)
        box(x-s,7,u,1,18,1,M.Yellow)
        box(s<0?-14:10,2,u,5,3,1,M.Iron)
        // Stainless edge strips protect the jambs beside the steps.
        const v=u+(u<z?-1:1)
        box(x+s,8,v,1,15,1,M.Tin)
        box(x+s,15,v,1,6,1,M.Rubber)
      }
    }
    // Riveted access covers and battery vents below the window line.
    for (const z of [-20,12]) {
      box(x+s,7,z,1,4,9,M.RedDark)
      for (let k=1;k<9;k+=2) box(x+s,8,z+k,1,2,1,M.Iron)
    }
    for (let z=-21;z<=21;z+=7) box(x+s,13,z,1,1,1,M.Tin)
    for (const z of [-46,46]) {
      box(x-s,3,z-3,1,1,7,M.Steel)
      box(x-s,4,z,1,2,1,M.Tin)
    }
    for (let z=-23;z<=23;z+=9) {
      box(s<0?-9:5,7,z,5,4,2,M.Timber)
      box(s<0?-9:5,10,z-3,5,1,5,M.Plank)
      box(s<0?-9:5,11,z+1,5,5,1,M.Teal)
    }
    box(4*s,24,-29,1,1,59,M.Tin)
    for (const z of [-29,0,29]) box(4*s,7,z,1,19,1,M.Tin)
    for (let z=-24;z<28;z+=9) {
      box(4*s,21,z,1,3,1,M.Timber)
      box(4*s,21,z-1,1,1,3,M.Yellow)
    }
  }
  box(-10,26,-55,21,1,111,M.Cream)
  box(-9,27,-55,19,1,111,M.Steel)
  box(-7,28,-54,15,1,109,M.Tin)
  for (let z=-42;z<=42;z+=21) box(-1,25,z-4,3,1,9,M.Lamp)
  for (const z of [-37,28]) {
    box(-5,29,z,11,2,10,M.Steel)
    for (let i=1;i<10;i+=2) box(-4,31,z+i,9,1,1,M.Iron)
  }
  // Twin articulated collectors, with a sprung contact strip at the wire.
  for (const x of [-4,4]) {
    box(x,29,-7,1,3,15,M.Rubber)
    for (const s of [-1,1]) {
      beam(x,32,s*5,x,39,s*14,M.Red)
      beam(x,39,s*14,x,46,s*2,M.Iron)
      box(-4,39,s*14,9,1,1,M.Tin)
    }
  }
  box(-7,46,-2,15,1,5,M.Steel)
  box(-6,47,0,13,1,1,M.Iron)
  lamp(0,22,-12,5,0xffd798)
  lamp(0,10,-61,5,0xffda91)
}

function platform(g,cables) {
  const {box,beam,sub}=g.of(steel)
  for (const x of [105,174]) {
    box(x,0,419,39,2,131,M.Concrete)
    const edge=x===105?143:174
    box(edge,1,419,1,1,131,M.White)
    for (let z=419;z<548;z+=5) box(edge+(x===105?-3:2),1,z,2,1,4,M.Yellow)
    for (let z=425;z<548;z+=12) box(x+5,1,z,28,1,1,M.Stone)
  }
  for (const z of [423,540]) {
    for (const x of [119,198]) {
      box(x-1,2,z-1,4,4,4,M.Iron)
      box(x,6,z,2,48,2,M.TealDark)
      box(x-1,10,z-1,4,2,4,M.Yellow)
      beam(x,40,z,x+(x===119?14:-14),51,z,M.TealDark)
    }
    box(119,51,z,81,1,2,M.TealDark)
    box(157,49,z,5,2,2,M.Rubber)
    box(159,48,z,1,1,1,M.Tin)
    cables.push([[159,48,z],[159,47,480],1])
  }
  cables.push([[119,53,423],[119,53,540],7],[[198,53,423],[198,53,540],7])
  // A glass canopy on cantilever brackets beside the station.
  for (let z=432;z<540;z+=26) {
    box(121,2,z,2,30,2,M.TealDark)
    box(120,2,z-1,4,4,4,M.Iron)
    for (const s of [-1,1]) beam(121,23,z,121+s*14,32,z,M.TealDark,2)
    box(102,32,z,38,2,2,M.TealDark)
  }
  box(102,34,430,38,1,110,M.Glass)
  for (let x=103;x<140;x+=6) box(x,34,430,1,1,110,M.Steel)
  box(139,33,430,1,2,110,M.TealDark)
  // Double-sided stop signs on the canopy cross members.
  for (const z of [432,536]) {
    for (const x of [126,132]) box(x,29,z,1,3,1,M.Steel)
    enamel(sub(129,20,z,2),'8',M.Blue,M.White)
    enamel(sub(129,20,z+1),'8',M.Blue,M.White)
  }
  for (const z of [458,510]) box(126,31,z,10,1,2,M.Lamp)
  for (const z of [465,495]) seat(sub(201,2,z,3))
  timetable(sub(201,6,480,3))
  box(201,2,480,2,4,2,M.Iron)
  for (const x of [153,165]) {
    beam(x,0,558,x,7,551,M.Iron,2)
    beam(x,0,548,x,7,552,M.Steel,2)
  }
  box(150,7,551,19,3,2,M.Red)
  for (let x=151;x<167;x+=5) box(x,7,550,2,3,1,M.White)
  tram(sub(159,0,480))
}

function clockTower(g) {
  const {box,beam,sub}=g.of(masonry)
  for (let side=0;side<4;side++) {
    const face=sub(0,0,0,side)
    face.box(-12,0,11,25,90,2,M.Brick)
    face.box(-12,0,10,3,90,4,M.Cream)
    for (let y=21;y<=61;y+=20) {
      for (const x of [-5,1]) {
        face.box(x,y,11,5,12,2,M.TealDark)
        face.box(x+1,y+1,12,3,10,1,M.Glass)
        face.box(x-1,y-1,12,7,1,2,M.Concrete)
      }
    }
    for (const y of [62,89]) {
      face.box(-14,y,11,29,2,4,M.Cream)
      face.box(-15,y+2,11,31,1,5,M.TealDark)
    }
    for (let y=-10;y<=10;y++) {
      const w=Math.round(Math.sqrt(105-y*y))
      face.box(-w,77+y,13,w*2+1,1,1,M.TealDark)
      if (Math.abs(y)<9) face.box(1-w,77+y,14,w*2-1,1,1,M.White)
    }
    for (let i=0;i<12;i++)
      face.box(Math.round(8*Math.cos(i*Math.PI/6)),77+Math.round(8*Math.sin(i*Math.PI/6)),14,1,1,1,M.Iron)
    face.beam(0,77,15,-4,80,15,M.Black)
    face.beam(0,77,15,4,82,15,M.Black)
    face.box(0,77,16,1,1,1,M.Yellow)
  }
  for (const y of [40,66]) box(-12,y,-12,25,1,25,M.Timber)
  box(-14,92,-14,29,1,29,M.TealDark)
  for (let y=0;y<24;y++) {
    const r=Math.ceil(14-y*.54)
    box(-r,93+y,-r,2*r+1,1,2*r+1,M.Teal)
    if (r>2) box(2-r,93+y,2-r,r*2-3,1,r*2-3,M.Air)
  }
  box(-1,117,-1,3,3,3,M.Yellow)
  box(0,120,0,1,9,1,M.Iron)
  beam(-4,124,0,4,124,0,M.Yellow)
  box(-5,123,0,2,3,1,M.Yellow)
  clockworks(sub(0,0,0))
}

function ticketOffice(g) {
  const {box,sub}=g.of()
  box(0,0,0,41,9,2,M.Wood)
  box(0,9,0,41,12,1,M.Glass)
  box(0,21,0,41,5,2,M.Timber)
  for (let x=0;x<41;x+=20) box(x,0,0,1,23,2,M.Timber)
  for (const x of [10,30]) {
    box(x-6,9,0,13,9,1,M.Air)
    box(x-9,8,-2,19,1,7,M.Plank)
    box(x-5,9,-2,4,4,3,M.Iron)
    box(x-4,10,0,2,2,1,M.Glow)
    box(x+3,9,-2,3,1,3,M.White)
    seat(sub(x,1,11,2))
  }
  for (const x of [0,40]) {
    box(x,0,2,1,26,34,M.TealDark)
    box(x,10,4,1,9,10,M.Glass)
  }
  box(40,1,19,1,19,11,M.Air)
  sub(40,1,29,1).door(0,0,0,11,19,'wood',M.Timber)
  box(0,0,36,41,26,2,M.TealDark)
  box(-1,26,-1,43,2,40,M.Wood)
  box(8,25,14,24,1,2,M.Lamp)
  for (let x=2;x<38;x+=6) {
    box(x,1,29,5,15,7,M.Steel)
    for (let y=3;y<16;y+=4) box(x+1,y,28,3,1,1,M.Tin)
  }
  enamel(sub(20,19,-1,2),'TICKETS',M.TealDark,M.White)
  // Stepped sorting trays and a pigeonhole rack behind the clerks.
  box(2,16,32,36,8,2,M.Timber)
  for (let x=2;x<38;x+=6) for (const y of [17,21]) {
    box(x+1,y,31,5,3,1,M.Black)
    box(x+1,y,30,4,1+(x+y)%2,1,y===21?M.White:M.Sand)
  }
  for (const x of [10,30]) {
    box(x+6,9,1,3,2,4,M.Timber)
    box(x+6,11,2,3,1,3,M.Cream)
    box(x+7,12,2,1,2,2,M.RedDark)
    box(x-1,8,-2,3,1,3,M.Tin)
    box(x,8,-2,1,1,2,M.Black)
  }
}

function station(g,world) {
  const {box,sub,lamp}=g.of(masonry)
  box(15,0,408,90,1,145,M.Sand)
  for (let x=17;x<103;x+=9) box(x,0,410,1,1,141,M.Stone)
  // Shallow barrel vault. Each section shares a complete face with its
  // neighbours. A clerestory and the glazed roof strips light the interior.
  for (const x of [15,103]) {
    box(x,0,408,2,42,145,M.Brick)
    box(x,0,408,2,5,145,M.Stone)
    for (let z=416;z<550;z+=24) {
      if (x===103 && (z===440 || z===512)) {
        box(x,1,z,2,20,16,M.Air)
        box(x,21,z,2,3,17,M.TealDark)
        sub(x,1,z+15,1).door(0,0,0,16,20,'glass',M.TealDark)
      } else {
        box(x,7,z,2,23,17,M.Glass)
        box(x,6,z-1,2,1,19,M.Cream)
        for (const y of [14,23]) box(x,y,z,2,1,17,M.TealDark)
      }
      box(x,24,z,2,9,17,M.Glass)
      box(x,24,z+8,2,9,1,M.TealDark)
      box(x,33,z-1,2,2,19,M.Cream)
    }
  }
  for (let x=-46;x<=46;x++) {
    const u=59+x, y=57-Math.round(x*x/126)
    box(u,y,406,1,2,149,Math.abs(x)<10?M.Glass:M.Roof)
    for (let z=408;z<=552;z+=24) {
      box(u,y-1,z,1,3,2,M.TealDark)
      if (z>408 && z<552) continue
      box(u,0,z===408?408:551,1,y,2,M.Brick)
      if (Math.abs(x)<33) {
        box(u,24,z===408?408:551,1,y-28,2,x%8 ? M.Glass : M.TealDark)
        box(u,y-4,z===408?407:553,1,2,1,M.Cream)
      }
    }
  }
  for (const z of [408,551]) {
    box(46,1,z,27,22,2,M.Air)
    box(13,0,z,93,4,2,M.Stone)
    box(46,1,z,27,4,2,M.Air)
    for (const x of [21,78]) {
      box(x,6,z,19,15,2,M.Glass)
      box(x+9,6,z,1,15,2,M.TealDark)
    }
    for (const y of [22,34,44]) box(27,y,z,65,1,2,M.TealDark)
    if (z===408) sub(72,1,z,2).door(0,0,0,27,21,'shop',M.TealDark)
    else g.door(46,1,z+1,27,21,'shop',M.TealDark)
  }
  for (let z=408;z<=552;z+=24) {
    box(14,39,z,92,2,2,M.TealDark)
    for (const x of [14,102]) box(x,0,z,4,41,3,M.Cream)
    for (let x=26;x<=92;x+=11) box(x,41,z,1,15-Math.round((x-59)**2/126),1,M.TealDark)
    if (z>408 && z<552) {
      box(59,29,z,1,10,1,M.Iron)
      box(53,28,z-1,13,1,4,M.TealDark)
      box(54,27,z,11,1,2,M.Lamp)
    }
  }
  box(21,22,394,59,2,14,M.TealDark)
  for (const x of [23,73]) {
    box(x,0,395,3,22,3,M.TealDark)
    box(x-1,0,394,5,4,5,M.Stone)
  }
  enamel(sub(50,24,407,2),'STATION',M.TealDark,M.White,2)
  enamel(sub(105,23,480,1),'STATION',M.TealDark,M.White)
  clockTower(sub(91,0,421))
  ticketOffice(sub(23,0,503))
  for (const z of [432,459,486]) {
    seat(sub(25,1,z,1))
    seat(sub(44,1,z,3))
    seat(sub(45,1,z,1))
  }
  timetable(sub(32,7,410))
  timetable(sub(17,7,470,1))
  // Coin lockers and paired leather cases beside the departures board.
  for (let x=74;x<100;x+=6) {
    box(x,1,543,6,19,8,M.Iron)
    for (let y=1;y<20;y+=6) {
      box(x,y,542,5,5,1,M.Teal)
      box(x+1,y+2,541,1,1,1,M.Tin)
    }
  }
  for (const [x,z,id] of [[38,437,M.RedDark],[33,437,M.Wood],[60,490,M.Teal]]) {
    box(x,1,z,4,6,9,id)
    for (const u of [z+2,z+6]) box(x,1,u,4,6,1,M.Timber)
    box(x+1,7,z+3,2,1,3,M.Timber)
  }
  stationSigns(g)
  lamp(59,24,480,9,0xffcb8b)
  world.building(9,0,393,98,129,169,[39,57,66,92])
}

// The old delivery van on a lift in the southern bay.
function van(g) {
  const {box}=g.of(steel)
  for (const z of [-7,6]) {
    box(-18,0,z,37,2,2,M.Iron)
    box(-2,0,z,5,21,2,M.Blue)
    box(-2,0,z,5,3,2,M.Yellow)
    for (const x of [-13,12]) {
      box(x-3,6,z,7,5,3,M.Rubber)
      box(x-2,5,z,5,7,3,M.Rubber)
      box(x-1,7,z-1,3,3,5,M.Tin)
    }
  }
  box(-18,2,-5,37,5,11,M.Yellow)
  box(-20,7,-6,42,3,13,M.Rubber)
  box(-20,10,-7,42,3,15,M.Orange)
  box(-10,13,-7,32,8,15,M.Yellow)
  box(-9,14,-7,9,6,15,M.Glass)
  box(-10,14,-6,2,6,13,M.Glass)
  box(-10,21,-7,32,1,15,M.White)
  box(2,16,-7,20,2,15,M.White)
  for (const z of [-6,4]) {
    box(-21,10,z,1,2,3,M.White)
    box(22,10,z,1,4,3,M.Red)
  }
  box(-21,9,-3,1,3,7,M.Iron)
  box(-22,8,-7,2,1,15,M.Tin)
  box(-22,8,-2,1,1,5,M.White)
}

function engineHoist(g) {
  const {box,beam}=g.of(steel)
  for (const x of [662,709]) {
    box(x-1,1,460,6,3,7,M.Iron)
    box(x,4,461,4,37,5,M.Yellow)
    for (let y=5;y<36;y+=5) box(x,y,461,4,2,5,M.Rubber)
    beam(x+1,28,463,x+1,1,477,M.Yellow,2)
    if (x===709) beam(x+1,28,463,x+1,1,449,M.Yellow,2)
  }
  box(661,41,460,53,4,7,M.Orange)
  box(661,42,459,53,1,1,M.Yellow)
  box(692,37,458,12,5,10,M.Steel)
  box(695,35,460,6,2,6,M.Yellow)
  // The pendant switch faces the north bay. The two-cell square above
  // the sling is the only link between the hanging load and the gantry.
  box(660,7,459,7,8,3,M.Yellow)
  box(660,13,458,7,1,1,M.Black)
  box(663,11,458,1,1,1,M.Tail)
  box(697,29,462,2,6,2,M.Iron)
  for (const x of [691,703]) for (const z of [458,467])
    beam(697,29,462,x,24,z,M.Steel)
  box(690,16,458,15,7,10,M.TealDark)
  box(692,15,460,11,1,6,M.Rubber)
  box(688,18,460,19,4,6,M.Iron)
  for (let x=691;x<=703;x+=4) {
    box(x,20,457,2,5,12,M.Tin)
    box(x,18,456,2,3,2,M.Steel)
    box(x,24,461,2,1,4,M.Iron)
  }
  for (const z of [458,466]) box(690,25,z,15,1,2,M.Red)
  box(688,19,461,1,3,4,M.Yellow)
  box(692,17,459,11,5,8,M.Air)
}

function workshop(g,world) {
  const {box,beam,lamp,sub}=g.of(masonry)
  box(640,0,406,114,1,153,M.Concrete)
  for (const x of [640,752]) {
    box(x,0,406,2,48,153,M.Blue)
    box(x,0,406,2,6,153,M.Stone)
    box(x,32,406,2,3,153,M.White)
    for (let z=410;z<550;z+=19) {
      box(x,37,z,2,8,13,M.Glass)
      box(x,37,z+6,2,8,1,M.Iron)
      box(x-1,35,z-1,4,2,15,M.Tin)
    }
    for (let z=412;z<=550;z+=8) box(x===640?639:754,6,z,1,26,1,M.Blue)
  }
  for (const z of [406,557]) {
    box(640,0,z,114,48,2,M.Blue)
    box(640,0,z,114,6,2,M.Stone)
    box(640,32,z,114,3,2,M.White)
    for (const x of [649,675,701,727]) {
      box(x,12,z,19,15,2,M.Glass)
      for (let i=0;i<19;i+=6) box(x+i,12,z,1,15,2,M.Rubber)
      box(x,20,z,19,1,2,M.Rubber)
      box(x-1,11,z-1,21,1,4,M.White)
    }
  }
  // Sawtooth northlights, with solid rafters beneath every glass riser.
  for (let z=406;z<558;z+=38) {
    box(639,47,z,116,2,2,M.Iron)
    box(639,49,z,116,10,1,M.Glass)
    for (let x=639;x<755;x+=13) box(x,49,z,1,10,1,M.Tin)
    for (let i=0;i<38;i++) {
      const h=10-Math.floor(i*10/38)
      for (const x of [640,752]) box(x,48,z+i,2,h,1,M.Blue)
      const lap=i && h!==10-Math.floor((i-1)*10/38)
      box(638,48+h,z+i,118,lap?2:1,1,M.Roof)
    }
    for (let x=658;x<748;x+=33) {
      box(x,45,z,1,3,1,M.Iron)
      box(x-11,44,z-1,23,1,3,M.Steel)
      box(x-10,43,z,21,1,1,M.Lamp)
    }
  }
  for (const z of [423,493]) {
    box(639,1,z,3,30,47,M.Air)
    box(638,31,z-3,5,3,53,M.Orange)
    for (const u of [z-3,z+47]) {
      box(638,0,u,5,31,3,M.White)
      for (let y=1;y<13;y+=4) box(637,y,u,1,2,3,M.Yellow)
    }
    sub(640,1,z,3).door(0,0,0,47,30,'gate',M.Tin)
    for (const u of [z+3,z+43]) {
      box(623,0,u,2,10,2,M.Yellow)
      box(623,6,u,2,2,2,M.Rubber)
      box(621,0,u-1,6,1,4,M.Iron)
      box(627,0,u,91,1,1,M.White)
    }
  }
  // Service entrance between the two fan housings, opposite the gap in
  // the parts shelves. The walk-in door is independent of the bay lifts.
  const service=sub(753,1,480,1)
  service.box(0,0,-1,13,19,3,M.Air)
  for(const x of [-1,13]) service.box(x,0,1,1,19,1,M.White)
  service.box(-2,19,1,17,2,6,M.Orange)
  service.door(0,0,0,13,19,'steel',M.Orange)
  enamel(sub(638,36,481,3),'AUTO',M.Orange,M.White,2)
  enamel(sub(696,30,405,2),'AUTO',M.Blue,M.White,2)
  // Parts lockers and stairs to the raised drawing office.
  box(714,26,409,38,1,72,M.Plank)
  for (const z of [410,444,478]) {
    box(714,1,z,2,26,2,M.Iron)
    beam(714,16,z,725,25,z,M.Iron,2)
  }
  for (let i=0;i<13;i++) {
    box(675+3*i,1+2*i,416,3,2,12,M.Wood)
    box(675+3*i,2+2*i,416,3,1,12,M.Plank)
  }
  for (const z of [416,427]) {
    beam(674,1,z,714,25,z,M.Iron)
    beam(674,10,z,714,36,z,M.Yellow)
    for (let i=0;i<13;i+=3) box(675+3*i,2+2*i,z,1,10,1,M.Iron)
  }
  box(714,35,428,1,1,53,M.Yellow)
  for (let z=428;z<=480;z+=4) box(714,27,z,1,8,1,M.Iron)
  box(714,35,480,38,1,1,M.Yellow)
  for (let x=714;x<751;x+=5) box(x,27,480,1,8,1,M.Iron)
  for (const z of [413,438]) {
    const desk=sub(750,27,z,3)
    bench(desk,0,0,21)
    seat(desk.sub(10,0,16,2))
    desk.box(7,9,3,9,1,3,M.White)
    desk.box(10,10,4,1,1,1,M.Blue)
  }
  timetable(sub(751,30,469,3))
  for (const z of [414,486]) {
    const shelf=sub(750,1,z,3)
    for (let x=0;x<=48;x+=16) shelf.box(x,0,0,2,24,10,M.Blue)
    for (let y=0;y<24;y+=10) {
      shelf.box(0,y,0,50,1,10,M.Orange)
      for (let x=3;x<48;x+=16) crate(shelf,x,y+1,1,11,7,8)
    }
  }
  bench(g,691,409,19)
  bench(sub(723,1,555,2),0,0,36)
  for (let x=668;x<=702;x+=4) {
    const h=5+x%3
    box(x,20-h,555,1,h,2,M.Iron)
    box(x-1,20,555,3,1,2,M.Tin)
    box(x,20-h,554,1,3,1,x%8?M.Red:M.Teal)
  }
  for (const x of [653,664]) {
    box(x,1,541,9,11,9,M.Red)
    for (let y=3;y<12;y+=3) box(x+1,y,540,7,1,1,M.Tin)
    box(x,12,541,9,1,9,M.Iron)
  }
  for (let i=0;i<5;i++) {
    const y=1+i*3
    box(651,y,487,9,3,7,M.Rubber)
    box(652,y,486,7,3,9,M.Rubber)
    box(654,y,489,3,3,3,M.Air)
  }
  for (const x of [648,657,666]) drum(g,x,1,410,M.Teal)
  pallet(g,618,0,479)
  crate(g,619,2,479)
  engineHoist(g)
  van(sub(698,1,517))
  serviceBays(g)
  lamp(690,37,444,8,0xffd69a)
  world.building(631,0,396,134,69,172,[26,47])
}

function newsstand(g) {
  const {box,beam,sub}=g
  box(-18,0,-15,37,2,31,M.Timber)
  for (let side=0;side<4;side++) {
    const wall=sub(0,0,0,side)
    const w=side%2?15:18
    const z=side%2?18:15
    wall.box(-w,2,z,w*2+1,7,1,M.Teal)
    wall.box(-w,9,z,w*2+1,13,1,M.Glass)
    wall.box(-w,22,z,w*2+1,3,1,M.TealDark)
    for (let x=-w;x<=w;x+=w) wall.box(x,0,z,2,25,2,M.TealDark)
    if (side!==1) {
      wall.box(-w,8,z-1,w*2+1,1,6,M.Plank)
      for (let x=-w+2;x<w-3;x+=4) {
        const color=[M.Yellow,M.Red,M.Blue,M.TealLight][Math.abs(x)%5%4]
        wall.box(x,9,z+1,3,4,1,color)
        wall.box(x,12,z+1,2,1,1,M.White)
        wall.box(x,10,z+1,1,1,1,M.Cream)
      }
    }
  }
  box(-19,25,-17,39,2,35,M.TealDark)
  box(-17,27,-15,35,1,31,M.Tin)
  box(-12,10,-15,24,10,1,M.Air)
  box(18,2,2,2,19,11,M.Air)
  sub(18,2,12,1).door(0,0,0,11,19,'shop',M.TealDark)
  for (let x=-20;x<=20;x+=2) beam(x,23,-16,x,19,-24,x%4?M.White:M.Red,2)
  enamel(sub(0,25,-18,2),'NEWS',M.Red,M.White)
  box(-11,9,-14,5,4,4,M.Iron)
  box(-10,11,-15,3,1,1,M.Glow)
  box(-1,23,0,3,2,3,M.Lamp)
  for (let x=-11;x<12;x+=6) {
    const z=x>5?10:8
    box(x,2,z,5,3,4,M.White)
    box(x,5,z,5,1,4,M.Sand)
  }
  seat(sub(-14,2,-1,1))
  periodicals(g)
}

// Octagonal bandstand. The open stairways line up with the garden paths.
function pavilion({box,beam,lamp,sub}) {
  function octagon(y,r,id,ring=false) {
    for (let z=-r;z<=r;z++) {
      const w=Math.min(r,Math.round(r*1.42)-Math.abs(z))
      if (ring && Math.abs(z)<r-1) {
        box(-w,y,z,2,1,1,id)
        box(w-1,y,z,2,1,1,id)
      } else box(-w,y,z,w*2+1,1,1,id)
    }
  }
  for (let y=0;y<6;y++) octagon(y,29-y%2,y<4?M.Stone:M.Wood,y<5)
  octagon(5,28,M.Plank)
  for (let i=0;i<4;i++) {
    const side=sub(0,0,0,i)
    side.box(-8,0,29,17,2,7,M.Stone)
    side.box(-8,2,29,17,2,4,M.Concrete)
    side.box(-8,4,28,17,2,2,M.Plank)
    for (const x of [-11,10]) {
      side.box(x,6,25,2,25,2,M.White)
      side.box(x-1,6,24,4,4,4,M.TealDark)
      side.box(x-1,27,24,4,3,4,M.TealDark)
      ivy(side.sub(x,29,28),317*i+x,13+(i+x+12)%6)
      side.beam(x,22,25,x<0?-3:3,30,25,M.White)
    }
    side.box(-11,30,25,23,2,2,M.White)
    side.beam(10,30,25,25,30,10,M.White,2)
    side.beam(10,14,25,25,14,10,M.Wood,2)
    for (let j=2;j<15;j+=3) side.box(10+j,6,25-j,1,8,1,M.White)
  }
  octagon(31,30,M.TealDarkMetal)
  for (let y=0;y<20;y++) {
    const r=31-Math.floor(27*y/19)
    octagon(32+y,r,y<2?M.TealDarkMetal:M.TealMetal,y<19)
    // Doubled eaves keep the diagonal panels connected at the pitch.
    octagon(32+y,Math.max(1,r-2),M.TealMetal,true)
  }
  for (const s of [-1,1]) for (const x of [-12,12]) {
    beam(x,32,s*31,0,52,2*s,M.TealLightMetal)
    beam(s*31,32,x,2*s,52,0,M.TealLightMetal)
  }
  octagon(52,5,M.TealDarkMetal)
  box(-1,53,-1,3,4,3,M.Yellow)
  box(0,57,0,1,6,1,M.Tin)
  box(-6,59,0,6,4,1,M.Red)
  box(0,27,0,1,4,1,M.Iron)
  box(-2,24,-2,5,3,5,M.Glow)
  box(-2,23,-2,5,1,5,M.TealDark)
  bandstand(sub(0,0,0))
  lamp(0,21,0,6,0xffd294)
}

// A cast gull lifting off from the crest of a wave.
function fountain(g) {
  const {box,beam}=g.of(masonry)
  function disc(r,y,h,id) {
    for (let z=-r;z<=r;z++) {
      const w=Math.floor(Math.sqrt(r*r-z*z))
      box(-w,y,z,w*2+1,h,1,id)
    }
  }
  disc(28,0,3,M.Stone)
  disc(29,3,2,M.Cream)
  disc(26,3,2,M.Air)
  disc(26,2,1,M.Teal)
  disc(26,3,1,M.Glass)
  disc(8,3,3,M.Cream)
  disc(6,6,4,M.Concrete)
  disc(7,10,1,M.TealDark)
  for (let i=0;i<14;i++) {
    const z=5-Math.round(i*i/18), w=7-Math.floor(i/3)
    box(-w,11+i,z-3,w*2+1,1,5,M.Teal)
    box(-w,11+i,z-4,w*2+1,1,1,M.TealLight)
  }
  box(-2,24,-8,5,4,16,M.White)
  box(-3,25,-5,7,4,11,M.Tin)
  box(-2,26,-11,5,5,5,M.White)
  box(-1,31,-10,3,1,4,M.White)
  box(-1,27,-15,3,2,4,M.Yellow)
  box(0,26,-15,1,1,1,M.Orange)
  for (const s of [-1,1]) {
    box(2*s,29,-10,1,1,1,M.Black)
    beam(s,26,6,s*3,27,13,M.White,2)
    for (let i=0;i<22;i++) {
      const z=-5+Math.floor(i*i/36)
      const y=27+Math.round(i<14?i*.88:12-(i-14)*.5)
      const d=10-Math.floor(i*.38)
      box((i+3)*s,y,z,1,2,d,M.White)
      box((i+3)*s,y+1,z,1,1,d,i>16?M.Roof:M.Tin)
    }
  }
}

function garden(g,world) {
  const {box,sub}=g
  // Leave the path surfaces to the city's stone shader. Only garden beds
  // and their low kerbs rise above it, including the chamfered corners.
  const beds=[[224,393,56,36],[309,393,78,36],[416,393,112,36],
    [223,530,89,36],[331,530,56,36],[416,530,112,36],
    [276,449,25,62],[507,449,21,62]]
  for (const [x,z,w,d] of beds) {
    for (let k=0;k<d;k++) {
      const inset=Math.max(0,6-k,7-d+k)
      box(x+inset,0,z+k,w-2*inset,1,1,M.Concrete)
      if (k>0 && k<d-1) box(x+inset+1,0,z+k,w-2*inset-2,1,1,M.Moss)
    }
    // A ribbon of flowers follows the walk, with taller shrubs behind.
    // The short beds beside the fountain are turned towards the basin.
    const flip=z===530 || x===507
    const edge=w<d
      ? sub(flip?x:x+w-1,1,flip?z:z+d-1,flip?3:1)
      : sub(flip?x+w-1:x,1,flip?z:z+d-1,flip?2:0)
    const length=Math.max(w,d), depth=Math.min(w,d), seed=x*977+z
    for (let t=7;t<length-6;t+=6) {
      const curve=Math.round(2*Math.sin((x+t)*.16))
      const clump=edge.sub(t,0,-8+curve)
      if (t%24===1) tuft(clump,seed+t)
      else flowers(clump,seed+Math.floor(t/24)*1103)
    }
    for (let t=9;t<length-8;t+=23) {
      const u=depth>25?20:14
      shrub(edge.sub(t,0,-u),seed+t*107,depth>25?5:3)
      tuft(edge.sub(t+7,0,2-u),seed+t)
      if (depth>25) {
        tuft(edge.sub(t-4,0,-u-6),seed-t)
        flowers(edge.sub(t+4,0,-u-5),seed+t*107)
      }
    }
  }
  plantTrees(g,'spruce',[[242,413,58],[352,411,51],[241,548,50],[289,548,68],[519,488,61]])
  plantTrees(g,'pine',[[480,410,62],[348,541,63],[511,542,59]])
  plantTrees(g,'linden',[[267,408,43],[435,411,46],[466,550,48]])
  plantTrees(g,'maple',[[325,408,49],[432,547,57]])
  plantTrees(g,'birch',[[511,412,50]])
  for (const [x,z,r] of [[331,427,0],[365,427,0],[450,427,0],[487,427,0],
    [364,531,2],[450,531,2],[487,531,2],[300,476,1],[507,466,3]]) seat(sub(x,1,z,r))
  for (const x of [295,390,535]) for (const z of [427,532]) {
    box(x-1,0,z-1,3,4,3,M.TealDark)
    box(x,4,z,1,23,1,M.TealDark)
    box(x-2,26,z-2,5,1,5,M.Iron)
    box(x-1,27,z-1,3,4,3,M.Glow)
    box(x-2,31,z-2,5,1,5,M.Iron)
    box(x,32,z,1,2,1,M.TealDark)
  }
  newsstand(sub(241,0,481))
  fountain(sub(349,0,480))
  pavilion(sub(461,0,480))
  parkDetails(g)
  world.building(214,0,457,49,35,47,[25])
  world.building(426,0,445,71,64,71,[31])
}

export function south(g,world) {
  const cables=[]
  station(g,world)
  platform(g,cables)
  garden(g,world)
  workshop(g,world)
  passengers(g)
  mechanic(g)
  teaGarden(g)
  return {cables,landmarks:[
    {x:56,z:473,title:'Station'},
    {x:159,z:480,title:'Tram'},
    {x:391,z:483,title:'Park'},
    {x:698,z:463,title:'Auto Shop'},
  ]}
}

// A step-through bicycle. The spokes touch both tyre and hub, so each
// wheel stays intact when the frame is cut free of the rack.
function cycle(g,id) {
  const {box,beam}=g.of(steel)
  for (const x of [-5,5]) {
    for (const s of [-1,1]) {
      box(x-1,3+3*s,0,3,1,1,M.Rubber)
      box(x+3*s,2,0,1,3,1,M.Rubber)
      for (const k of [-1,1]) beam(x+s,3+3*k,0,x+3*s,3+k,0,M.Rubber)
    }
    box(x-2,3,0,5,1,1,M.Steel)
    box(x,1,0,1,5,1,M.Steel)
  }
  beam(-5,3,1,-1,3,1,M.Iron)
  beam(-5,3,1,-2,7,1,id)
  beam(-2,8,1,-1,3,1,id)
  beam(-1,3,1,3,7,1,id)
  beam(5,3,1,3,9,1,id)
  box(-3,8,1,3,1,1,M.Timber)
  box(-1,3,1,1,1,2,M.Black)
  box(3,10,-1,1,1,5,M.Tin)
  for (const z of [-1,3]) box(2,10,z,2,1,1,M.Black)
  box(-7,7,0,5,1,1,M.Tin)
  box(-7,7,-1,1,1,1,M.Red)
  box(4,8,1,1,1,1,M.White)
}

function cases({box},color) {
  box(0,0,0,10,6,5,color)
  for (const x of [1,8]) {
    box(x,0,0,1,6,5,M.Timber)
    box(x,3,0,1,1,1,M.Tin)
  }
  box(3,6,2,4,1,1,M.Black)
  box(5,4,0,2,1,1,M.Cream)
}

function passengers(g) {
  const {box,sub}=g
  // Strapped suitcases and an overnight bag on a station porter’s trolley.
  for (const x of [73,88]) for (const z of [485,492]) {
    box(x,1,z,3,3,1,M.Rubber)
    box(x+1,2,z,1,1,1,M.Tin)
  }
  box(72,4,485,20,1,8,M.TealDark)
  for (const z of [485,492]) box(72,5,z,1,7,1,M.Tin)
  box(72,12,485,1,1,8,M.Timber)
  cases(sub(75,5,486),M.RedDark)
  cases(sub(76,11,486),M.Plank)
  box(86,5,486,5,7,6,M.Blue)
  box(87,12,488,3,1,1,M.Black)
  cases(sub(76,1,535),M.Wood)
  cases(sub(88,1,535),M.Teal)
  // Folded newspaper on the waiting room bench.
  box(46,6,455,4,1,6,M.White)
  box(46,6,456,3,1,1,M.Red)
  box(46,6,458,2,1,2,M.Steel)
  for (const x of [33,53]) {
    box(x+5,9,501,1,5,1,M.Iron)
    box(x+4,14,500,3,2,3,M.TealDark)
    box(x+4,13,500,2,1,1,M.Glow)
    box(x-8,9,501,2,3,2,M.Blue)
    box(x-7,12,501,1,2,1,M.Yellow)
    box(x+1,9,501,2,1,2,M.Cream)
  }
  // Two bicycles at the platform edge, locked to separate steel hoops.
  for (const z of [464,494]) {
    const rack=sub(111,2,z,1)
    for (const x of [-6,6]) rack.box(x,0,-2,1,7,1,M.Steel)
    rack.box(-6,7,-2,13,1,1,M.Steel)
    rack.box(-4,7,-1,1,1,2,M.Black)
    cycle(rack,z===464?M.Yellow:M.Red)
  }
  // Ticket punches beside each door and a small case on the rack.
  for (const z of [454,506]) {
    box(165,15,z,4,5,2,M.Yellow)
    box(164,16,z,1,2,2,M.Black)
    box(165,19,z,2,1,2,M.Tin)
  }
  box(150,21,468,4,1,23,M.Iron)
  box(150,22,472,4,3,7,M.Timber)
  box(151,25,474,1,1,3,M.Black)
}

function mechanic({box,sub}) {
  // Drawer cart, open tool roll and the sockets laid out by size.
  for (const x of [674,685]) for (const z of [486,492]) box(x,1,z,2,2,1,M.Rubber)
  box(674,3,486,13,7,7,M.Blue)
  for (const y of [4,6,8]) box(676,y,485,9,1,1,M.Tin)
  box(673,10,485,15,1,9,M.Rubber)
  for (let i=0;i<5;i++) box(675+i*2,11,487,1,1+(i>>1),1,M.Steel)
  box(674,11,492,9,1,1,M.Red)
  box(681,11,491,2,1,3,M.Iron)
  box(685,11,491,2,4,2,M.Yellow)
  box(686,15,491,1,1,1,M.Red)
  // Two monitors with separate keyboards and desk lamps in the loft.
  for (const z of [413,438]) {
    const desk=sub(750,27,z,3)
    desk.box(8,9,2,6,1,2,M.Rubber)
    desk.box(10,10,2,2,4,1,M.Steel)
    desk.box(6,12,2,10,7,1,M.Roof)
    desk.box(7,13,3,8,5,1,M.TealDark)
    for (let y=14;y<17;y+=2) desk.box(8,y,3,3+y%3,1,1,M.TealLight)
    desk.box(7,9,5,8,1,2,M.Tin)
    desk.box(17,9,4,2,2,2,M.White)
    desk.box(4,9,3,1,7,1,M.Iron)
    desk.box(3,16,2,3,1,3,M.Orange)
  }
  // Hose reel and hose down to the service floor.
  box(642,10,478,5,3,3,M.Iron)
  for (const x of [642,647]) {
    box(x,7,476,1,9,7,M.Red)
    box(x,8,475,1,7,9,M.Red)
  }
  box(643,8,476,4,7,7,M.Rubber)
  box(644,1,482,1,10,1,M.Rubber)
  box(644,1,482,11,1,1,M.Rubber)
  box(655,1,482,3,1,1,M.Tin)
}

function teaGarden({box,sub}) {
  for (const x of [226,254]) {
    const table=sub(x,0,438)
    table.box(-2,0,-2,5,1,5,M.TealDark)
    table.box(0,1,0,1,22,1,M.Wood)
    table.box(-5,7,-4,11,1,9,M.Plank)
    for (const s of [-1,1]) {
      table.box(s*9-2,0,-2,5,4,5,M.TealDark)
      table.box(s*9-2,4,-2,5,1,5,M.Wood)
      table.box(s*11,5,-2,1,5,5,M.Plank)
      table.box(s*3-1,8,-2,3,1,3,M.White)
      table.box(s*3,9,-1,1,1,1,M.Timber)
      table.box(s*3,8,2,2,2,2,M.Cream)
    }
    for (let i=-11;i<=11;i++) {
      const r=Math.min(11,15-Math.abs(i))
      table.box(i,23-Math.floor(Math.abs(i)/4),-r,1,2,2*r+1,
        Math.floor((i+12)/4)%2?M.White:x===226?M.Red:M.Teal)
    }
  }
  cycle(sub(265,0,508,1),M.Teal)
}

// A walk-in chamber at the foot of the station clock. The winding drums
// hang from the first floor and carry separate weights for the two trains.
function clockworks(g) {
  const {box,beam,door}=g.of(steel)
  box(-5,1,11,11,19,3,M.Air)
  door(-5,1,12,11,19,'wood',M.Wood)
  box(-6,20,13,13,1,1,M.TealDark)
  for (const x of [-7,7]) {
    box(x,1,13,1,20,1,M.Wood)
    box(x,1,-7,2,39,2,M.Timber)
    box(x-1,31,-6,4,4,4,M.Iron)
    box(x,8,-2,1,26,1,M.Steel)
    box(x-1,5,-3,3,7,3,M.Yellow)
  }
  box(-8,24,-6,17,2,2,M.Timber)
  for (const [x,y,r] of [[-3,19,5],[4,24,3]]) {
    box(x,y,-7,1,1,5,M.Steel)
    for (let i=0;i<16;i++) {
      const t=i*Math.PI/8, u=x+Math.round(r*Math.sin(t)), v=y+Math.round(r*Math.cos(t))
      const q=t+Math.PI/8
      beam(u,v,-4,x+Math.round(r*Math.sin(q)),y+Math.round(r*Math.cos(q)),-4,M.Yellow)
      if (i%4===0) beam(u,v,-4,x,y,-4,M.Yellow)
    }
  }
  box(0,5,-1,1,28,1,M.Tin)
  box(-1,5,-2,3,4,3,M.Yellow)
  box(-1,31,-6,3,2,6,M.Iron)
  box(0,33,-4,1,7,1,M.Steel)
  for (const z of [-14,13]) {
    box(-6,38,z,13,1,2,M.Cream)
    for (const x of [-5,1]) for (let y=41;y<53;y+=3)
      box(x,y,z,5,1,2,M.TealDark)
  }
}

function stationSigns(g) {
  const {box,beam,sub}=g.of(steel)
  // The departure board hangs from a truss. Wide letters can be read from
  // both the street entrance and the queues at the ticket counter.
  for (const x of [49,69]) box(x,35,456,1,4,1,M.Iron)
  for (const [x,title] of [[46,'8 PORT'],[72,'2 PARK']]) {
    enamel(sub(x,26,456,2),title,M.Black,M.Yellow)
    enamel(sub(x,26,457),title,M.TealDark,M.White)
    box(x-13,25,456,27,1,2,M.Tin)
  }
  // Rear canopy and the glazed kiosks on either side of the main entrance.
  box(41,23,553,37,2,8,M.TealDark)
  for (const x of [43,74]) {
    beam(x,17,553,x,22,559,M.Iron,2)
    box(x,5,553,1,14,1,M.Tin)
  }
  enamel(sub(59,25,553),'TRACK 8',M.TealDark,M.White)
  for (const x of [30,87]) {
    box(x-9,5,553,19,1,2,M.Cream)
    box(x-9,20,553,19,1,2,M.Cream)
    for (const y of [10,16]) box(x-9,y,553,19,1,1,M.TealDark)
    for (const side of [-1,1]) box(x+5*side,6,553,1,14,1,M.TealDark)
  }
  // Advertising cases, with three different coastal landscape posters.
  for (const [z,sky] of [[430,M.Blue],[478,M.Orange],[526,M.TealLight]]) {
    const poster=sub(13,0,z,3)
    poster.box(-6,5,-1,13,16,2,M.TealDark)
    poster.box(-5,6,1,11,14,1,sky)
    poster.box(1,14,1,3,3,1,M.Yellow)
    poster.box(-5,6,1,11,4,1,M.TealDark)
    poster.beam(-5,13,1,0,9,1,M.TealDark)
    poster.box(-4,18,1,8,1,1,M.White)
  }
  for (const z of [406,552]) {
    box(12,1,z,1,39,1,M.Steel)
    for (const y of [5,23,37]) box(12,y,z,4,1,3,M.Iron)
    box(11,40,z,3,1,2,M.Tin)
  }
  // Parcel counter at the tower end. Keep the centre of the canopy open.
  const parcels=sub(91,0,407,2)
  parcels.box(-8,8,0,17,11,1,M.TealDark)
  for (let y=9;y<19;y+=2) parcels.box(-7,y,1,15,1,1,M.Tin)
  parcels.box(-9,7,0,19,1,5,M.Wood)
  for (const x of [-7,1]) {
    parcels.box(x,8,2,6,4,3,M.Sand)
    parcels.box(x+2,8,2,1,4,3,M.White)
  }
  parcels.box(-10,19,0,21,1,4,M.Teal)
}

function serviceBays(g) {
  const {box,beam,sub}=g.of(steel)
  for (const [z,n] of [[415,'1'],[551,'2']]) {
    const sign=sub(638,22,z,3)
    sign.box(-5,-1,-1,11,11,2,M.Iron)
    enamel(sign.sub(0,0,1),n,M.Orange,M.White)
    // Each bay has a shutter chain and a pair of steel guides.
    const u=n==='1'?421:541
    for (const dz of [0,2]) box(637,10,u+dz,1,21,1,M.Steel)
    box(637,10,u,1,1,3,M.Yellow)
    box(637,30,u,2,2,3,M.Iron)
  }
  // Old wheel and spanner emblem projecting over the forecourt.
  box(627,30,481,13,1,2,M.Iron)
  beam(638,36,481,631,30,481,M.Iron)
  for (const y of [-6,6]) box(626,22+y,481,8,2,2,M.Rubber)
  for (const x of [623,635]) box(x,19,481,2,9,2,M.Rubber)
  for (const s of [-1,1]) {
    beam(630+s*4,28,481,630+s*6,26,481,M.Rubber,2)
    beam(630+s*4,17,481,630+s*6,19,481,M.Rubber,2)
  }
  beam(625,18,481,634,27,481,M.Tin,2)
  box(624,17,481,4,2,2,M.Tin)
  box(625,18,481,2,1,2,M.Iron)
  // Two belt-driven fans on the yard side, each with a louvred guard.
  for (const z of [447,518]) {
    const fan=sub(754,0,z,1)
    fan.box(-9,12,0,19,19,2,M.Tin)
    fan.box(-8,13,2,17,17,1,M.Rubber)
    for (const s of [-1,1]) {
      fan.beam(0,21,3,7*s,23,3,M.Steel,2)
      fan.beam(0,21,3,-2,21+7*s,3,M.Steel,2)
    }
    fan.box(-1,20,4,3,3,2,M.Yellow)
    for (let y=13;y<=29;y+=4) fan.box(-9,y,5,19,1,1,M.Iron)
    for (const x of [-9,9]) fan.box(x,12,2,1,19,4,M.Iron)
    fan.box(-1,30,0,3,16,2,M.Steel)
  }
  box(754,45,415,2,2,131,M.Steel)
  for (const x of [644,671,697,724,749]) {
    for (const z of [405,559]) {
      box(x,0,z,1,46,1,M.Steel)
      for (let y=4;y<46;y+=12) box(x-1,y,z,3,1,1,M.Iron)
      box(x-1,46,z,3,2,1,M.Tin)
    }
  }
  // A tyre balancing machine with a computer readout, spindle and wheel.
  const balance=sub(733,1,537,2)
  balance.box(-4,0,0,9,9,8,M.Red)
  balance.box(-3,9,1,7,1,6,M.Iron)
  balance.box(-1,10,1,3,6,2,M.Steel)
  balance.box(-5,15,0,11,7,3,M.Iron)
  balance.box(-4,16,3,9,5,1,M.Black)
  for (const x of [-3,1]) balance.box(x,18,4,3,1,1,M.TealLight)
  balance.box(5,6,4,5,2,2,M.Tin)
  balance.box(6,3,2,3,8,6,M.Rubber)
  balance.box(6,4,1,3,6,8,M.Rubber)
  balance.box(9,5,3,1,4,4,M.Tin)
  // Workshop log sheets and rows of small, open parts drawers.
  for (const z of [465,472]) {
    box(747,28,z,5,7,6,M.Wood)
    box(748,35,z+1,3,1,4,M.White)
    for (let y=29;y<=33;y+=2) box(746,y,z+1,1,1,4,M.Tin)
  }
  for (let x=694;x<710;x+=4) {
    box(x,10,408,3,7,2,M.Blue)
    for (const y of [11,14]) box(x,y,410,3,1,1,M.Cream)
  }
  box(693,9,408,18,1,3,M.Iron)
  // Compressed-air tank, motor, pressure gauge and feed line.
  box(648,1,476,13,2,5,M.Iron)
  box(648,3,476,13,5,5,M.Orange)
  box(649,4,475,11,3,7,M.Orange)
  box(651,8,476,7,4,5,M.Steel)
  for (const x of [652,654,656]) box(x,10,475,1,2,6,M.Iron)
  box(660,7,478,1,6,1,M.Tin)
  box(659,12,477,3,3,2,M.White)
  box(660,13,477,1,1,1,M.Red)
  beam(648,6,478,645,10,478,M.Rubber)
}

function periodicals({box,sub}) {
  // A swivelling postcard rack with alternating sea and mountain views.
  const rack=sub(13,2,-8,2)
  rack.box(-2,0,-2,5,1,5,M.TealDark)
  rack.box(0,1,0,1,16,1,M.Iron)
  for (let y=4;y<16;y+=4) {
    rack.box(-2,y,-2,5,1,5,M.Tin)
    for (let i=0;i<4;i++) {
      const row=rack.sub(0,y,0,i)
      row.box(-1,1,2,3,3,1,M.White)
      row.box(-1,2,2,3,1,1,i%2?M.Blue:M.Pine)
      row.box(-1,3,2,1,1,1,M.Yellow)
    }
  }
  // Today's headlines at the back and the rolls of spare paper below.
  for (const x of [-12,-4,4,12]) {
    box(x-3,13,16,7,7,1,M.White)
    box(x-2,18,16,5,1,1,x>0?M.Blue:M.Red)
    for (const y of [14,16]) box(x-2,y,16,4,1,1,M.Steel)
    box(x-2,4,11,4,2,3,M.Cream)
    box(x,4,11,1,2,3,M.Timber)
  }
  // Small ice-cream chest on the west wall.
  const chest=sub(-22,0,2,3)
  for (const x of [-6,5]) chest.box(x,0,0,2,2,2,M.Rubber)
  chest.box(-8,2,-2,17,6,6,M.White)
  chest.box(-8,6,4,17,2,1,M.Blue)
  chest.box(-8,8,-2,17,1,6,M.Teal)
  for (const x of [-7,1]) chest.box(x,8,-1,7,1,4,M.Glass)
  enamel(chest.sub(0,11,-3),'ICE',M.Blue,M.White)
  box(3,9,-14,5,1,3,M.White)
  box(3,10,-14,2,1,3,M.Red)
  box(8,9,-13,2,2,2,M.Tin)
}

function bandstand({box,beam,sub}) {
  // Small upright piano in the back corner. Keep the two crossing aisles
  // free, with the player able to approach the keyboard from the north.
  const piano=sub(12,6,18,2)
  piano.box(-5,0,0,11,11,4,M.Timber)
  piano.box(-6,11,0,13,1,4,M.Wood)
  piano.box(-5,7,4,11,1,2,M.White)
  for (const x of [-4,-2,1,3]) piano.box(x,7,4,1,1,1,M.Black)
  piano.box(-2,8,4,5,3,1,M.Cream)
  for (const x of [-2,1]) piano.box(x,0,4,1,1,2,M.Yellow)
  piano.box(-1,0,8,3,4,3,M.Wood)
  piano.box(-3,4,7,7,1,5,M.RedDark)
  for (const x of [-14,14]) {
    const stand=sub(x,6,-13)
    stand.box(-2,0,-2,5,1,5,M.Iron)
    stand.box(0,1,0,1,9,1,M.Steel)
    stand.box(-4,9,0,9,6,1,M.Black)
    stand.box(-3,10,1,7,5,1,M.White)
    stand.box(0,10,1,1,5,1,M.Stone)
    stand.box(-4,9,1,9,1,2,M.Iron)
  }
  // Pennants on the four balustrades, carried by a shallow hanging wire.
  for (let i=0;i<4;i++) {
    const f=sub(0,0,0,i)
    for (const s of [-1,1]) f.beam(11*s,28,26,0,25,26,M.Timber)
    for (let j=-8;j<=8;j+=4) {
      const y=25+Math.round(Math.abs(j)*3/11)
      f.box(j-1,y-2,26,3,2,1,j%8?M.Cream:M.Red)
      f.box(j,y-3,26,1,1,1,j%8?M.Cream:M.Red)
    }
  }
}

function parkDetails({box,beam,sub}) {
  // A flock of small cast ducks amongst lily pads in the basin.
  for (const [x,z,r] of [[335,471,1],[346,463,1],[355,493,2]]) {
    const duck=sub(x,4,z,r)
    duck.box(-1,0,-2,3,2,5,M.TealDark)
    duck.box(0,2,1,1,2,2,M.Pine)
    duck.box(0,2,3,1,1,1,M.Yellow)
    duck.box(1,1,-1,1,1,2,M.Tin)
    duck.box(-7,0,0,5,1,3,M.Fern)
    duck.box(-6,0,-1,3,1,5,M.Fern)
    duck.box(-6,1,1,3,1,1,M.Blossom)
    duck.box(-5,1,0,1,1,3,M.Petal)
    duck.box(-5,2,1,1,1,1,M.Maple)
  }
  // A park plan on timber posts. Painted paths, flower beds and basin.
  for (const x of [401,422]) {
    box(x,0,431,2,23,2,M.Timber)
    beam(x,17,431,x,22,436,M.Wood)
  }
  box(399,22,430,27,2,8,M.TealDark)
  box(403,6,431,19,15,2,M.Plank)
  box(404,7,433,17,13,1,M.Moss)
  for (const z of [9,16]) box(404,z,433,17,1,1,M.Cream)
  box(412,7,433,1,13,1,M.Cream)
  box(406,11,433,4,4,1,M.Blue)
  box(415,11,433,4,4,1,M.TealDark)
  box(412,8,434,1,1,1,M.Red)
  // An A-board with a menu on both faces by the terrace.
  for (const s of [-1,1]) {
    const menu=sub(270,0,436,s>0?0:2)
    for (const x of [-4,4]) menu.beam(x,0,3,x,12,0,M.Wood)
    menu.box(-4,3,1,9,8,1,M.TealDark)
    for (const y of [4,6,8]) {
      menu.box(-3,y,1,4,1,1,M.White)
      menu.box(2,y,1,1,1,1,M.Yellow)
    }
  }
}
