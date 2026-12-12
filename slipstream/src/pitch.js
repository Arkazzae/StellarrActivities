import * as T from 'three'
import { turf } from './turf.js'
import { FIELD as F } from './game.js'
import { random, texture, repeat, TAU, plane } from './art.js'
export { pads } from './pickups.js'

function fieldPaint() {
  // All markings use playing-field coordinates, including the goal mouth.
  return texture(3072, 4096, (c, width, height) => {
    c.translate(width / 2, height / 2)
    c.scale(width / (2 * F.x), height / (2 * F.z))
    c.lineJoin = 'round'
    const path = (points, color, lineWidth = 0) => {
      c.beginPath()
      for (const [x, z] of points) c.lineTo(x, z)
      if (!lineWidth) {
        c.fillStyle = color
        c.fill()
      } else {
        c.strokeStyle = color
        c.lineWidth = lineWidth
        c.stroke()
      }
    }
    const arc = (r, color, stroke, z = 0, start = 0, end = TAU) => {
      c.beginPath()
      c.arc(0, z, r, start, end)
      c.strokeStyle = color
      c.lineWidth = stroke
      c.stroke()
    }
    const ice = '#d4edee'
    for (const s of [-1, 1]) {
      c.save()
      c.scale(1, s)
      const blue = s === 1
      const team = blue ? '#0c6dff' : '#fe6915',
        accent = blue ? '#49bcff' : '#ffc277',
        dark = blue ? '#104397' : '#ae3909'
      const x = F.x,
        z = F.z
      const line = z - 16
      const box = [
        [-38, z],
        [-23, line],
        [23, line],
        [38, z],
      ]
      path(box, blue ? '#0a378160' : '#d2531670')
      c.save()
      c.clip()
      // Converging inlays point towards the goal, leaving the central lane clear.
      for (const sign of [-1, 1]) {
        c.save()
        c.scale(sign, 1)
        for (let i = 0; i < 11; i++) {
          const base = 1 + i * 3.86
          path(
            [
              [base, line - 1],
              [base + 2.35, line - 1],
              [base + 10, z + 1],
              [base + 7.65, z + 1],
            ],
            team,
          )
          path(
            [
              [base, line - 1],
              [base + 7.65, z + 1],
            ],
            accent,
            0.085,
          )
        }
        c.restore()
      }
      c.restore()
      path(box, ice, 0.165)
      arc(18.8, ice, 0.175, line + 11.5, Math.PI * 1.21, Math.PI * 1.79)
      arc(18.25, team, 0.092, line + 11.5, Math.PI * 1.22, Math.PI * 1.78)
      // Center circle and calibration dashes.
      arc(13.45, team, 0.39, 0, 0, Math.PI)
      arc(13.04, ice, 0.175, 0, 0, Math.PI)
      arc(4.5, team, 0.29, 0, 0, Math.PI)
      arc(4.17, ice, 0.139, 0, 0, Math.PI)
      for (let i = 0; i < 36; i++)
        arc(
          14.12,
          i % 3 ? accent : ice,
          i % 3 ? 0.102 : 0.24,
          0,
          (i * Math.PI) / 36,
          ((i + 0.62) * Math.PI) / 36,
        )
      path(
        [
          [-x, 0],
          [x, 0],
        ],
        ice,
        0.246,
      )
      for (let side of [-1, 1]) {
        c.save()
        c.scale(side, 1)
        const edge = x - 6.7
        const stripe = [
          [edge, 0.5],
          [edge, z - 17],
          [x - 17, z - 6.7],
          [31, z - 6.7],
        ]
        path(stripe, ice, 0.18)
        path(
          [
            [edge + 1, 0],
            [edge + 1, z - 16.5],
            [x - 16.5, z - 5.7],
            [31, z - 5.7],
          ],
          team,
          0.68,
        )
        path(
          [
            [edge + 2, 0],
            [edge + 2, z - 16],
            [x - 16, z - 4.7],
            [31, z - 4.7],
          ],
          dark,
          1.3,
        )
        for (let i = 0; i < 10; i++) {
          const a = 3 + i * 5.2
          path(
            [
              [edge - 2.1, a],
              [edge - 0.8, a + 1.3],
              [edge - 0.8, a + 2.2],
              [edge - 2.1, a + 0.9],
            ],
            team,
          )
        }
        // Outside routes and team-colour cuts by the kickoff line.
        path(
          [
            [14, 1],
            [29, 1],
            [edge, 22],
            [edge, 25],
            [28, 2.4],
            [14, 2.4],
          ],
          dark,
        )
        path(
          [
            [14, 1],
            [29, 1],
            [edge, 22],
          ],
          team,
          0.186,
        )
        path(
          [
            [11, 17],
            [23, 17],
            [edge, 45],
            [edge, 49],
            [22, 20],
            [14, 20],
          ],
          team,
        )
        path(
          [
            [12.5, 17.4],
            [22.8, 17.4],
            [edge, 45.55],
          ],
          accent,
          0.124,
        )
        path(
          [
            [16, 21],
            [21.5, 21],
            [43, 42.5],
            [41.8, 42.5],
            [21, 21.8],
            [16.8, 21.8],
          ],
          dark,
        )
        path(
          [
            [3.7, 51.25],
            [5.3, 52.85],
            [15.4, 52.85],
            [19.9, 48.35],
            [23, 48.35],
            [16.95, 54.4],
            [6.8, 54.4],
          ],
          team,
        )
        path(
          [
            [4, 51.84],
            [5.4, 53.27],
            [15.96, 53.27],
            [20.7, 48.53],
          ],
          accent,
          0.097,
        )
        path(
          [
            [3, 52.6],
            [4.05, 53.65],
            [3.6, 53.65],
            [2.75, 52.8],
          ],
          ice,
        )
        path(
          [
            [2.58, 53.32],
            [3.28, 54.02],
            [2.86, 54.02],
            [2.36, 53.52],
          ],
          ice,
        )
        for (let i = 0; i < 4; i++) {
          const a = 7 + i * 1.7
          path(
            [
              [a, 43],
              [a + 1, 43],
              [a + 4.4, 38.7],
              [a + 3.4, 38.7],
            ],
            team,
          )
        }
        path(
          [
            [0.75, 33.6],
            [14, 33.6],
            [20, 27.6],
          ],
          ice,
          0.15,
        )
        path(
          [
            [0.75, 34.35],
            [14.5, 34.35],
            [20.4, 28.45],
          ],
          team,
          0.365,
        )
        c.restore()
      }
      c.restore()
    }
    arc(2, ice, 0.135)
  })
}

