// Keep menu defaults and the first rendered frame in agreement. The engine
// tier fixes the maximum resources allocated for the life of the scene.
export const graphicsDefaults = Object.freeze({
  fov:68, scale:1, focus:false, taa:true, dynamic:false, sharpen:50,
  shadows:'high', ao:true, reflections:'high', horizon:'high', particles:'high', water:'high',
  bloom:true, autoExposure:true, exposure:0, grain:true, vignette:true, toneMapper:'aces',
})

export function graphicsSupport({caps,knobs}) {
  // WebGL 2 without a floating-point colour target still supports manual
  // exposure and upscaling. Dynamic resolution can use the frame timer.
  const hdr = caps.viewTargetMaxSize !== 0
  return {
    taa:caps.taa, focus:hdr && knobs.depthOfField, dynamic:true,
    bloom:hdr && knobs.bloomMips>0, autoExposure:hdr,
  }
}

export function configureLens(engine,camera,settings,support) {
  camera.fovY = settings.fov*Math.PI/180
  Object.assign(engine.post,{
    renderScale:settings.scale, dynamicResolution:settings.dynamic, sharpen:settings.sharpen/100,
    taa:settings.taa && support.taa, taaBlend:.25,
    depthOfField:settings.focus && support.focus, aperture:.006, maxBlur:.003,
    toneMapper:settings.toneMapper, bloom:settings.bloom && support.bloom ? .083 : 0, bloomRadius:.88,
    vignette:settings.vignette ? .28 : 0, grain:settings.grain ? .021 : 0,
    autoExposure:settings.autoExposure && support.autoExposure,
    autoExposureMin:-.22, autoExposureMax:.6, exposureCompensation:.35,
    adaptBrighter:1.55, adaptDarker:2.1,
  })
  // Bias the final scene exposure, so the slider still works when the
  // automatic meter is disabled or has already reached its upper bound.
  return 1.15 * 2**settings.exposure
}

// The ground, glass and wall hooks each fill Zorza's 12-float parameter
// block. Share one integer-valued float for the three per-scene switches.
export function lightingCode(weather,{reflections,ao}) {
  const sky = weather==='dusk' ? 1 : weather==='rain' ? 2 : 0
  const rays = reflections==='high' ? 2 : reflections==='low' ? 1 : 0
  return sky + rays*4 + (ao ? 16 : 0)
}

export const particleDensity = {low:.32,medium:.62,high:1}
export const horizonRange = {low:0,medium:44,high:84}
export const waterDetail = {low:0,medium:1,high:2}
