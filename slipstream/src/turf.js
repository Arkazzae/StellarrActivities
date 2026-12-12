import * as T from 'three'
import { FIELD as F, BALL, RIDE } from './field.js'

// Each instance is a two-unit square of rooted tufts. The same geometry
// fills additional gaps near the lens, with a different rotation per layer.
const tileSize = 2
const radius = tileSize * Math.SQRT1_2 + 0.16
const reaches = [11.4, 7.9, 6, 4.4]
const extent = Math.ceil((reaches[0] + radius) / tileSize)
const capacity = (2 * extent + 1) ** 2 * reaches.length

function tuftGeometry(rand) {
  const position = [],
    shape = [],
    index = []
  const count = 20
  for (let i = 0; i < count * count; i++) {
    const x = (((i % count) + rand()) / count - 0.5) * tileSize
    const z = ((Math.floor(i / count) + rand()) / count - 0.5) * tileSize
    const yaw = rand() * Math.PI * 2
    const size = 0.68 + rand() * 0.46
    for (let j = 0; j < 3; j++) {
      const angle = yaw + j * 2.091 + rand() * 0.54
      const u = Math.cos(angle),
        v = Math.sin(angle)
      const width = 0.0035 + 0.0055 * rand(),
        length = (0.038 + rand() * 0.046) * size
      const lean = length * (0.21 + rand() * 0.61)
      const shade = 0.03 + rand() * 0.95
      const a = position.length / 3
      function section(s, t) {
        const bend = lean * t * (t + 0.25)
        position.push(x + u * 0.015, length * t, z + v * 0.015)
        shape.push(u * bend + v * width * s, v * bend - u * width * s, s < 0 ? -shade : shade, t)
      }
      section(1, 0)
      section(-1, 0)
      section(0.67, 0.58)
      section(-0.67, 0.58)
      section(0, 1)
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 2, a + 3, a + 4)
    }
  }
  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('shape', new T.Float32BufferAttribute(shape, 4))
  for (const name of ['tile', 'pad']) {
    geo.setAttribute(
      name,
      new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(T.DynamicDrawUsage),
    )
  }
  geo.setIndex(index)
  return geo
}

const vertexShader = `
  #include <common>
  #include <shadowmap_pars_vertex>
  attribute vec4 tile, pad, shape;
  uniform vec4 rimA, rimB;
  uniform vec3 orb;
  uniform vec4 field;
  varying vec2 coord;
  centroid varying vec3 fibre;
  float wheels(vec4 vehicle, vec2 p) {
    vec2 d = p - vehicle.xy;
    vec2 local = abs(vec2(dot(d,vehicle.zw),dot(d,vec2(-vehicle.w,vehicle.z))));
    vec2 tire = (local-vec2(.54,.47))*vec2(.83,1.);
    return 1.-smoothstep(.085,.29,length(tire));
  }
  void main() {
    mat2 rotation=mat2(tile.z,tile.w,-tile.w,tile.z);
    coord=tile.xy+rotation*position.xz;
    float dist=length(cameraPosition-vec3(coord.x,0.,coord.y));
    float size=1.-smoothstep(.62*pad.w,pad.w,dist);
    size*=smoothstep(pad.z,pad.z+.09,distance(coord,pad.xy));
    // Stop before the metal apron. The back ramp narrows at the posts.
    vec2 a=abs(coord);
    vec2 q=max(a-field.xy+field.z,0.);
    float strip=field.w+.25;
    float gap=field.z-length(q)-strip;
    if (a.x<${F.goal + 4}) gap=field.y-a.y-.03-strip*smoothstep(${F.goal},${F.goal + 4},a.x);
    size*=smoothstep(.0,.13,gap);
    float compression=max(wheels(rimA,coord),wheels(rimB,coord));
    compression=max(compression,1.-smoothstep(.2,.6,length(vec3(coord.x,0.,coord.y)-orb)));
    vec2 cut=vec2(cos(coord.x*.62+1.57),cos(coord.y*.54));
    vec2 offset=rotation*shape.xy+smoothstep(-.1,.1,cut)*position.y*.25-position.y*.125;
    float h=position.y*(1.-.94*compression);
    offset*=1.+compression*.7;
    vec3 transformed=vec3(coord.x+offset.x*size,h*size-.001,coord.y+offset.y*size);
    vec3 transformedNormal=normalMatrix*vec3(0.,1.,0.);
    fibre=vec3(abs(shape.z),shape.w,sign(shape.z));
    #include <project_vertex>
    // Compress the canopy toward its base along each screen
    // ray. Neighbouring blades retain depth ordering and the transparent
    // contact decals at y=.019 still sit over the tips.
    float hAbove = max(0.,transformed.y);
    gl_Position.z -= projectionMatrix[3][2] * (.85*hAbove) / max(.05,cameraPosition.y-.15*hAbove);
    #include <worldpos_vertex>
    #include <shadowmap_vertex>
  }`