export function pitch(scene, pads) {
  const rand = random(72)
  const grass = repeat(
    texture(512, 512, (c, w, h) => {
      c.fillStyle = '#777'
      c.fillRect(0, 0, w, h)
      // Mipmapped blades and tuft clusters, combined at three different scales.
      for (let i = 0; i < 52000; i++) {
        const x = rand() * w,
          y = rand() * h
        const lum = rand() * 160 + 40
        for (let j = 0; j < 3; j++) {
          const n = Math.floor(lum + rand() * 55 - 22)
          c.strokeStyle = 'rgba(' + n + ',' + n + ',' + n + ',.79)'
          c.lineWidth = 0.85 + rand() * 1.1
          c.beginPath()
          c.moveTo(x + j * 1.25, y)
          c.lineTo(x + j * 2.35 + rand() * 1.68 - 2, y - rand() * 5 - 1.6)
          c.stroke()
        }
      }
    }),
    1,
    1,
  )
  grass.colorSpace = T.NoColorSpace
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    painted: { value: fieldPaint() },
    grass: { value: grass },
    extents: { value: new T.Vector2(F.x, F.z) },
    flame: { value: new T.Vector4() },
    headlights: { value: new T.Vector4() },
  }
  const mat = new T.ShaderMaterial({
    uniforms,
    lights: true,
    vertexShader: `
      #include <common>
      #include <shadowmap_pars_vertex>
      varying vec2 coord;
      void main(){
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        #include <worldpos_vertex>
        #include <shadowmap_vertex>
        coord=(modelMatrix*vec4(position,1.)).xz;
      }`,
    fragmentShader: `
      #include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      varying vec2 coord;
      uniform sampler2D painted;
      uniform sampler2D grass;
      uniform vec2 extents;
      uniform vec4 flame;
      uniform vec4 headlights;
      #ifdef BLADES
        centroid varying vec3 fibre;
      #endif
      void main(){
        vec2 p=coord, a=abs(p), edge=extents-a;
        vec4 ink=texture2D(painted,p/vec2(extents.x,-extents.y)*.5+.5);
        vec3 view=cameraPosition-vec3(p.x,0.,p.y);
        float dist=length(view);
        float blades=texture2D(grass,p/4.7).r;
        float grain=texture2D(grass,p/16.).r;
        float tuft=texture2D(grass,p/53.).r;
        float patchNoise=texture2D(grass,p/310.).r;
        float pattern=.95+.98*(blades-.52)+.56*(grain-.52)+.21*(tuft-.52)+.21*(patchNoise-.5);
        // Stripes follow the mower direction. Soft pools are cast by the roof lamps.
        float cutX=smoothstep(-.05,.05,cos(p.x*.62+1.57));
        float cutZ=smoothstep(-.05,.05,cos(p.y*.54));
        float mow=.66+.29*cutX+.36*cutZ;
        vec2 q=vec2(p.x+p.y*.23,p.y-p.x*.18);
        float beam=.5+.5*cos(q.x*.142)*cos(q.y*.152);
        float pool=pow(beam,3.);
        float border=smoothstep(2.,21.,min(edge.x,edge.y));
        float aisle=1.-smoothstep(17.,48.,a.x);
        float roof=.7+.3*border-.12*(1.-aisle)*smoothstep(.72,.99,cos(p.y*.39+.4*p.x));
        float roughness=smoothstep(.48,.8,tuft*.5+patchNoise*.5);
        float goalWear=1.-smoothstep(3.,16.,length(vec2(a.x,edge.y*1.35)));
        float wear=(.17+.54*goalWear)*roughness;
        vec3 turf=mix(vec3(.008,.102,.049),vec3(.089,.302,.044),.16+.39*beam+.18*tuft+.13*cutX);
        turf=mix(turf,vec3(.18,.219,.06),wear);
        turf*=mow;
        float halfMix=smoothstep(-16.,16.,p.y);
        vec3 home=mix(vec3(.096,.019,.002),vec3(.002,.026,.13),halfMix);
        turf+=home*(.09+.18*(1.-border));
        vec3 col=mix(turf,ink.rgb*.81,ink.a);
        // Fine, view-dependent glints in the fibres under the banks of floodlights.
        float sheen=pow(max(0.,1.-view.y/dist),4.);
        col=col*(.92+.48*pool)+.065*vec3(.55,.79,1.)*sheen*(.15+.81*pool)*grain;
        col*=pattern*roof;
        #ifdef BLADES
          float tip=clamp(fibre.y,0.,1.);
          float tint=fibre.x;
          vec3 leaf=mix(vec3(.25,.42,.45),vec3(1.41,1.49,1.26),tip);
          leaf*=.59+.76*tint;
          float ridge=max(0.,1.-abs(fibre.z));
          leaf*=.99+.19*fibre.z+.24*pow(ridge,10.);
          vec3 albedo=col*leaf+vec3(.148,.193,.032)*tip*tip*(.53+tint)*roof;
          col=mix(albedo,col*(.86+.25*tint+.13*tip),ink.a);
        #endif
        float shade=getShadowMask();
        col*=mix(vec3(.22,.25,.39),vec3(1.),shade);
        col+=home*exp(-.34*(edge.y-3.))*.17;
        col+=vec3(.018,.035,.086)*smoothstep(28.,144.,dist);
        vec2 dp=p-flame.xy;
        float heat=exp(-dot(dp,dp)*2.1)*flame.z;
        col+=heat*mix(vec3(.7,.014,.006),vec3(1.,.254,.012),flame.w)*pattern;
        vec2 hi=p-headlights.xy;
        float x=dot(hi,headlights.zw);
        float z=dot(hi,vec2(headlights.w,-headlights.z));
        col+=.048*vec3(.52,.81,1.)*exp(-x*x*.41-z*z*.83)*pattern*flame.z;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
  })
  const field = plane(scene, mat, F.x * 2, F.z * 2)
  field.rotation.x = -Math.PI / 2
  field.receiveShadow = true
  const ahead = new T.Vector3()
  const updateBlades = turf(scene, mat, pads, random(477))
  return (camera, cars, ball) => {
    updateBlades(camera, cars, ball)
    const car = cars[0]
    if (car.demoTime > 0) {
      uniforms.flame.value.z = 0
      return
    }
    ahead.set(0, 0, -1).applyQuaternion(car.q)
    const power = car.boosting ? 0.82 : car.throttle < 0 ? 0.42 : 0.125
    uniforms.flame.value.set(
      car.p.x - ahead.x * 1.37,
      car.p.z - ahead.z * 1.37,
      power * Math.exp(-Math.max(0, car.p.y - 0.32) * 3.2),
      car.boosting ? 1 : 0,
    )
    uniforms.headlights.value.set(car.p.x + ahead.x * 2.25, car.p.z + ahead.z * 2.25, ahead.x, ahead.z)
  }
}
