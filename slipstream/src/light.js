import * as T from 'three'

// Downsample before blurring. Four small targets provide narrow halos on LEDs
// and a wider bloom around the brightest panels without blurring the pitch.
export function lighting(renderer, scene, camera, profile) {
  const size = new T.Vector2()
  const quadScene = new T.Scene()
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2))
  quadScene.add(quad)
  // Keep the radiance of the lamps and the reflected sky until the last
  // pass. Some WebGL 2 drivers only offer MSAA for the 8-bit format.
  const gl = renderer.getContext()
  const hdr =
    renderer.extensions.has('EXT_color_buffer_float') &&
    gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES).includes(4)
  const target = new T.WebGLRenderTarget(1, 1)
  const levels = Array.from({ length: 4 }, () => new T.WebGLRenderTarget(1, 1, { depthBuffer: false }))
  const vertexShader = `
    varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`
  const blur = new T.ShaderMaterial({
    uniforms: { tex: { value: null }, stepSize: { value: new T.Vector2() }, cut: { value: false } },
    vertexShader,
    fragmentShader: `
    varying vec2 coord;
    uniform vec2 stepSize;
    uniform sampler2D tex;
    uniform bool cut;
    vec3 tap(vec2 p){
      vec3 c=texture2D(tex,coord+stepSize*p).rgb;
      float energy=max(max(c.r,c.g),c.b)*.6+dot(c,vec3(.11,.24,.05));
      return cut ? min(c,vec3(1.))*smoothstep(.66,1.08,energy) : c;
    }
    void main(){
      vec3 c=tap(vec2(0.))*4.;
      c+=tap(vec2(1.,1.))+tap(vec2(-1.,1.))+tap(vec2(-1.,-1.))+tap(vec2(1.,-1.));
      gl_FragColor=vec4(c*.125,1.);
    }`,
  })
  const finish = new T.ShaderMaterial({
    uniforms: {
      tex: { value: target.texture },
      soft: { value: levels[1].texture },
      mid: { value: levels[2].texture },
      wide: { value: levels[3].texture },
      rush: { value: 0 },
    },
    vertexShader,
    fragmentShader: `
      varying vec2 coord;
      uniform sampler2D tex,soft,mid,wide;
      uniform float rush;
      void main(){
        vec2 r=coord-.5;
        float falloff=smoothstep(.06,.48,dot(r,r));
        vec3 col=texture2D(tex,coord).rgb;
        if(rush>.01){
          vec2 off=r*falloff*rush*.015;
          vec3 blur=texture2D(tex,coord-off).rgb+texture2D(tex,coord-off*2.).rgb+texture2D(tex,coord-off*3.).rgb;
          col=mix(col,blur/3.,falloff*.64*rush);
        }
        vec3 bloom=.19*texture2D(soft,coord).rgb+.26*texture2D(mid,coord).rgb+.34*texture2D(wide,coord).rgb;
        col=pow(max(col,vec3(0.)),vec3(1.085))*(1.034-.18*falloff)+bloom;
        // A soft shoulder preserves the profile of a white lamp against
        // a bright metallic edge. Midtones and the sky stay saturated.
        vec3 excess=max(col-.64,vec3(0.));
        col=min(col,vec3(.64))+.36*excess/(excess+.36);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
        gl_FragColor.rgb+=(noise-.5)/255.;
      }`,
  })
  return (speed, world = scene, eye = camera) => {
    renderer.getDrawingBufferSize(size)
    const type = hdr && !profile.lowPower ? T.HalfFloatType : T.UnsignedByteType
    const samples = profile.lowPower ? 0 : 4
    if (target.texture.type !== type || target.samples !== samples) {
      target.dispose()
      target.texture.type = type
      target.samples = samples
    }
    if (target.width !== size.x || target.height !== size.y) {
      target.setSize(size.x, size.y)
      levels.forEach((l, i) => l.setSize(Math.ceil(size.x / 2 ** (i + 1)), Math.ceil(size.y / 2 ** (i + 1))))
    }
    renderer.setRenderTarget(target)
    renderer.render(world, eye)
    let prev = target
    quad.material = blur
    for (const level of levels) {
      blur.uniforms.cut.value = prev === target
      blur.uniforms.tex.value = prev.texture
      blur.uniforms.stepSize.value.set(1.25 / prev.width, 1.25 / prev.height)
      renderer.setRenderTarget(level)
      renderer.render(quadScene, ortho)
      prev = level
    }
    finish.uniforms.rush.value = speed
    quad.material = finish
    renderer.setRenderTarget(null)
    renderer.render(quadScene, ortho)
  }
}
