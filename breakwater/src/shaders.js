import { EXTENSION, WEST, EAST, WIDTH, DEPTH, QUAY, WATERFRONT, COAST_ROAD as R } from './geography.js'
import { SLIP, SPAN } from './sites.js'
import { M } from './materials.js'
import { forkBounds } from './harbour.js'
import { layout } from './mesh.js'
import { HEIGHT, SCALE } from './world.js'

// Native Zorza material hooks. The same source goes through the engine's
// portable WGSL compiler on both render backends.
const noise = /* wgsl */ `
fn hashP(p: vec2f) -> f32 {
  var a = fract(vec3f(p.x, p.y, p.x) * vec3f(0.1031,0.1030,0.0973));
  a = a + vec3f(dot(a,a.yzx + vec3f(33.33)));
  return fract((a.x + a.y) * a.z);
}
fn valueP(p: vec2f) -> f32 {
  let k = floor(p);
  let f = fract(p);
  let u = f*f*(vec2f(3.0)-2.0*f);
  return mix(mix(hashP(k),hashP(k+vec2f(1.0,0.0)),u.x),
             mix(hashP(k+vec2f(0.0,1.0)),hashP(k+vec2f(1.0)),u.x),u.y);
}
fn fractalP(p: vec2f) -> f32 {
  return 0.53*valueP(p) + 0.275*valueP(p*2.15) + 0.13*valueP(p*4.4) + 0.065*valueP(p*9.3);
}
`
// A compact secondary visibility field, uploaded alongside each surface edit.
// texel.rgb is linear albedo; alpha distinguishes empty / solid / emissive.
function trace(world) {
  const {paletteRow,liftRow,across,vehicleOrigin,vehicleWidth} = layout(world)
  return /* wgsl */ `
fn readYard(pos: vec3f) -> vec4f {
  let a = vec3i(floor(pos*4.0));
  let c = a/vec3i(16);
  let b = a-c*16;
  let k = c.x + ${world.columns}*(c.z + ${world.rows}*c.y);
  let uvAtlas = vec2i(k%${across},k/${across})*32 + vec2i((b.y/4)%2,b.y/8)*16 + b.xz;
  let ids = textureLoad(yardField,uvAtlas,0);
  let pair = select(ids.xy,ids.zw,b.y%4>=2);
  let material = i32(select(pair.x,pair.y,b.y%2==1)*255.0+0.5);
  if (material==0) { return vec4f(0.0); }
  return textureLoad(yardField,vec2i(material,${paletteRow}),0);
}
fn probe(pos: vec3f) -> vec4f {
  if (pos.x<0.0 || pos.x>=${world.width/SCALE}.0 || pos.z<0.0 || pos.z>=${world.depth/SCALE}.0 || pos.y>=${HEIGHT/SCALE}.0) { return vec4f(0.0); }
  if (pos.y<0.0) { return vec4f(0.16,0.135,0.105,0.5); }
  let c = readYard(pos);
  return vec4f(c.rgb*select(0.38,2.4,c.w>0.8),select(0.0,1.0,c.w>0.0));
}
// Gather coloured incident light and nearby blockers from the air side
// of the surface. Avoid sampling the same coarse texel as the surface.
fn nearbyLight(pos: vec3f, normal: vec3f) -> vec4f {
  let axis = select(vec3f(0.0,1.0,0.0),vec3f(1.0,0.0,0.0),abs(normal.y)>0.7);
  let across = normalize(cross(normal,axis));
  let up = cross(across,normal);
  let nearP = pos+normal*0.275;
  let farP = pos+normal*0.56;
  let a = probe(nearP+across*0.25)+probe(nearP-across*0.25);
  let b = probe(nearP+up*0.25)+probe(nearP-up*0.25);
  let c = probe(farP+(across+up)*0.46)+probe(farP-(across+up)*0.46);
  let d = probe(farP+(across-up)*0.46)+probe(farP-(across-up)*0.46);
  return (a+b)*0.16 + (c+d)*0.09;
}
fn liftSpace(delta: vec2f, vehicle: vec4f) -> vec2f {
  return vec2f(delta.x*vehicle.z-delta.y*vehicle.w,dot(delta,vehicle.wz));
}
// Intersect the moving OBB first. Walk its local grid only between
// entry and exit, then compare the depth to any static obstruction.
fn liftHit(pos: vec3f, rd: vec3f, vehicle: vec4f) -> vec4f {
  let origin = liftSpace(pos.xz-vehicle.xy,vehicle);
  let heading = liftSpace(rd.xz,vehicle);
  let o = vec3f(origin.x,pos.y,origin.y)*8.0+vec3f(${vehicleOrigin},0.0,${forkBounds.d/2});
  let v = vec3f(heading.x,rd.y,heading.y)*8.0;
  let bounds = vec3f(${vehicleWidth}.0,${forkBounds.h}.0,${forkBounds.d}.0);
  let inv = vec3f(1.0)/select(v,vec3f(0.00001),abs(v)<vec3f(0.00001));
  let a = -o*inv;
  let b = (bounds-o)*inv;
  let nearSide = min(a,b);
  let farSide = max(a,b);
  var t = max(0.035,max(max(nearSide.x,nearSide.y),nearSide.z)+0.001);
  let last = min(min(farSide.x,farSide.y),farSide.z);
  for (var i = 0; i < 80; i++) {
    if (t >= last) { break; }
    let c = vec3i(floor(o+v*t));
    let sampleCell = textureLoad(yardField,vec2i(c.x+c.y*${vehicleWidth},c.z+${liftRow}),0);
    if (sampleCell.w > 0.0) {
      return vec4f(sampleCell.rgb*select(0.87,4.0,sampleCell.w>0.8),t);
    }
    t = t + 0.095;
  }
  return vec4f(0.0,0.0,0.0,1000.0);
}
fn bounced(pos: vec3f, rd: vec3f, vehicle: vec4f, dusk: f32, quality: i32) -> vec3f {
  if (quality == 0) { return vec3f(0.0); }
  var mobile = vec4f(0.0,0.0,0.0,1000.0);
  if (quality == 2) { mobile = liftHit(pos,rd,vehicle); }
  let tint = mix(vec3f(1.0),vec3f(0.38,0.19,0.24),dusk);
  var t = 0.19;
  for (var j = 0; j < 72; j++) {
    if (quality == 1 && j >= 24) { break; }
    if (mobile.w <= t) { return mobile.rgb*tint; }
    let at = pos + rd*t;
    if (at.x < 0.0 || at.x >= ${world.width/SCALE}.0 || at.z < 0.0 || at.z >= ${world.depth/SCALE}.0 || at.y >= ${HEIGHT/SCALE}.0) { break; }
    if (at.y < 0.0) { return vec3f(0.13,0.12,0.10)*tint; }
    let h = readYard(at);
    if (h.w > 0.0) {
      let lit = select(0.84,3.9,h.w > 0.8);
      let light = select(tint,vec3f(1.0),h.w > 0.8);
      return (h.rgb*lit + vec3f(0.02,0.025,0.032) * (t*0.13))*light;
    }
    t = t + 0.2 + t*0.013;
  }
  let daySky = mix(vec3f(1.12,1.04,0.93),vec3f(0.27,0.54,0.78),clamp(rd.y*1.6,0.0,1.0));
  let evening = mix(vec3f(0.49,0.142,0.078),vec3f(0.075,0.047,0.13),smoothstep(0.0,0.48,rd.y));
  return mix(daySky,evening,dusk);
}
`
}
// A standing wall takes its pattern from the place it has in the world. A
// loose piece brings that place along in its vertices, so the bricks, the
// boards and the dirt stay where they were while it turns over.
const standing = `
  let m = i32(round(s.uv.x));
  let p = (s.world - s.normal*0.004)*8.0;
  let skyward = s.normal.y>0.6;
  let sky = s.uv.y;
  let coat = s.base;`
