import * as T from 'three'
import { TAU, group, mesh, V } from './art.js'

function finish(hex, emission = 0) {
  return [...new T.Color(hex).toArray(), emission]
}
const shadow = finish(0x21294c),
  graphite = finish(0x465882),
  steel = finish(0x8293ae),
  silver = finish(0xdce9f7),
  gold = finish(0xee8138),
  glass = finish(0x16458b),
  ice = finish(0x8febff, 1),
  blue = finish(0x278eff, 1),
  windows = finish(0xa2e8ff, 3),
  amber = finish(0xffad59, 1),
  beacon = finish(0xff6239, 2)

// The stadium's floodlights don't reach orbit. Shade the hulls from the
// warm sun and cool planet, with a thin strip of light along dark edges.
function hullMaterial(time) {
  return new T.ShaderMaterial({
    uniforms: { time },
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 finish;
      varying vec4 paint;
      varying vec3 normalW,eye,local;
      void main(){
        mat4 pose=modelMatrix;
        #ifdef USE_INSTANCING
          pose=pose*instanceMatrix;
        #endif
        vec4 p=pose*vec4(position,1.);
        normalW=normalize(mat3(pose)*normal);
        eye=cameraPosition-p.xyz;
        paint=finish;
        local=position;
        gl_Position=projectionMatrix*viewMatrix*p;
      }`,
    fragmentShader: `
      uniform float time;
      varying vec4 paint;
      varying vec3 normalW,eye,local;
      // Fade the etched seams smoothly once they become sub-pixel.
      float seam(float f) {
        float width=clamp(fwidth(f),.012,.5);
        return (1.-smoothstep(.01,.01+width,abs(fract(f)-.5)))*(1.-2.*width);
      }
      void main(){
        vec3 n=normalize(normalW),v=normalize(eye);
        if(dot(n,v)<0.)n=-n;
        vec3 sun=normalize(vec3(-.72,.56,.27));
        float light=max(0.,dot(n,sun));
        float rim=pow(1.-max(0.,dot(n,v)),3.);
        vec3 sky=vec3(.105,.165,.31)+vec3(.15,.23,.36)*max(0.,n.x);
        float radius=length(local.xz);
        float azimuth=atan(local.x,local.z)*.15915494;
        #ifdef USE_INSTANCING
          float panels=seam(local.z*1.1)+seam(local.y*1.45);
          float cooling=exp(-abs(local.z-4.)*2.);
        #else
          float panels=seam(azimuth*90.)+seam(radius*.57)+seam(local.y*.54);
          float cooling=max(exp(-abs(local.y-.89)*1.1)*smoothstep(27.,33.,radius),
             exp(-min(abs(local.y-7.),abs(local.y-13.)))*max(0.,1.-radius*.09));
        #endif
        vec3 c=paint.rgb*(sky+vec3(1.,.86,.75)*light);
        c*=1.-min(panels*.42,.63);
        c+=vec3(.16,.42,.71)*rim*.35;
        c+=vec3(.024,.23,.45)*cooling;
        float ports=fract(azimuth*144.);
        float windows=mix(.78,1.,smoothstep(.06,.3,ports));
        c+=vec3(.5,.63,.79)*pow(max(0.,dot(n,normalize(sun+v))),20.);
        if(paint.a>.5){
          float pulse=.34+.66*pow(.5+.5*cos(time*3.1),6.);
          float lamp=paint.a>2.5?windows:paint.a>1.5?pulse:1.04;
          c=paint.rgb*lamp;
        }
        gl_FragColor=vec4(c+vec3(.008,.013,.043),1.);
        #include <colorspace_fragment>
      }`,
  })
}

// Build one vertex-coloured mesh per moving assembly. Angular sections use
// four corners on each end so decks can have sloping sides and bevels.
function hull() {
  const vertices = [],
    colors = []
  function quad(mat, a, b, c, d) {
    for (const v of [a, b, c, a, c, d]) {
      vertices.push(...v)
      colors.push(...mat)
    }
  }
  function section(mat, a, b, capA = true, capB = true) {
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4
      quad(mat, a[i], b[i], b[next], a[next])
    }
    if (capA) quad(mat, ...a)
    if (capB) quad(mat, ...b)
  }
  function radial(a, r, y, side = 0) {
    return [r * Math.sin(a) + side * Math.cos(a), y, r * Math.cos(a) - side * Math.sin(a)]
  }
  function arc(mat, inner, outer, low, high, start = 0, span = TAU, steps = 64, inset = 0) {
    let prev
    for (let i = 0; i <= steps; i++) {
      const a = start + (span * i) / steps
      const next = [
        radial(a, outer, low),
        radial(a, outer - inset, high),
        radial(a, inner + inset, high),
        radial(a, inner, low),
      ]
      if (i) section(mat, prev, next, span < TAU && i === 1, span < TAU && i === steps)
      prev = next
    }
  }
  function block(mat, angle, radius, y, w, h, d, x = 0) {
    function face(z) {
      return [
        radial(angle, z, y - h / 2, x - w / 2),
        radial(angle, z, y + h / 2, x - w / 2),
        radial(angle, z, y + h / 2, x + w / 2),
        radial(angle, z, y - h / 2, x + w / 2),
      ]
    }
    section(mat, face(radius - d / 2), face(radius + d / 2))
  }
  function geometry() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('finish', new T.Float32BufferAttribute(colors, 4))
    geo.computeVertexNormals()
    return geo
  }
  return { section, arc, block, geometry }
}

function habitat() {
  const { arc, block, geometry } = hull()
  // Interrupted ceramic shells around a continuous dark pressure vessel.
  arc(shadow, 27.7, 34, -2.16, 2.1)
  arc(steel, 28, 34.4, 1.22, 2.86, 0, TAU, 96, 0.86)
  arc(windows, 33.97, 34.51, 0.57, 1.29)
  arc(blue, 27.52, 28, -1.23, -0.52)
  arc(steel, 28, 34.16, -2.74, -1.68)
  const span = TAU / 18
  for (let i = 0; i < 18; i++) {
    const a = span * i
    arc(i % 3 === 0 ? graphite : silver, 28.7, 33.64, 2.75, 3.54, a + 0.015, span - 0.03, 5, 0.43)
    arc(i % 3 === 0 ? gold : steel, 33.92, 34.57, -1.61, -0.32, a + 0.021, span * 0.58, 4)
    arc(i % 3 === 0 ? amber : ice, 33.91, 34.46, -0.25, 0.07, a + 0.013, span * 0.83, 4)
    arc(blue, 29.3, 30.28, 3.51, 3.75, a + 0.028, span - 0.063, 5)
    block(graphite, a, 31, 0.37, 1.4, 6.23, 7.6)
    block(shadow, a, 31.5, 3.8, 1.73, 0.63, 2.52)
    block(i % 3 === 0 ? amber : steel, a, 31.5, 4.2, 1.03, 0.22, 1.71)
    if (i % 3 !== 0) continue
    // Open docking bays with paired guide arms and a recessed gate.
    block(shadow, a, 34, 0.5, 6.1, 5.25, 4.7)
    block(blue, a, 36.41, 0.4, 4.72, 2.55, 0.18)
    block(shadow, a, 36.52, 0.38, 3.91, 1.69, 0.2)
    for (const sign of [-1, 1]) {
      block(steel, a, 36.4, 0.15, 1.19, 3.47, 6.35, sign * 2.85)
      block(amber, a, 39.6, 0.19, 1.24, 0.9, 0.28, sign * 2.85)
    }
    block(silver, a, 34, 3.33, 6.55, 1.52, 6)
    block(gold, a, 34, 4.14, 2.03, 0.22, 5.81)
    block(graphite, a, 33.85, 4.4, 1.48, 0.44, 2.86)
    block(amber, a, 33.85, 4.64, 0.72, 0.24, 1.43)
    // Clustered elevator housings break up the skyline.
    const tall = i % 6 === 0
    block(steel, a, 31, 5.25, 2.84, tall ? 6.7 : 3.88, 2.7, -1.46)
    block(tall ? ice : amber, a, 31, tall ? 8.23 : 6.82, 2.94, 0.51, 2.84, -1.46)
    if (tall) {
      block(silver, a, 31, 9.76, 0.66, 3.82, 0.74, -1.9)
      block(beacon, a, 31, 11.76, 0.91, 0.85, 0.91, -1.9)
    }
  }
  return geometry()
}

function spindle() {
  const { arc, block, geometry } = hull()
  // Paired girders leave an uninterrupted view through the wheel.
  for (let i = 0; i < 3; i++) {
    const a = (TAU * (i + 0.22)) / 3
    for (const side of [-1, 1]) {
      block(graphite, a, 16, 0.21, 1.63, 2.63, 25, side * 1.72)
      block(steel, a, 16, 1.63, 1.37, 0.32, 23.5, side * 1.72)
    }
    block(blue, a, 16, 0.5, 0.72, 0.72, 22)
    for (const r of [8, 17, 26]) block(steel, a, r, 0.15, 5.7, 3.3, 1.2)
  }
  arc(graphite, 0, 4.75, -14, 14, 0, TAU, 16)
  arc(steel, 3.92, 6.8, -6, 9, 0, TAU, 12, 0.87)
  for (const height of [-12, -7, 7, 13]) {
    arc(shadow, 3.8, 7.65, height - 1.42, height + 1.53, 0, TAU, 20)
    arc(height > 0 ? ice : amber, 7.36, 7.82, height - 0.44, height + 0.45, 0, TAU, 24)
    arc(silver, 3.6, 7.74, height + 1.05, height + 2.35, 0, TAU, 20, 0.89)
  }
  for (let i = 0; i < 12; i++) {
    const a = (TAU * i) / 12
    block(i % 3 ? graphite : silver, a, 6.42, 0.25, 0.71, 10.5, 1.1)
    block(i % 3 ? blue : ice, a, 7.04, 1.25, 0.42, 5.6, 0.24)
    block(graphite, a, 5.52, 12, 0.91, 6.51, 0.85)
  }
  arc(silver, 0, 3.37, 14.3, 20, 0, TAU, 10, 1.18)
  arc(glass, 0, 2.3, 19.8, 22, 0, TAU, 10)
  arc(amber, 0, 2.5, 21.32, 22.07, 0, TAU, 10)
  arc(shadow, 0, 3.45, -21, -14, 0, TAU, 10)
  arc(blue, 0, 3.61, -20.3, -19.2, 0, TAU, 12)
  for (const sign of [-1, 1]) {
    block(steel, 0, 0, sign * 23, 1.04, 13, 1.04)
    block(beacon, 0, 0, sign * 29.57, 1.17, 1.15, 1.17)
    block(silver, 0, 0, sign * 19, 0.85, 9, 0.9, sign * 3.33)
    block(gold, 0, 0, sign * 16, 2, 6, 2, -sign * 3.44)
  }
  return geometry()
}

function transferDeck() {
  const { arc, block, geometry } = hull()
  arc(graphite, 20.36, 23.15, -5, -3.22)
  arc(ice, 22.82, 23.28, -4.24, -3.68)
  for (let i = 0; i < 9; i++) {
    const a = (TAU * i) / 9
    arc(i % 3 === 0 ? gold : steel, 20.16, 23.51, -3.38, -2.44, a, 0.56, 6, 0.24)
    if (i % 3 === 0) {
      block(steel, a, 13.43, -4.47, 1.76, 1.47, 15.2)
      block(amber, a, 21.8, -5.24, 2.73, 0.63, 2.97)
    }
  }
  return geometry()
}

function shuttle(freight) {
  const { section, block, geometry } = hull()
  function rib(z, w, h, y = 0, x = 0) {
    return [
      [x - w, y - h, z],
      [x - w * 0.72, y + h, z],
      [x + w * 0.72, y + h, z],
      [x + w, y - h, z],
    ]
  }
  const bow = rib(-5.76, 0.48, 0.21, -0.26),
    bridge = rib(-2.2, 1.22, 0.93),
    tail = rib(3.64, 1.04, 0.78)
  section(silver, bow, bridge)
  section(graphite, bridge, tail)
  section(glass, rib(-4.2, 0.7, 0.14, 0.29), rib(-1.4, 0.93, 0.42, 0.71))
  block(ice, 0, -2.84, 0.77, 1.37, 0.18, 0.59)
  for (const s of [-1, 1]) {
    // Swept trapezoidal wings. The tip is canted up for the patrol version.
    const end = freight ? 3.73 : 5.45
    function wing(x, z, span, y, h) {
      return [
        [x, y - h, z - span],
        [x, y + h, z - span],
        [x, y + h, z + span],
        [x, y - h, z + span],
      ]
    }
    section(steel, wing(s * 0.76, 0, 2.85, 0, 0.4), wing(s * end, 3.09, 0.92, freight ? 0 : 0.89, 0.16))
    block(s === 1 ? beacon : ice, 0, 3.1, freight ? 0 : 0.92, 0.35, 0.37, 1.39, s * end)
    if (freight) {
      block(shadow, 0, 0.35, 0, 1.72, 1.68, 6.8, s * 2.42)
      for (const z of [-1.84, 0.13, 2.1]) {
        block(gold, 0, z, 0, 1.84, 1.86, 1.63, s * 2.42)
        block(steel, 0, z + 0.45, 0, 1.92, 1.98, 0.28, s * 2.42)
        block(shadow, 0, z - 0.16, -0.08, 0.12, 0.43, 0.67, s * 3.35)
        block(amber, 0, z - 0.16, 0, 0.1, 0.17, 0.48, s * 3.46)
      }
    } else {
      section(silver, rib(-1.51, 0.27, 0.28, 0, s * 2.21), rib(3.5, 0.51, 0.51, 0.32, s * 2.21))
      section(gold, wing(s * 2.25, 2.42, 1.46, 0.45, 0.16), wing(s * 2.91, 3.81, 0.58, 1.67, 0.11))
    }
    const engine = s * (freight ? 2.42 : 2.21)
    section(graphite, rib(3.35, 0.76, 0.71, 0.22, engine), rib(4.14, 0.55, 0.55, 0.22, engine))
    section(ice, rib(4.17, 0.54, 0.48, 0.22, engine), rib(4.97, 0.41, 0.35, 0.22, engine))
    section(blue, rib(4.98, 0.41, 0.35, 0.22, engine), rib(7.46, 0.02, 0.02, 0.22, engine))
  }
  return geometry()
}

export function port(scene, time, rand) {
  const material = hullMaterial(time)
  const hub = group(scene, -50, 103, -228)
  hub.rotation.set(0.81, 0, -0.32)
  hub.scale.setScalar(0.91)
  const outer = mesh(hub, habitat(), material)
  const inner = mesh(hub, transferDeck(), material)
  mesh(hub, spindle(), material)
  const fleet = [true, false].map((freight) => {
    const ships = new T.InstancedMesh(shuttle(freight), material, 4)
    ships.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Ships are always in motion on orbits of at most 171 units.
    ships.boundingSphere = new T.Sphere(V(), 202)
    scene.add(ships)
    return ships
  })
  const paths = Array.from({ length: 8 }, (_, i) => ({
    height: 31 + rand() * 39,
    radius: 108 + rand() * 63,
    rate: i % 2 ? 0.052 : 0.036,
  }))
  const pose = new T.Object3D()
  return (t) => {
    outer.rotation.y = t * 0.031
    inner.rotation.y = -t * 0.083
    paths.forEach(({ height, radius, rate }, i) => {
      const a = i * 2.85 + t * rate
      pose.position.set(Math.sin(a) * radius, height + Math.sin(a * 4) * 6, Math.cos(a) * radius)
      const pitch = Math.atan2(24 * Math.cos(a * 4), radius)
      pose.rotation.set(pitch, a - Math.PI / 2, 0.27 + 0.16 * Math.sin(a * 3), 'YXZ')
      pose.updateMatrix()
      fleet[i % 2].setMatrixAt(i >> 1, pose.matrix)
    })
    for (const ships of fleet) ships.instanceMatrix.needsUpdate = true
  }
}
