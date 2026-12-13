import './viewer.css'
import traces from './traces.json'
import { probes, compare } from './probes.js'
import { createScene } from './scene.js'
import { STEP } from '../src/field.js'
const $ = (q) => document.querySelector(q)
let render
const range = $('#frame')
const panel = [...document.querySelectorAll('output')]
const units = { d: ' cm', a: '°', s: ' km/h' }
let name,
  tracks,
  index = 0,
  key = 'd',
  rate = 0.25,
  playing = true,
  last = performance.now(),
  cursor = 0
function number(n, places = 2) {
  return n.toFixed(places).replace('.', ',')
}
function format(v) {
  return (v > 0 && v < 0.005 ? '&lt; 0,01' : number(v)) + units[key]
}
function select(button) {
  for (const item of button.parentNode.children) item.setAttribute('aria-pressed', String(item === button))
}
function plot() {
  const values = tracks.slice(1).map((rows) => rows.map((r) => r[key]))
  const max = Math.max(0.001, ...values.flat())
  values.forEach((series, j) => {
    const selector = '.v' + (7 + j)
    $('#plot ' + selector).setAttribute(
      'd',
      series
        .map((n, i) => (i ? 'L' : 'M') + (i * 1000) / (series.length - 1) + ',' + (100 - (98 * n) / max))
        .join(' '),
    )
    const peak = $('#peaks ' + selector)
    const value = Math.max(...series)
    const tick = series.indexOf(value)
    peak.innerHTML = (j ? 'Teraz' : 'V7') + ' &nbsp; ' + format(value)
    peak.title = 'Przejdź do kroku ' + (tick + 1)
    peak.onclick = () => seek(tick)
  })
}
function draw() {
  render?.(name, tracks, index)
  range.value = index + 1
  $('time').textContent = number((index + 1) * STEP, 3) + ' / ' + number(range.max * STEP, 3) + ' s'
  $('#plot i').style.left = (index / (range.max - 1)) * 100 + '%'
  panel.forEach((out, j) => {
    const row = tracks[j][index]
    out.innerHTML =
      (j ? format(row[key]) : 'Krok ' + (index + 1)) + '<span>' + number(row.v * 0.036, 1) + ' km/h</span>'
  })
}
function choose(id, button) {
  name = id
  select(button)
  tracks = compare(id, traces[id])
  $('[data-key="d"]').textContent = name === 'nose' ? 'Pozycja piłki' : 'Pozycja auta'
  range.max = probes[id].steps
  cursor = index = 0
  plot()
  draw()
}
function run(on) {
  playing = on
  $('#play').setAttribute('aria-label', on ? 'Pauza' : 'Odtwórz')
  $('#play path').setAttribute('d', on ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M6 3l14 9-14 9z')
  last = performance.now()
}
function seek(i) {
  run(false)
  cursor = index = Math.min(+range.max - 1, Math.max(0, i))
  draw()
}
for (const [id, probe] of Object.entries(probes)) {
  const button = document.createElement('button')
  button.textContent = probe.label
  button.onclick = () => choose(id, button)
  $('nav').append(button)
}
for (const b of document.querySelectorAll('#metrics button'))
  b.onclick = () => {
    key = b.dataset.key
    select(b)
    plot()
    draw()
  }
for (const b of document.querySelectorAll('#speeds button'))
  b.onclick = () => {
    rate = Number(b.dataset.rate)
    select(b)
  }
$('#play').onclick = () => run(!playing)
$('#prev').onclick = () => seek(index - 1)
$('#next').onclick = () => seek(index + 1)
range.oninput = () => seek(+range.value - 1)
$('#plot').onclick = (event) => {
  const box = event.currentTarget.getBoundingClientRect()
  seek(Math.round(((event.clientX - box.left) * (range.max - 1)) / box.width))
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) run(!playing)
  } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
    e.preventDefault()
    seek(index + (e.code === 'ArrowRight' ? 1 : -1))
  }
})
function loop(now) {
  if (playing) {
    cursor += (Math.min(0.1, Math.max(0, (now - last) / 1000)) * rate) / STEP
    if (cursor >= +range.max + (rate * 0.48) / STEP) cursor = 0
    const next = Math.min(+range.max - 1, Math.floor(cursor))
    if (next !== index) {
      index = next
      draw()
    }
  }
  last = now
  requestAnimationFrame(loop)
}

choose('launch', $('nav button'))
createScene($('#scene'))
  .then((ready) => {
    render = ready
    new ResizeObserver(draw).observe($('#views'))
    last = performance.now()
    requestAnimationFrame(loop)
  })
  .catch((error) => {
    console.error(error)
    $('#views').textContent =
      'Nie udało się uruchomić widoku 3D. Sprawdź obsługę WebGPU lub WebGL 2 w przeglądarce.'
  })