const carried = world => `
  let m = i32(round(s.base.g*255.0));
  let side = i32(round(s.alpha*255.0));
  let deep = round(s.base.b*255.0)+select(0.97,0.03,side%2==1);
  let p = s.user+select(select(vec3f(s.uv,deep),vec3f(s.uv.x,deep,s.uv.y),side/2==1),vec3f(deep,s.uv),side/2==0);
  let skyward = side==2;
  let sky = 0.86;
  let coat = textureLoad(yardField,vec2i(m,${layout(world).paletteRow}),0).rgb*s.base.r;
  o.alpha = 1.0;`
export const paint = (world,loose=false) => ({
  name:loose ? 'carried' : 'weathered', castShadows:true, surfaceFrame:true,
  textures:['yardField'], params:{lighting:'f32',hotSpot:'vec4f',vehicle:'vec4f'},
  wgsl: noise + trace(world) + /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;${loose ? carried(world) : standing}
  let lighting = i32(s.params.lighting);
  let dusk = select(0.0,1.0,lighting%4==1);
  let rays = (lighting/4)%4;
  let ao = lighting>=16;
  let q = floor(p);
  let tile = q.xz + vec2f(19.0,3.0)*q.y;
  let fleck = hashP(tile);
  let grain = hashP(floor(p.xz*4.0) + vec2f(2.0,7.0)*floor(p.y*4.0));
  let wear = valueP(p.xz*0.12 + vec2f(0.074,0.085)*p.y);
  o.base = coat * (0.694 + 0.225*fleck + 0.37*wear + 0.12*grain);
  let patina = 1.0-smoothstep(0.05,0.65+wear*0.68,p.y*0.125);
  o.base = o.base * (1.0-patina*(0.15+0.29*wear));
  o.occlusion = select(1.0,sky,ao);
  if (m == ${M.Brick}) {
    let course = floor(p.y*0.67);
    let bond = fract(vec2f((p.x+p.z)*0.27+0.5*course,p.y*0.67));
    let seam = min(bond.x*1.9,bond.y);
    o.base = mix(o.base,vec3f(0.31,0.235,0.17),0.56*(1.0-smoothstep(0.02,0.09,seam)));
  }
  o.roughness = 0.69 + 0.2*fleck;
  if (m >= ${M.Fir} && m <= ${M.Maple}) {
    // Thin sprays transmit a little sun on their shaded side. A shared
    // moving fleck of light passes over each clump without moving hitboxes.
    let sun = normalize(vec3f(-0.74,0.56,0.38));
    let behind = max(0.0,-dot(s.normal,sun));
    let ripple = sin(dot(q,vec3f(0.28,0.19,0.13))+1.8*s.time+wear*4.0);
    let edge = (0.32*grain+0.68*fleck-0.45)*0.43;
    o.base = o.base*(1.12+edge+ripple*sky*0.055);
    o.emissive = o.base*vec3f(1.0,1.12,0.74)*(0.065+sky*(0.14+behind*0.23))*(1.0-0.78*dusk);
    o.roughness = 0.82;
  }
  if (m == ${M.Ember} || m == ${M.Char}) {
    // Burnt timber splits into small blocks. Heat shows in the cracks first
    // and breathes slowly, each block at its own pace.
    let block = p*vec3f(0.92,0.61,0.92)+vec3f(0.37*wear,0.0,0.21*wear);
    let edge = abs(fract(block)-vec3f(0.5))*2.0;
    let crack = smoothstep(0.62,0.98,max(max(min(edge.x,edge.y),min(edge.y,edge.z)),min(edge.x,edge.z))+0.16*grain);
    o.base = coat*(0.55+0.7*fleck+0.35*grain)*(1.0-0.55*crack);
    o.roughness = 0.94;
    if (m == ${M.Ember}) {
      let breath = 0.62+0.38*sin(s.time*(1.1+1.9*fleck)+6.283*hashP(tile+vec2f(3.1)));
      let drift = valueP(p.xz*0.7+vec2f(p.y*0.83-0.55*s.time,0.31*s.time));
      let hot = clamp(crack*(0.45+0.8*drift)+smoothstep(0.52,0.95,drift)*0.42*fleck,0.0,1.0)*breath;
      o.emissive = mix(vec3f(1.15,0.075,0.004),vec3f(6.4,1.75,0.21),hot*hot)*hot*1.7;
    }
  }
  if (m == ${M.Turf}) {
    let turfMix = fractalP(p.xz*0.044);
    let tint = mix(vec3f(0.075,0.14,0.043),vec3f(0.35,0.344,0.081),turfMix);
    let bank = mix(vec3f(0.119,0.071,0.037),tint,smoothstep(0.26,0.7,fract(p.y)+0.2*grain));
    o.base = select(bank,tint,skyward)*(0.71+0.23*grain+0.24*fleck);
  }
  if (m == ${M.Birch} || m == ${M.Bark}) {
    let grainDir = select(vec2f(2.8,0.22),vec2f(0.45,3.8),m == ${M.Birch});
    let ridge = valueP(vec2f(p.x+p.z,p.y)*grainDir);
    o.base = o.base*(0.7+0.58*ridge);
  }
  if ((m >= ${M.Wood} && m <= ${M.RedLight}) || (m >= ${M.Teal} && m <= ${M.TealLight})) {
    let board = q.x + q.z;
    let streak = valueP(vec2f(board*1.83,p.y*0.092));
    let score = hashP(vec2f(floor((p.x+p.z)*2.0),floor(p.y*0.35)));
    o.base = o.base*(0.66+0.46*streak+0.16*score);
    if (m >= ${M.Red} && m <= ${M.RedLight} && wear+0.14*grain<0.30) {
      o.base = mix(o.base,vec3f(0.36,0.16,0.076),fleck*0.43);
    }
  }
  if ((m >= ${M.Roof} && m <= ${M.Tin} && m != ${M.Rubber}) || m == ${M.Blue} || (m >= ${M.RedMetal} && m <= ${M.TealLightMetal})) {
    o.metallic = 0.46;
    o.roughness = 0.29+wear*0.38;
  }
  if (m == ${M.Glass} || m == ${M.Tin} || m == ${M.Steel}) {
    let incident = normalize(s.world-s.eye);
    let glassy = m == ${M.Glass};
    let rim = pow(1.0-clamp(abs(dot(incident,s.normal)),0.0,1.0),4.0);
    let scatter = vec3f(grain-0.5,wear-0.5,fleck-0.5)*select(0.15,0.008,glassy);
    let reflected = normalize(incident-2.0*dot(incident,s.normal)*s.normal+scatter);
    let sampleColour = bounced(s.world+s.normal*0.18,reflected,s.params.vehicle,dusk,rays);
    o.emissive = sampleColour*select(0.082,0.39,glassy)*(0.58+rim*0.72);
    if (glassy) {
      o.alpha = 0.31+0.46*rim+0.18*wear;
      o.base = o.base * 0.48;
      o.metallic = 0.66;
      o.roughness = 0.085;
    }
  }
  if (m == ${M.Glow} || m == ${M.Lamp} || m == ${M.Tail}) {
    let backlight = 0.83+0.33*wear+0.14*fleck;
    o.emissive = o.base * select(1.42*backlight,8.5,m == ${M.Lamp});
  } else if (m != ${M.Ember}) {
    if (ao) {
      let gather = nearbyLight(s.world,s.normal);
      o.occlusion = o.occlusion*(1.0-0.65*gather.w);
      o.base = o.base*(1.0-0.18*gather.w);
      o.emissive = o.emissive+gather.rgb*o.base*0.93;
    }
    let heat = s.params.hotSpot;
    let r = length(s.world-heat.xyz);
    let scorch = (1.0-smoothstep(0.045,0.22+grain*0.085,r))*heat.w;
    o.base = o.base*(1.0-scorch*0.71);
    o.emissive = o.emissive + vec3f(2.5,0.33,0.024)*scorch*scorch;
  }
  return o;
}`,
})
// The stylized grain belongs to the tool. Applying it in world space would
// make the blocks of colour slide across the head whenever the player moves.
export const handFinish = {
  name:'handFinish',params:{originScale:'vec4f',invRot:'vec4f',kind:'f32'},
  wgsl: noise + /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let local = (s.world-s.params.originScale.xyz-s.normal*0.00006)*s.params.originScale.w;
  let rot = s.params.invRot;
  let p = local+2.0*cross(rot.xyz,cross(rot.xyz,local)+rot.w*local);
  let isMallet = s.params.kind < 0.5;
  let wood = isMallet && p.y < -0.058;
  let dims = select(vec3f(55.0),vec3f(54.0,28.0,54.0),wood);
  let cell = floor(p*dims+vec3f(0.5));
  let tile = cell.xz + vec2f(3.0,19.0)*cell.y;
  let speck = hashP(tile);
  let grain = valueP(vec2f(p.x*134.0+p.z*81.0,p.y*8.0));
  let tinted = max(max(s.base.x,s.base.y),s.base.z)-min(min(s.base.x,s.base.y),s.base.z);
  let steel = !wood && tinted < 0.073 && s.base.g > 0.04;
  let distress = select(0.21,0.37,wood);
  o.base = s.base * (1.0+distress*(speck-0.5)+select(0.0,0.28,wood)*(grain-0.5));
  if (isMallet && !wood) {
    let rubbed = smoothstep(0.105,0.17,abs(p.z));
    o.base = o.base + vec3f(0.046,0.049,0.052)*rubbed*speck;
  }
  o.roughness = select(0.69,0.37,steel)+0.13*speck;
  o.metallic = select(0.04,0.33,steel);
  o.emissive = o.base*select(0.052,0.13,steel);
  return o;
}`,
}

