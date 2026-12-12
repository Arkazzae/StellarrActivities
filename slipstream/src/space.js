import * as T from 'three'
import { TAU, random, mesh, group, glow } from './art.js'
import { port } from './orbit.js'

function shader(uniforms, fragment, opts = {}) {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 local;
      void main(){
        local=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 local;
      uniform sampler2D atlas;
      uniform float time;
      void main(){
        ${fragment}
        #include <colorspace_fragment>
      }`,
    ...opts,
  })
}
export function cosmos(scene, atlas) {
  atlas.colorSpace = T.SRGBColorSpace
  const rand = random(587)
  const u = { atlas: { value: atlas }, time: { value: 0 } }
  // Only the nebula is at infinity. Celestial bodies have their own transforms,
  // depth, lighting, and geometry. Project the atlas onto their visible hemispheres.
  const space = group(scene)
  mesh(
    space,
    new T.SphereGeometry(1600, 64, 48),
    shader(
      u,
      `
    vec3 d=normalize(local);
    float phi=atan(d.x,-d.z);
    float alt=asin(d.y);
    float h=abs(fract(phi*.4775+.047*alt+.26)*2.-1.);
    float y=.05+.9*abs(fract(alt*1.52+.08*sin(phi*2.)-.19)*2.-1.);
    vec3 cloud=texture2D(atlas,vec2(.046+.38*h,.575+.413*y)).rgb;
    float horizon=exp(-abs(alt)*4.);
    vec3 haze=mix(vec3(.038,.02,.15),vec3(.024,.14,.38),smoothstep(-.8,.85,sin(phi*3.)));
    vec3 cols=vec3(.0015,.004,.023)+cloud*vec3(.48,.62,1.15)+haze*horizon;
    gl_FragColor=vec4(cols,1.);`,
      { side: T.BackSide, depthWrite: false },
    ),
  ).renderOrder = -10
  const stars = []
  for (let i = 0; i < 3200; i++) {
    const a = rand() * TAU,
      r = rand() * 1.25,
      b = Math.cos(r) * 1350
    stars.push(Math.sin(a) * b, Math.sin(r) * 1350, Math.cos(a) * b)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(stars, 3))
  space.add(
    new T.Points(
      geo,
      new T.PointsMaterial({
        color: 0xc2e7ff,
        size: 3.1,
        opacity: 0.75,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    ),
  )
  const world = group(space, 284, 165, -685)
  world.lookAt(0, 0, 0)
  mesh(
    world,
    new T.SphereGeometry(198, 128, 80),
    shader(
      u,
      `
    vec3 n=normalize(local);
    float x=n.x+.042*n.z*sin(time*.022);
    vec2 uv=vec2(.624,.367)+vec2(.167*x, .501*n.y);
    vec3 col=texture2D(atlas,uv).rgb;
    float sun=max(0.,dot(n,normalize(vec3(-.72,.6,.21))));
    float rim=pow(1.-max(n.z,0.),3.);
    col*=.72+sun*.34;
    col+=vec3(.045,.31,.89)*rim*(.28+sun);
    col+=vec3(.015,.017,.087);
    gl_FragColor=vec4(col,1.);`,
    ),
  )
  const orbital = group(world)
  orbital.rotation.z = 0.48
  orbital.rotation.x = 1.51
  mesh(
    orbital,
    new T.RingGeometry(219, 420, 256, 2),
    shader(
      u,
      `
    float t=(length(local.xy)-219.)/201.;
    float dust=sin(t*220.)*.14+sin(t*92.)*.27+sin(t*550.)*.04+.53;
    float stripe=smoothstep(.04,.1,t)*(1.-smoothstep(.62,1.,t));
    stripe*=1.-.91*smoothstep(.38,.39,t)*(1.-smoothstep(.405,.41,t));
    gl_FragColor=vec4(mix(vec3(.12,.48,1.),vec3(.89,.7,1.),t),stripe*(.12+dust*.31));`,
      { side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending },
    ),
  )
  glow(world, 0x4589ff, 0, 0, -36, 780, 780, 0.64)
  glow(world, 0xff784d, -140, 140, 0, 240, 240, 0.72)
  const moon = group(space, -184, 161, -381)
  moon.lookAt(0, 0, 0)
  mesh(
    moon,
    new T.SphereGeometry(33, 72, 48),
    shader(
      u,
      `
    vec3 n=normalize(local);
    vec3 c=texture2D(atlas,vec2(.2985,.493)+vec2(.0169,.0505)*n.xy).rgb;
    gl_FragColor=vec4(c*.95+vec3(.021,.017,.07)+pow(1.-max(0.,n.z),4.)*vec3(.26,.26,.56),1.);`,
    ),
  )
  glow(moon, 0xac7bff, 0, 0, -6, 139, 139, 0.55)
  const sun = glow(space, 0xffdcb7, -125, 107, -453, 145, 145, 0.7)
  glow(space, 0xffcca2, -125, 107, -453, 198, 2.1, 1)
  glow(space, 0xfffaff, -125, 107, -453, 22, 22, 1)
  const second = group(space, -330, 357, 730)
  second.lookAt(0, 0, 0)
  mesh(
    second,
    new T.SphereGeometry(261, 96, 64),
    shader(
      u,
      `
    vec3 n=normalize(local);
    float r=dot(n,normalize(vec3(.67,.6,-.12)));
    float band=.42+.17*sin(n.y*110.+sin(n.x*14.+time*.02)*.7)+.21*sin(n.y*34.+sin(n.x*5.))+.065*sin(n.y*433.);
    vec3 c=mix(vec3(.31,.076,.24),vec3(1.,.51,.22),band);
    c=c*max(.0,r)*1.8+vec3(.016,.01,.067)+band*.023+pow(1.-max(0.,n.z),4.)*vec3(1.,.34,.12)*max(0.,r+.35);
    gl_FragColor=vec4(c,1.);`,
    ),
  )
  glow(second, 0xff8055, 0, 0, -30, 1120, 1120, 0.62)
  const movePort = port(scene, u.time, rand)
  return (t) => {
    u.time.value = t
    sun.material.opacity = 0.85 + Math.sin(t * 1.4) * 0.06
    movePort(t)
  }
}
