import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { glowTex, paint } from './art.js'

// Both sizes use the same normalized housing. Only its footprint changes,
// keeping the flanges below the bumper and inside the turf cutout.
function lathe(profile, sides = 24) {
  return new T.LatheGeometry(
    profile.map(([r, y]) => new T.Vector2(r, y)),
    sides,
  )
}
function colorize(geometry, tint) {
  const count = geometry.attributes.position.count
  const colors = new Float32Array(count * 3)
  const color = new T.Color(tint)
  for (let i = 0; i < count; i++) color.toArray(colors, i * 3)
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  return geometry
}
function housing() {
  const shell = lathe(
    [
      [1, 0],
      [1, 0.037],
      [0.94, 0.073],
      [0.8, 0.061],
      [0, 0.061],
    ],
    20,
  )
  const parts = [colorize(shell, 0x182338)]
  const rim = lathe(
    [
      [0.979, 0.053],
      [0.912, 0.082],
    ],
    20,
  )
  parts.push(colorize(rim, 0x65819a))
  for (let i = 0; i < 4; i++) {
    const angle = ((i + 0.5) * Math.PI) / 2
    const lug = new T.BoxGeometry(0.23, 0.076, 0.32).translate(0, 0.072, 0.84)
    const bolt = new T.CircleGeometry(0.057, 6).rotateX(-Math.PI / 2).translate(0, 0.112, 0.867)
    const slot = new T.PlaneGeometry(0.067, 0.019).rotateX(-Math.PI / 2).translate(0, 0.114, 0.867)
    parts.push(colorize(lug.rotateY(angle), 0x364761))
    parts.push(colorize(bolt.rotateY(angle), 0xc3cad3))
    parts.push(colorize(slot.rotateY(angle), 0x080f1c))
  }
  return mergeGeometries(parts)
}

function rotor(radius, inner) {
  const hoop = new T.TorusGeometry(radius, 0.048, 5, 24)
  colorize(hoop, inner ? 0xffbb33 : 0xe77808)
  const { color, uv } = hoop.attributes
  const gold = new T.Color(0xffdf77)
  const copper = new T.Color(0x7d3511)
  for (let i = 0; i < color.count; i++) {
    const mark = Math.round(uv.getX(i) * 24) % 6
    if (mark === 0 || mark === 1) color.setXYZ(i, copper.r, copper.g, copper.b)
    else if (mark === 2 || mark === 5) color.setXYZ(i, gold.r, gold.g, gold.b)
  }
  if (!inner) return hoop
  const gem = new T.IcosahedronGeometry(0.4).scale(0.94, 1.27, 0.94)
  const position = gem.attributes.position
  const tint = new T.BufferAttribute(new Float32Array(position.count * 3), 3)
  gem.setAttribute('color', tint)
  for (let i = 0; i < tint.count; i++) {
    // Deeper copper at the tips with a band of luminous honey through the centre.
    const facet = 1 - Math.abs(position.getY(i)) * 1.8
    tint.setXYZ(i, 1.6 + facet, (0.13 + facet * 0.64) * (i % 3 === 0 ? 1.2 : 0.83), 0.04 * facet)
  }
  return mergeGeometries([hoop.toNonIndexed(), gem])
}