export const sky = {
  name:'squall',params:{overcast:'f32',dusk:'f32'},
  wgsl: noise + /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let raySky = normalize(s.world-vec3f(24.0,0.0,24.0));
  let alt = max(raySky.y,0.0);
  let sun = max(dot(raySky,normalize(vec3f(-0.74,0.56,0.38))),0.0);
  let glow = pow(sun,6.0);
  let uvSky = raySky.xz / (alt*0.86+0.16) + vec2f(s.time*0.004,0.0);
  let cumulus = fractalP(uvSky*2.7) + 0.26*fractalP(uvSky*9.0);
  let clouds = smoothstep(0.54,0.85,cumulus);
  let horizon = vec3f(1.96,1.36,0.75);
  let zenith = vec3f(0.34,0.44,0.50);
  var col = mix(horizon,zenith,smoothstep(0.0,0.64,pow(alt,0.7)));
  col = mix(col,vec3f(1.75,1.53,1.32)*(1.36-cumulus*0.73),clouds*0.52);
  col = col + vec3f(1.5,0.92,0.39)*(glow*1.3+pow(sun,180.0)*2.1+smoothstep(0.9996,0.9999,sun)*17.0);
  o.base = mix(col,vec3f(0.64,0.72,0.84)*(1.7-cumulus),s.params.overcast);
  if (s.params.dusk > 0.0) {
    let sunDot = max(0.0,dot(raySky,normalize(vec3f(-0.2,0.168,-1.0))));
    let band = exp(-7.0*alt);
    let low = vec3f(0.94,0.29,0.12)*band;
    let deep = mix(vec3f(0.154,0.108,0.191),vec3f(0.016,0.043,0.112),smoothstep(0.06,0.56,alt));
    let rose = vec3f(0.45,0.125,0.074)*(0.57+sunDot*0.56)*exp(-3.2*alt);
    let underlit = mix(rose,vec3f(0.064,0.055,0.095),smoothstep(0.53,0.89,cumulus));
    let bloomSky = pow(sunDot,18.0)*0.51+pow(sunDot,240.0)*2.1+smoothstep(0.99961,0.99993,sunDot)*13.0;
    o.base = mix(low+deep,underlit,clouds*0.88)+vec3f(1.0,0.45,0.16)*bloomSky*(1.0-clouds*0.75);
  }
  return o;
}`,
}

// Shared between sand and surf. Keep in step with the quarter-metre
// profile in geography.js, including the last submerged beach terrace.
const coast = /* wgsl */ `
fn strand(z: f32) -> f32 {
  let v = (floor(z*4.0)+0.5)*0.25;
  return round(8.0*(4.7+2.35*sin(v*0.12)+1.08*sin(v*0.31+0.7)+
    0.61*sin(v*0.63+2.0)+0.32*sin(v*1.15)+0.15*sin(v*2.7)))*0.125;
}
`
// The paving of each map. A snippet reads the point on the plan `p`, the noise
// and the dry concrete, and leaves the colour of the ground in `o`.
const grounds = {
  mill: /* wgsl */ `
  let yardX = s.world.x-${EAST}.0;
  let stripe = abs(yardX-16.04)<0.085 && p.y>16.0 && p.y<39.0 && fract(p.y*0.32)<0.57;
  let trim = abs(p.y-27.0)<0.07 && yardX>22.0 && yardX<34.0;
  let lane = select(vec3f(0.68,0.64,0.52),vec3f(0.89,0.46,0.04),stripe);
  o.base = mix(concrete,lane,select(0.0,0.68,stripe || trim) * smoothstep(0.26,0.53,grit))*joint*(1.0-slick*0.57);
  o.roughness = mix(0.83,0.14,slick);
  if (p.x < 0.0) {
    // Meandering dirt lane with a surviving grassy ridge between the
    // wheel tracks. Its two forks lead to the avenues in the town.
    let x = s.world.x;
    let dx = x-(24.0+5.7*sin(p.y*0.097+0.3)+2.7*sin(p.y*0.183-0.6));
    let bend = 2.2*sin(-p.x*0.23);
    let branch = min(abs(p.y-77.75-bend),abs(p.y-112.25+bend));
    let r = min(abs(dx),max(-dx,branch));
    let wear = r+0.22*(n-0.5)+0.12*(grit-0.5);
    let rut = 1.0-smoothstep(0.13,0.39,abs(wear-0.83));
    let laneMask = 1.0-smoothstep(1.75,2.77,wear+0.67*(n-0.55));
    let sod = mix(vec3f(0.065,0.098,0.024),vec3f(0.29,0.34,0.085),n);
    let soil = mix(vec3f(0.255,0.147,0.074),vec3f(0.49,0.35,0.193),n)*(1.0-rut*0.32);
    let edge = x-strand(p.y)+0.62*n;
    let beachMix = 1.0-smoothstep(1.2,3.8,edge);
    let wet = 1.0-smoothstep(-0.15,1.05,edge);
    let sand = vec3f(0.49,0.385,0.245)*(1.0-0.56*wet);
    let mud = laneMask*(0.78+0.22*rut-0.28*(1.0-smoothstep(0.0,0.43,r)));
    o.base = mix(mix(sod,soil,mud),sand,beachMix)*(0.58+0.45*grit+0.27*chip);
    slick = wet*0.55+slick*rut*0.46;
    o.roughness = 0.94-0.69*slick;
  } else if (yardX < 0.0 || (yardX<${R.gate-R.gateRadius-EAST} && p.y>20.0 && p.y<35.0)) {
    let west = select(150.0,abs(p.x-19.85),p.y<72.0);
    let south = select(150.0,abs(p.x-32.125),p.y>72.0);
    let east = min(south,min(abs(p.x-72.5),abs(p.x-117.75)));
    let bend = smoothstep(138.0,146.0,p.x);
    let main = select(150.0,abs(p.y-25.5-4.0*bend),p.x>19.85);
    let port = select(150.0,abs(p.y-60.25),p.x>=96.0);
    let avenue = min(min(main,port),min(abs(p.y-77.75),abs(p.y-112.25)));
    let distanceToRoad = min(west,min(east,avenue));
    let taper = select(0.0,1.2*smoothstep(121.0,132.0,p.y),abs(p.x-117.75)<6.0);
    let halfRoad = 4.45-select(taper,1.95*bend,p.y<36.0);
    let road = distanceToRoad < halfRoad;
    let tramRail = abs(west-0.75);
    let junction = east<4.4 && avenue<4.4;
    let centre = min(east,avenue)<.075 && fract(select(p.y,p.x,avenue<east)*.35)<.54;
    let edgePaint = (abs(distanceToRoad-halfRoad+0.32)<0.072 || centre) && !junction;
    let crossing = ((abs(p.y-26.4)<1.55 || abs(avenue-6.2)<1.3) && min(west,east)<4.0 && fract((p.x+0.12)*1.12)<0.49) ||
      (abs(east-6.2)<1.3 && avenue<4.0 && fract(p.y*1.12)<.49);
    let gap = max(abs(fract(p.x*1.25)-0.5),abs(fract(p.y*2.5)-0.5));
    let stone = concrete*vec3f(1.31,1.19,1.07)*(1.0-0.47*smoothstep(0.464,0.49,gap));
    let bitumen = concrete*(0.39+0.15*chip);
    let paint = select(0.0,0.72,(edgePaint || crossing) && road)*smoothstep(0.18,0.43,grit);
    o.base = mix(select(select(stone,o.base,yardX>=0.0),bitumen,road),vec3f(.83,.79,.64),paint)*(1.0-slick*0.59);
    // Stagger the short joints of the dry oak floor inside the hotel.
    if(p.x>20.625 && p.x<39.125 && p.y>3.5 && p.y<13.5) {
      let row = p.y*4.0;
      let plank = vec2f(p.x*.5+floor(row)*.37,row);
      let grain = valueP(floor(p*96.0)*vec2f(.019,.35));
      let groove = abs(fract(plank)-vec2f(.5));
      let seam = max(smoothstep(.494,.5,groove.x),smoothstep(.465,.499,groove.y));
      o.base = vec3f(.277,.127,.059)*(.64+.38*hashP(floor(plank))+.32*grain+.12*grit)*(1.0-.54*seam);
      o.roughness = .59;
      slick = 0.0;
    } else if(tramRail<0.11) {
      o.base = select(vec3f(.021),vec3f(.33,.31,.28),tramRail<.055);
      o.roughness = .24;
      o.metallic = .72;
    }
  }
  // Follow the shipyard exit, then wrap around the back of the clinic.
  // The three cross streets end at the inland lane, leaving a continuous
  // pedestrian strip on the water side, even at the junctions.
  let wx = s.world.x;
  let wz = p.y;
  let turnback = wz > ${R.south}.0 && wx > 160.0;
  let slip = wx > ${R.gate-R.gateRadius} && wx < ${WATERFRONT}.0 && wz > 26.0 && wz < 48.0;
  if (turnback || slip || (wx>188.0 && wz>=48.0)) {
    let cx = mix(${R.gate},${R.avenue},smoothstep(46.0,66.0,wz));
    let laneHalf = mix(${R.narrow},${R.wide},smoothstep(46.0,60.0,wz));
    var offset = wx-cx;
    if (wz < ${R.start}) {
      offset = length(vec2f(wx-${R.gate-R.gateRadius},wz-${R.start}))-${R.gateRadius}.0;
    }
    if (turnback) {
      let arc = max(0.0,max(${(R.returnX+R.radius).toFixed(1)}-wx,wx-${R.avenue-R.radius}));
      offset = length(vec2f(arc,wz-${R.south}.0))-${R.radius};
    }
    let link = min(min(abs(wz-60.25),abs(wz-77.75)),abs(wz-112.25));
    let corner = max(vec2f(-offset-laneHalf,link-4.45),vec2f(0.0));
    let fillet = length(min(corner-vec2f(1.25),vec2f(0.0)));
    let throat = offset<=0.0 && !turnback && (link<4.45 || fillet>1.25);
    let route = abs(offset)<laneHalf || throat;
    let junctionGap = offset<0.24 && link<5.55;
    let stagger = select(wz,wx,turnback && wx>169.0 && wx<193.0);
    let centreDash = abs(offset)<0.065 && fract(stagger*0.29)<0.52 && wz>49.0;
    let marginLine = abs(abs(offset)-laneHalf+0.27)<0.065;
    let bar = offset<0.0 && abs(link-4.13)<0.07 && offset< -laneHalf-1.0;
    let giveWay = abs(offset+laneHalf+0.7)<0.17 && link<3.86 && fract(wz*1.35)<0.55;
    let zebra = (abs(wz-84.2)<1.02 || abs(wz-105.75)<1.02) && abs(offset)<2.78 && fract(wx*1.22)<0.51;
    let markings = ((marginLine || centreDash) && !junctionGap) || bar || giveWay || zebra;
    let loadZone = (wz>49.0 && wz<65.0) || (wz>116.0 && wz<128.0);
    let hatching = loadZone && offset>laneHalf+0.46 && wx<203.91 && fract((wz+wx)*0.84)<0.13;
    let hazard = wx>204.37 && wx<204.92 && !slip && fract((wz+wx)*1.1)<0.53;
    let curb = abs(offset-laneHalf-0.09)<0.12;
    let asphalt = concrete*(0.39+0.15*chip);
    let tracks = 1.0-smoothstep(0.08,0.44,abs(abs(abs(offset)-laneHalf*0.51)-0.74));
    let worn = asphalt*(1.0-(0.076+grit*0.035)*tracks);
    let panels = concrete*vec3f(1.17,1.14,1.07)*joint;
    let walk = select(panels,vec3f(0.33,0.30,0.25),curb);
    let enamel = select(vec3f(0.83,0.79,0.64),vec3f(0.95,0.48,0.045),hatching || hazard);
    let ink = select(0.0,0.79,((hatching || hazard) && !route) || (markings && route))*smoothstep(0.16,0.45,grit);
    let pavement = select(walk,worn,route);
    o.base = mix(pavement,enamel,ink)*(1.0-0.59*slick);
  }`,
  mole: /* wgsl */ `
  // Setts on the quays, asphalt in the three streets. Bridge Street runs
  // north to south, a lane follows either side of the viaduct.
  let yard = min(abs(p.y-32.5),abs(p.y-44.4));
  let spine = abs(p.x-37.0);
  let onLane = yard<2.9 && !(p.y>40.0 && p.x>62.6);
  let onSpine = spine<3.65 && p.y<61.0;
  let square = length(p-vec2f(37.0,65.2));
  let turning = square<5.4 && p.y>56.0;
  let road = onLane || onSpine || turning;
  let gap = max(abs(fract(p.x*1.6+0.5*floor(p.y*3.2))-0.5),abs(fract(p.y*3.2)-0.5));
  let setts = concrete*vec3f(1.24,1.10,0.96)*(0.86+0.30*hashP(floor(vec2f(p.x*1.6+0.5*floor(p.y*3.2),p.y*3.2))))*(1.0-0.50*smoothstep(0.445,0.49,gap));
  let plate = abs(fract((p+vec2f(0.01*grit))/3.0)-vec2f(0.5));
  let screed = concrete*vec3f(1.12,1.10,1.06)*(1.0-0.60*smoothstep(0.493,0.499,max(plate.x,plate.y)));
  let bitumen = concrete*(0.38+0.15*chip);
  o.base = setts;
  o.roughness = mix(0.86,0.16,slick);
  // The car park stands on a cast floor with numbered bays, the timber yard
  // on trodden sawdust and the boiler house on cinders.
  if (p.x>42.6 && p.x<69.4 && p.y>2.2 && p.y<27.6) {
    let bay = abs(fract((p.x-44.3)/2.55)-0.5);
    let ranks = (p.y>4.0 && p.y<8.4) || (p.y>13.0 && p.y<17.4) || (p.y>21.6 && p.y<26.0);
    let paintBay = ranks && bay>0.478;
    let arrow = abs(p.x-56.0)<0.12 && fract(p.y*0.31)<0.42 && !ranks;
    o.base = mix(screed,vec3f(0.80,0.78,0.66),select(0.0,0.66*smoothstep(0.2,0.45,grit),paintBay || arrow));
    let drip = smoothstep(0.62,0.82,valueP(p*0.9+vec2f(7.0)));
    o.base = o.base*(1.0-0.45*drip);
  } else if (p.x>42.4 && p.y>48.0 && p.x<64.0) {
    let dust = smoothstep(0.30,0.72,n+0.16*(grit-0.5));
    o.base = mix(concrete*vec3f(1.05,0.86,0.63),vec3f(0.52,0.37,0.20)*(0.62+0.34*grit+0.2*chip),dust);
    o.roughness = 0.95-0.5*slick;
  } else if (p.x<31.4 && p.y>48.0) {
    let ash = vec3f(0.062,0.056,0.054)*(0.6+1.1*grit*grit+0.5*chip);
    o.base = mix(ash,concrete*vec3f(0.92,0.72,0.55),smoothstep(0.44,0.66,n));
    o.roughness = 0.96-0.6*slick;
  }
  if (road) {
    let along = select(p.y,p.x,onLane && !onSpine);
    let dash = select(yard,spine,onSpine)<0.07 && fract(along*0.33)<0.52 && !(onLane && onSpine) && !turning;
    let rim = select(abs(yard-2.62),abs(spine-3.36),onSpine)<0.07 && !(onLane && onSpine) && !(yard<3.4 && onSpine) && !(spine<4.2 && onLane) && !turning;
    let ring = turning && abs(square-5.1)<0.075 && spine>3.6;
    let zebra = onSpine && !onLane && (abs(yard-4.55)<0.95) && fract(p.x*1.1)<0.5;
    let stop = onLane && !onSpine && abs(spine-4.6)<0.13;
    let mark = dash || rim || ring || zebra || stop;
    let track = 1.0-smoothstep(0.08,0.42,abs(abs(select(p.y-select(32.5,44.4,p.y>38.0),p.x-37.0,onSpine))-1.75)-0.1);
    o.base = mix(bitumen*(1.0-0.13*track),vec3f(0.83,0.79,0.64),select(0.0,0.74*smoothstep(0.17,0.44,grit),mark));
    o.roughness = mix(0.88,0.13,slick);
  } else {
    // A flat granite kerb, and a hazard line where the quay drops off.
    let kerb = (onSpine==false && spine<3.92 && p.y<61.0) || (yard<3.15 && !(p.y>40.0 && p.x>62.6)) || (square<5.68 && p.y>56.0);
    o.base = select(o.base,vec3f(0.36,0.33,0.29)*(0.75+0.4*grit),kerb);
    let rimQuay = min(min(p.x,p.y),min(72.0-p.x,72.0-p.y));
    let coping = rimQuay<0.62;
    o.base = select(o.base,concrete*vec3f(1.55,1.48,1.36)*(1.0-0.5*smoothstep(0.47,0.5,abs(fract((p.x+p.y)*0.5)-0.5))),coping);
    let hazard = rimQuay>0.72 && rimQuay<0.92;
    o.base = mix(o.base,select(vec3f(0.05),vec3f(0.92,0.50,0.05),fract((p.x+p.y)*1.1)<0.5),select(0.0,0.62*smoothstep(0.2,0.5,grit),hazard));
  }
  o.base = o.base*(1.0-0.58*slick);`,
}
export const quay = world => ({
  name:'tidemark', surfaceFrame:true, textures:['yardField'], params:{lighting:'f32',firePos:'vec4f',vehicle:'vec4f'},
  wgsl: noise + trace(world) + (world.site?.id==='mole' ? '' : coast) + /* wgsl */ `
