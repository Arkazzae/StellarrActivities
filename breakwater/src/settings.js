import { graphicsDefaults } from './graphics.js'

const storageKey = 'breakwater.settings'
const el = id => document.getElementById(id)
const defaults = { ...graphicsDefaults, weather:'clear', fps:false, sens:100, motion:true, sound:true }

// Keep the player's framing, weather and exposure when comparing quality.
// Derive the preset from the actual settings, including after a reload.
const { fov, exposure, ...high } = graphicsDefaults
const presets = {
  low: { ...high, scale:.75, taa:false, shadows:'off', reflections:'off', water:'low',
    fire:'low', particles:'low', ao:false, bloom:false, autoExposure:false, grain:false, vignette:false },
  medium: { ...high, scale:.9, shadows:'sun', reflections:'low', water:'medium',
    fire:'medium', particles:'medium', grain:false },
  high,
}

const hints = {
  preset:'Sets the rendering quality. Your field of view, exposure and weather stay the same.',
  scale:'Renders fewer pixels at lower settings. Use sharpening to bring back edge detail.',
  dynamic:'Adjusts resolution from 75% to 100% as the load on your device changes.',
  sharpen:'Sharpens edges when the picture is scaled up. Use a lower resolution or turn on dynamic resolution.',
  taa:'Combines recent frames to reduce flicker on distant edges and thin railings.',
  fps:'Shows the frame rate and frame time while you play.',
  weather:'Changes the light, sky and weather on this screen only.',
  shadows:'Choose which lights cast shadows. Sun only keeps shadows outdoors.',
  reflections:'Reflects nearby objects in glass and wet surfaces.',
  water:'Changes the detail of the water along the waterfront.',
  fire:'Adjusts flame detail and smoke density. Heat and fire spread stay the same.',
  particles:'Adjusts the number of visible particles. The same structures still break apart.',
  toneMapper:'Changes how bright skies, dark interiors and saturated colours look.',
  exposure:'Brightens or darkens the scene. Each extra stop doubles the light.',
  autoExposure:'Adapts to changes in light when you move between indoors and outdoors.',
  ao:'Darkens corners and creases where surfaces meet.',
  bloom:'Adds a soft glow to bright lights and flames.',
  focus:'Focuses on the object under the crosshair and blurs objects at other distances.',
  grain:'Adds a fine moving texture to the picture.',
  vignette:'Darkens the edges of the screen.',
  fov:'A wider angle shows more of the world and makes distant objects look smaller.',
  sens:'Controls how far the camera turns when you move the mouse.',
  motion:'Adds camera movement while walking and during impacts.',
  sound:'Mute or unmute the game. Press M to toggle sound while playing.',
  resetGraphics:'Restores the default graphics, weather and field of view. Keeps your mouse, sound and camera motion settings.',
}

export function bindSettings(apply) {
  const config = {...defaults}
  let saved
  try { saved = JSON.parse(localStorage.getItem(storageKey)) } catch { /* defaults in restricted embeds */ }
  for (const [id,initial] of Object.entries(defaults)) {
    const field = el(id)
    const value = saved?.[id]
    // Validate old preferences against the current controls, including
    // supported scale values and slider steps. Unknown keys never reach the renderer.
    if (typeof value === typeof initial) {
      if (field.type==='checkbox') config[id]=value
      else {
        field.value=value
        if (field.type==='range' ? field.valueAsNumber===value : field.selectedIndex>=0) config[id]=value
      }
    }
    field.oninput = () => {
      config[id] = field.type==='checkbox' ? field.checked :
        typeof initial==='number' ? Number(field.value) : field.value
      refresh()
    }
  }
  el('preset').oninput = () => {
    Object.assign(config,presets[el('preset').value])
    refresh()
  }
  el('resetGraphics').onclick = () => {
    Object.assign(config,graphicsDefaults,{weather:defaults.weather,fps:defaults.fps})
    refresh()
  }
  el('mute').onclick = () => {
    config.sound = !config.sound
    refresh()
  }

  function refresh() {
    const support = apply(config)
    for (const [id,value] of Object.entries(config)) {
      const field = el(id)
      if (field.type==='checkbox') field.checked = value
      else if (field.value !== String(value)) field.value = value
      if (field.type==='range') {
        const text = id==='exposure' ? (value>0?'+':'')+value.toFixed(1)+' EV' :
          value+(id==='fov'?'°':'%')
        el(id+'Value').textContent = text
        field.setAttribute('aria-valuetext',text)
      }
    }
    for (const [id,available] of Object.entries(support ?? {})) {
      el(id).closest('label').hidden = !available
    }
    el('preset').value = Object.keys(presets).find(preset =>
      Object.entries(presets[preset]).every(([id,value])=>config[id]===value)) ?? 'custom'
    el('scale').disabled = el('scale').hidden = config.dynamic
    el('autoScale').hidden = !config.dynamic
    el('sharpen').disabled = !config.dynamic && config.scale===1
    el('frameMeter').hidden = !config.fps
    try { localStorage.setItem(storageKey,JSON.stringify(config)) } catch { /* session only */ }
  }

  const options = el('options')
  function hint(event) {
    const field = event.target.closest('label')?.querySelector('input,select') ?? event.target.closest('button')
    if (field) el('settingHint').textContent = hints[field.id] ?? 'Changes apply immediately.'
  }
  options.addEventListener('focusin',hint)
  options.addEventListener('pointerover',hint)
  const button = el('previewGraphics')
  const preview = show => el('menu').classList.toggle('preview',show)
  button.onpointerdown = event => {
    if (event.button!==0) return
    button.setPointerCapture(event.pointerId)
    preview(true)
  }
  button.onlostpointercapture = () => preview(false)
  const previewKey = e => e.code==='KeyH' || (e.target===button && ['Space','Enter'].includes(e.code))
  document.addEventListener('keydown',e=>{
    if (options.hidden || e.metaKey || e.ctrlKey || e.altKey) return
    // Holding H with a select focused must not change its value to High.
    const show = previewKey(e)
    if (show) e.preventDefault()
    if (!e.repeat) preview(show)
  })
  document.addEventListener('keyup',e=>{ if (previewKey(e)) preview(false) })
  window.addEventListener('blur',()=>preview(false))

  refresh()
  return {config,refresh}
}
