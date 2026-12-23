import { quat, vec3 } from 'zorzajs/core'
import { boxes } from './mesh.js'
import { tools, fittings, pose, animateFitting, tips } from './tools.js'

// Assign high visibility workwear by seat, matching the map and roster.
export const jackets = ['#ffc02c','#45dcd4','#fd795e','#b9a2ff']
const navy = 0x243849, cloth = 0x375469, black = 0x181e24, stripe = 0xeee7c6
export function crewMeshes() {
  const models = [
    boxes('workBoot',[
      [0,-.303,0,.19,.59,.22,navy],[0,-.34,-.109,.162,.18,.048,cloth],
      [0,-.55,0,.20,.044,.23,stripe],[0,-.627,-.027,.20,.134,.296,0x453526],
      [0,-.715,-.037,.214,.046,.33,black],
    ]),
    boxes('sleeve',[
      [0,-.127,0,.166,.28,.186,cloth],[0,-.213,0,.176,.052,.197,stripe],
      [0,-.375,-.04,.148,.263,.167,navy],[0,-.531,-.056,.164,.151,.181,0x523e2d],
      [0,-.503,-.137,.142,.094,.035,0x7d6953],
    ]),
    boxes('cap',[
      [0,.16,0,.35,.34,.316,0xb87e58],[0,.2,.125,.367,.305,.133,0x54382a],
      [0,.207,-.15,.374,.114,.057,black],[0,.204,-.184,.312,.062,.025,0x5a98ad],
      [0,.085,-.163,.262,.111,.044,navy],[0,.344,0,.409,.092,.387,0xffb11a],
      [0,.408,0,.309,.06,.287,0xffc634],[0,.31,-.176,.427,.036,.172,0xffcd39],
      ...[-1,1].map(s=>[s*.191,.183,-.006,.057,.151,.123,0xd66a25]),
    ]),
  ]
  jackets.forEach((css,i)=>{
    const coat = parseInt(css.slice(1),16)
    models.push(boxes('vest'+i,[
      [0,.31,0,.46,.61,.296,navy],[0,.359,0,.48,.485,.32,coat],
      [0,.148,0,.49,.052,.334,stripe],[0,.081,0,.488,.073,.331,black],
      [0,.35,-.164,.029,.497,.022,black],[0,.61,0,.355,.072,.272,cloth],
      [0,.36,.176,.32,.356,.089,navy],[0,.418,.23,.269,.082,.048,cloth],
      ...[-1,1].flatMap(s=>[[s*.127,.401,0,.043,.388,.34,stripe],
        [s*.226,.088,-.106,.108,.13,.129,0x604633]]),
    ]))
  })
  tools.forEach((parts,i)=>{
    const f=fittings[i]
    models.push(boxes('carry'+i,parts))
    if (f) models.push(boxes('attachment'+i,f.parts))
  })
  return models
}

function place(object,p,q,scale) {
  object.position.set(p[0],p[1],p[2])
  object.quaternion.set(q[0],q[1],q[2],q[3])
  object.scale=scale
}

// The locally controlled camera and remote bodies use the same yaw and
// animated tool curves. Only visual interpolation happens on this side.
export function drawCrew(scene,coop,fleet,onTip) {
  const crew = new Map(), q=quat.create()
  const arm=vec3.create(), partRotation=quat.create(), origin=vec3.create()
  let time=0
  function remove(handles) {
    for(const part of Object.values(handles)) part.remove()
  }
  return dt=>{
    time+=dt
    for(const [id,p] of crew) if(!coop.peers.has(id) || fleet.driving(id)) {
      remove(p.handles)
      crew.delete(id)
    }
    for(const [id,next] of coop.peers) {
      if(fleet.driving(id)) continue
      let p=crew.get(id)
      if(!p || p.slot!==next.slot) {
        if(p) remove(p.handles)
        const handles={body:scene.add('vest'+next.slot),head:scene.add('cap'),
          left:scene.add('workBoot'),right:scene.add('workBoot'),
          arm:scene.add('sleeve'),grip:scene.add('sleeve')}
        p={...next,handles,stride:0,walk:0,tool:-1,low:0}
        crew.set(id,p)
      }
      const h=p.handles
      if(p.tool!==next.tool) {
        h.gear?.remove()
        h.attachment?.remove()
        delete h.attachment
        h.gear=scene.add('carry'+next.tool)
        if (fittings[next.tool]) h.attachment=scene.add('attachment'+next.tool)
        p.spin={angle:0,speed:0}
        p.tool=next.tool
      }
      const distance=Math.hypot(next.x-p.x,next.z-p.z)
      const t=distance>3 ? 1 : 1-Math.exp(-17*dt)
      for(const key of ['x','y','z','pitch']) p[key]+=(next[key]-p[key])*t
      p.yaw+=Math.atan2(Math.sin(next.yaw-p.yaw),Math.cos(next.yaw-p.yaw))*t
      p.stride+=(Math.min(1,distance*3)-p.stride)*t
      p.walk+=distance*t*2.15
      p.low+=(Number(!!next.crouched)-p.low)*t
      const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw)
      const swing=p.stride*Math.sin(p.walk)*.56, rise=.741-.59*p.low-.026*Math.abs(swing)
      function part(handle,x,y,z,pitch=0,roll=0,scale=1) {
        quat.fromYawPitchRoll(q,-p.yaw,pitch,roll)
        origin[0]=p.x+cs*x-sn*z
        origin[1]=p.y+rise+y
        origin[2]=p.z+sn*x+cs*z
        place(handle,origin,q,scale)
      }
      part(h.body,0,0,0,-.24*p.low)
      part(h.head,0,.638,-.14*p.low,Math.max(-.8,Math.min(.8,p.pitch)))
      part(h.left,-.126,0,0,swing+1.29*p.low)
      part(h.right,.126,0,0,-swing+1.29*p.low)
      part(h.arm,-.31,.505,0,-swing*.65+.16+.75*p.low)
      const hand=pose(p.tool,{phase:next.phase,time})
      const pitch=hand.rotation[0]+p.pitch*.57
      const angle=Math.max(.56,1.08+pitch*.45)
      part(h.grip,.302,.5,-.05,angle,-.09)
      const length=p.tool===0 ? .688 : .055, scale=.82
      part(h.gear,.267,.52-.55*Math.cos(angle)+length*Math.cos(pitch),
        -.06-.55*Math.sin(angle)+length*Math.sin(pitch),pitch,hand.rotation[2]*.32,scale)
      if (onTip && next.using && !next.paused && (p.tool===7 || p.tool===8)) {
        vec3.transformQuat(arm,tips[p.tool],q)
        onTip(id,[origin[0]+arm[0]*scale,origin[1]+arm[1]*scale,origin[2]+arm[2]*scale])
      }
      if (h.attachment) {
        animateFitting(p.tool,next.phase,dt,p.spin,arm,partRotation)
        vec3.transformQuat(arm,arm,q)
        quat.mul(partRotation,q,partRotation)
        for (let i=0;i<3;i++) origin[i]+=arm[i]*scale
        place(h.attachment,origin,partRotation,scale)
      }
    }
  }
}