fn ripple(p: vec2f,time: f32) -> vec2f {
  let cell = floor(p);
  let phase = fract(time+hashP(cell));
  let center = vec2f(hashP(cell+vec2f(2.7)),hashP(cell-vec2f(5.1)));
  let radial = fract(p)-vec2f(0.26)-center*0.48;
  let r = length(radial);
  let delta = r-0.27*phase;
  let wave = cos(delta*154.0)*(1.0-smoothstep(0.002,0.061,abs(delta)));
  return radial*wave*(1.0-phase)*smoothstep(0.0,0.09,phase);
}
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let lighting = i32(s.params.lighting);
  let rain = lighting%4==2;
  let dusk = select(0.0,1.0,lighting%4==1);
  let rays = (lighting/4)%4;
  let ao = lighting>=16;
  let p = s.world.xz-vec2f(${world.site?.id==='mole' ? 0 : WEST}.0,0.0);
  let quant = floor(p*16.0)/16.0;
  let grit = hashP(quant);
  let n = fractalP(quant*0.44);
  var slick = smoothstep(0.48,0.69,n+grit*0.055+select(0.0,0.09,rain));
  let chip = hashP(floor(p*58.0));
  let concrete = vec3f(0.171,0.157,0.141)*(0.55+grit*0.34+chip*0.17+valueP(quant*2.0)*0.43);
  let slab = abs(fract((p+vec2f(0.01*grit))/4.0)-vec2f(0.5));
  let joint = 1.0-0.64*smoothstep(0.494,0.499,max(slab.x,slab.y));