// The twelve lit sectors and the recessed lens have a single material.
// A spent pad shows only the portion of the perimeter already recharged.
function dial(charge) {
  const ring = lathe([
    [0.824, 0.06],
    [0.76, 0.123],
    [0.602, 0.123],
    [0.56, 0.06],
  ])
  const lens = lathe(
    [
      [0.44, 0.06],
      [0.36, 0.108],
      [0, 0.114],
    ],
    12,
  )
  const geo = mergeGeometries([ring, lens])
  geo.setAttribute('charge', charge)
  const material = new T.ShaderMaterial({
    vertexShader: `
      attribute float charge;
      varying vec3 local;
      varying float fill;
      void main(){
        local=position;
        fill=charge;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 local;
      varying float fill;
      void main(){
        float r=length(local.xz);
        vec3 dark=vec3(.008,.015,.029);
        vec3 amber=vec3(1.,.32,.006);
        vec3 col=dark;
        if(r>.5){
          float angle=atan(local.x,-local.z)*.15915494+.5;
          float d=abs(fract(angle*12.)-.5);
          float seam=1.-smoothstep(.392,.44,d);
          float shine=.25+.75*smoothstep(.07,.12,local.y);
          if(fill>=1.){
            vec3 led=mix(amber,vec3(1.34,.73,.11),smoothstep(.706,.76,r));
            col=mix(dark,led*shine,seam);
          }else{
            float lit=1.-step(fill,angle);
            col=mix(dark,mix(vec3(.045,.07,.092),vec3(.06,.53,.78),lit)*shine,seam);
          }
        }else{
          float rim=smoothstep(.3,.36,r);
          float facet=smoothstep(.062,.11,local.y);
          col=mix(dark,vec3(.075,.106,.145),facet*.5+rim*.36);
          float trace=1.-smoothstep(.006,.019,abs(r-.255));
          col*=1.-trace*.6;
          if(fill>=1.) {
            vec3 lens=mix(vec3(1.3,.77,.1),amber,smoothstep(.02,.26,r));
            col=mix(amber*.17,lens,facet*(1.-rim*.66))*(1.-trace*.57);
          }
        }
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  return new T.InstancedMesh(geo, material, charge.count)
}

function halos(charge, time) {
  const geo = new T.PlaneGeometry()
  geo.setAttribute('charge', charge)
  const material = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    uniforms: { sprite: { value: glowTex }, time },
    vertexShader: `
      attribute float charge;
      uniform float time;
      varying vec2 coord;
      varying float strength;
      void main(){
        float radius=instanceMatrix[0].x;
        vec4 mv=modelViewMatrix*instanceMatrix[3];
        mv.y+=radius>.9 ? .84 : .17;
        coord=uv;
        float farView=smoothstep(6.,21.,-mv.z);
        strength=step(1.,charge)*(.16+.56*farView+.05*sin(time*3.+float(gl_InstanceID)));
        mv.xy+=position.xy*vec2(3.3,2.4)*radius;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec2 coord;
      varying float strength;
      uniform sampler2D sprite;
      void main(){
        gl_FragColor=vec4(1.,.36,.008,texture2D(sprite,coord).a*strength);
        #include <colorspace_fragment>
      }`,
  })
  return new T.InstancedMesh(geo, material, charge.count)
}

export function pads(scene, list) {
  const capacity = list.filter((pad) => pad.big).length
  const base = new T.InstancedMesh(
    housing(),
    paint(0xffffff, 0.62, 0.44, { vertexColors: true }),
    list.length,
  )
  base.receiveShadow = true
  const charge = new T.InstancedBufferAttribute(new Float32Array(list.length).fill(1), 1)
  charge.setUsage(T.DynamicDrawUsage)
  const time = { value: 0 }
  const lights = dial(charge),
    haze = halos(charge, time)
  const alloy = paint(0xffffff, 0.48, 0.29, {
    vertexColors: true,
    emissive: 0xff6800,
    emissiveIntensity: 0.3,
  })
  const inner = new T.InstancedMesh(rotor(0.602, true), alloy, capacity)
  const outer = new T.InstancedMesh(rotor(0.775, false), alloy, capacity)
  for (const layer of [inner, outer]) {
    layer.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // The compacted list of active pickups can change its bounds each tick.
    layer.frustumCulled = false
  }
  scene.add(base, lights, haze, inner, outer)
  const pivot = new T.Object3D()
  list.forEach(({ x, z, big }, i) => {
    const size = big ? 1.24 : 0.64
    const matrix = pivot.matrix.makeScale(size, 1, size).setPosition(x, 0, z)
    for (const layer of [base, lights, haze]) layer.setMatrixAt(i, matrix)
  })
  return (pads, t) => {
    time.value = t
    let dirty = false,
      n = 0
    for (let i = 0; i < pads.length; i++) {
      const { x, z, big, cool } = pads[i]
      // Match updatePads in pads.js. Reserve 1.0 for a pickup that can
      // actually be collected, even after conversion to a GPU float.
      const progress = 1 - cool / (big ? 10 : 4)
      const fill = cool <= 1e-9 ? 1 : Math.fround(T.MathUtils.clamp(progress, 0, 0.99999))
      if (fill !== charge.getX(i)) {
        charge.setX(i, fill)
        dirty = true
      }
      if (!big || fill < 1) continue
      const phase = t * 1.65 + i
      pivot.position.set(x, 0.94 + Math.sin(phase * 1.37) * 0.07, z)
      pivot.rotation.set(0.42, phase, phase * 0.33, 'YXZ')
      pivot.updateMatrix()
      inner.setMatrixAt(n, pivot.matrix)
      pivot.rotation.set(0.97, -phase * 0.73, phase, 'YXZ')
      pivot.updateMatrix()
      outer.setMatrixAt(n, pivot.matrix)
      n++
    }
    inner.count = outer.count = n
    inner.instanceMatrix.needsUpdate = outer.instanceMatrix.needsUpdate = n > 0
    if (dirty) charge.needsUpdate = true
  }
}