export function turf(scene, floor, pads, rand) {
  const geo = tuftGeometry(rand)
  // Pad locations stay fixed as their cooldowns change. Only four or
  // nine tiles around a given pad can intersect its footprint.
  const exclusions = new Map()
  const key = (i, j) => i * 256 + j
  for (const p of pads) {
    const ix = Math.floor(p.x / tileSize),
      iz = Math.floor(p.z / tileSize)
    const limit = radius + (p.big ? 1.27 : 0.66) + 0.09
    for (let i = ix - 1; i <= ix + 1; i++) {
      for (let j = iz - 1; j <= iz + 1; j++) {
        const d = Math.hypot((i + 0.5) * tileSize - p.x, (j + 0.5) * tileSize - p.z)
        if (d < limit) exclusions.set(key(i, j), p)
      }
    }
  }
  const rimA = new T.Vector4(),
    rimB = new T.Vector4(),
    orb = new T.Vector3()
  const material = new T.ShaderMaterial({
    vertexShader,
    fragmentShader: floor.fragmentShader,
    lights: true,
    defines: { BLADES: 1 },
    side: T.DoubleSide,
    depthWrite: true,
    uniforms: {
      ...floor.uniforms,
      rimA: { value: rimA },
      rimB: { value: rimB },
      orb: { value: orb },
      field: { value: new T.Vector4(F.x, F.z, F.corner, F.curve) },
    },
  })
  const mesh = new T.Mesh(geo, material)
  mesh.name = 'Cut grass'
  // Draw over the pitch after opaque objects have filled the depth buffer.
  mesh.renderOrder = 2
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.visible = false
  scene.add(mesh)
  const heading = new T.Vector3()
  function track(target, car) {
    if (!car || car.demoTime > 0 || car.p.y > RIDE + 0.2) return target.set(1e4, 1e4, 1, 0)
    heading.set(0, 0, -1).applyQuaternion(car.q)
    target.set(car.p.x, car.p.z, heading.x, heading.z)
  }

  const frustum = new T.Frustum(),
    vp = new T.Matrix4(),
    bounds = new T.Sphere(new T.Vector3(), radius)
  const { tile, pad } = geo.attributes
  const rotations = [1, 0, -1, 0]
  return (camera, cars, ball) => {
    const eye = camera.position
    if (eye.y > reaches[0]) {
      mesh.visible = false
      geo.instanceCount = 0
      return
    }
    track(rimA, cars[0])
    track(rimB, cars[1])
    orb.copy(ball.p)
    orb.y = Math.max(0, orb.y - BALL) * 2
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const ix = Math.floor(eye.x / tileSize),
      iz = Math.floor(eye.z / tileSize)
    let n = 0
    for (let i = ix - extent; i <= ix + extent; i++) {
      const x = (i + 0.5) * tileSize
      if (Math.abs(x) > F.x - F.curve + radius) continue
      for (let j = iz - extent; j <= iz + extent; j++) {
        const z = (j + 0.5) * tileSize
        if (Math.abs(z) > F.z + radius) continue
        bounds.center.set(x, 0.04, z)
        if (!frustum.intersectsSphere(bounds)) continue
        const dx = Math.max(0, Math.abs(x - eye.x) - tileSize / 2 - 0.02)
        const dz = Math.max(0, Math.abs(z - eye.z) - tileSize / 2 - 0.02)
        const dist = Math.sqrt(dx * dx + dz * dz + eye.y * eye.y)
        if (dist > reaches[0]) continue
        // At this tile scale no two pickup bases can intersect one tile.
        const hub = exclusions.get(key(i, j))
        for (let l = 0; l < reaches.length && dist < reaches[l]; l++) {
          const angle = ((Math.imul(key(i, j), 0x9e3779b1) >>> 30) + l) & 3
          tile.setXYZW(n, x, z, rotations[angle], rotations[(angle + 3) & 3])
          pad.setXYZW(n, hub?.x ?? 1000, hub?.z ?? 1000, hub?.big ? 1.27 : 0.66, reaches[l])
          n++
        }
      }
    }
    mesh.visible = n > 0
    geo.instanceCount = n
    tile.needsUpdate = pad.needsUpdate = true
  }
}