${grounds[world.site?.id ?? 'mill']}
  if (ao) {
    let gather = nearbyLight(s.world,vec3f(0.0,1.0,0.0));
    let relative = liftSpace(s.world.xz-s.params.vehicle.xy,s.params.vehicle);
    let cab = max(abs(relative-vec2f(0.13,0.0))-vec2f(1.62,0.95),vec2f(0.0));
    let underbody = 1.0-0.67*exp(-dot(cab,cab)*5.0);
    o.base = o.base*(1.0-0.46*gather.w)*underbody;
    o.occlusion = (1.0-0.88*gather.w)*underbody;
    o.emissive = o.base*gather.rgb;
    let occupied = readYard(s.world+vec3f(0.0,0.3,0.0));
    if (occupied.w > 0.0) { o.occlusion = 0.18; }
  }
  if (slick > 0.02) {
    let incoming = normalize(s.world-s.eye);
    var wave = vec2f(valueP(p*7.0),valueP(p*12.0))-vec2f(0.5);
    if (rain) {
      wave = wave + 12.0*(ripple(p*1.6,s.time*1.54)+ripple(p*2.35+vec2f(1.43),s.time*1.95));
    }
    o.normal = normalize(vec3f(wave.x*0.04,1.0,wave.y*0.04));
    let bounceDir = normalize(vec3f(incoming.x+wave.x*0.026,max(0.018,-incoming.y+wave.y*0.031),incoming.z));
    let fresnel = 0.065+0.45*pow(1.0-abs(incoming.y),4.0);
    o.emissive = o.emissive + bounced(s.world,bounceDir,s.params.vehicle,dusk,rays)*slick*fresnel;
    let fire = s.params.firePos;
    if (rays>0 && fire.w > 0.0 && probe(s.world+vec3f(0.0,0.27,0.0)).w < 0.5) {
      let lightDir = fire.xyz-s.world;
      let dist = dot(bounceDir,lightDir);
      let error = length(lightDir-bounceDir*dist);
      let glint = exp(-error*error*3.1)*smoothstep(0.0,0.34,dist)*fire.w;
      o.emissive = o.emissive+vec3f(2.45,0.76,0.084)*glint*slick*fresnel;
    }
  }
  return o;
}`,
})
// Distance to the nearest shore, for the shallows and the surf.
const shores = {
  mill: coast + /* wgsl */ `
fn offshore(p: vec2f) -> f32 {
  let start = strand(clamp(p.y,-${EXTENSION}.0,${DEPTH+EXTENSION}.0))-1.0;
  let boardwalk = max(vec2f(start-p.x,p.x-${WATERFRONT}.0),vec2f(0.0));
  let main = length(vec2f(boardwalk.x+boardwalk.y,max(max(-${EXTENSION}.0-p.y,p.y-${DEPTH+EXTENSION}.0),0.0)));
  let pier = length(max(max(vec2f(${EAST}.0,-${EXTENSION}.0)-p,p-vec2f(${WIDTH+EXTENSION}.0,${QUAY}.0)),vec2f(0.0)));
  return min(main,pier);
}`,
  mole: /* wgsl */ `
fn offshore(p: vec2f) -> f32 {
  let island = length(max(max(-p,p-vec2f(${SPAN}.0)),vec2f(0.0)));
  let slip = min(p.x-${SLIP.x}.0,min(p.y-${SLIP.z}.0,${SLIP.end}.0-p.y));
  return select(island,max(0.0,slip),island<=0.0);
}`,
}
export const sea = site => ({
  name:'current',surfaceFrame:true,params:{dusk:'f32',overcast:'f32',detail:'f32'},
  wgsl: noise + shores[site?.id ?? 'mill'] + /* wgsl */ `
fn surface(s: SurfaceHookIn) -> SurfaceHookIn {
  var o = s;
  let p = s.world.xz;
  let drift = p * vec2f(1.35,5.0)+vec2f(0.32*s.time,0.58*s.time);
  var v = 0.0;
  if (s.params.detail>1.5) { v = fractalP(drift)-0.5; }
  else { v = 0.7*(valueP(drift)-0.5); }
  let w = valueP(p*vec2f(0.86,3.2)-vec2f(0.47*s.time,0.13*s.time))-0.5;
  o.base = vec3f(0.046,0.168,0.205)*(1.0+v*0.8);
  let shore = offshore(p);
  o.base = mix(vec3f(0.073,0.273,0.235),o.base,smoothstep(0.0,4.0,shore));
  let crest = p*3.1+vec2f(0.41,-0.26)*s.time;
  var surge = 0.42;
  if (s.params.detail>1.5) { surge = fractalP(crest); }
  else if (s.params.detail>0.5) { surge = valueP(crest)*0.8+0.1; }
  let edgeFoam = (1.0-smoothstep(0.08,0.96,shore))*smoothstep(0.37,0.65,surge+v*0.51);
  let whitecaps = smoothstep(0.82,1.0,surge+v*0.6);
  o.base = mix(o.base,vec3f(0.83,0.86,0.79),max(edgeFoam,whitecaps));
  o.normal = normalize(vec3f(w*0.24,1.0,v*0.46));
  let incoming = normalize(s.world-s.eye);
  let reflected = incoming-2.0*dot(incoming,o.normal)*o.normal;
  let incidence = clamp(abs(dot(incoming,o.normal)),0.0,1.0);
  let sun = normalize(mix(vec3f(-0.74,0.56,0.38),vec3f(-0.2,0.168,-1.0),s.params.dusk));
  let sunTint = mix(vec3f(1.0,0.81,0.52),vec3f(1.0,0.33,0.092),s.params.dusk);
  let alignment = clamp(dot(reflected,sun),0.0,1.0);
  let glitter = pow(alignment,95.0)*0.42+pow(alignment,1024.0)*3.35;
  let haze = mix(vec3f(0.24,0.30,0.38),vec3f(0.11,0.06,0.14),s.params.dusk);
  let fresnel = 0.06+0.78*pow(1.0-incidence,4.0);
  let horizon = haze+sunTint*pow(alignment,9.0)*0.26*(1.0-s.params.overcast);
  o.emissive = fresnel*(horizon+sunTint*glitter*(1.0-s.params.overcast))*(1.0-0.9*edgeFoam);
  o.metallic = 0.53;
  o.roughness = 0.16;
  return o;
}`,
})
