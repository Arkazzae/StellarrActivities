import './menu.css'
import { bodies, colors, drills, finishes, games, levels, paints } from './profile.js'

const icons = {
  duel: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-2q0-4 7-4t7 4v2zm15-16a3.5 3.5 0 1 1 0 7m1 3q6 0 6 4v2h-4',
  play: 'M6 3.8 20 12 6 20.2Z',
  car: 'M3 11 5.5 5h13l2.5 6 1 1v6h-3v-2H5v2H2v-6Zm0 0h18M5 13.5h2m10 0h2M4.5 9 2 8.5M19.5 9l2.5-.5',
  ball: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7l4.8 3.6-1.9 5.4H9l-1.8-5.4ZM12 7V2m4.8 8.6 4.7-1.8M15 16l3 4m-9-4-3 4m1.2-9.4L2.5 9',
  trophy: 'M6 3h12v5c0 5-2 7-6 7s-6-2-6-7ZM6 5H2c0 5 2 6 5 6m11-6h4c0 5-2 6-5 6m-5 4v5m-5 1h10',
  aim: 'M2 12h5m10 0h5M12 2v5m0 10v5m8-10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  gear: 'M4 6h4m4 0h8M4 12h9m4 0h3M4 18h3m4 0h9M8 4h4v4H8zm5 6h4v4h-4zM7 16h4v4H7z',
  next: 'm9 5 7 7-7 7',
  back: 'm15 5-7 7 7 7',
  bolt: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  checked: 'm4 12 5 5L20 6',
  sound: 'M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
  muted: 'M3 9h4l5-4v14l-5-4H3ZM16 9l6 6m-6 0 6-6',
  expand: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  shrink: 'M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6',
  keys: 'M2 5h20v14H2zm3 4h.3M9 9h.3M13 9h.3M17 9h.3M5 12h.3M9 12h.3m3.7 0h.3m3.7 0h.3M8 15h8',
  orbit: 'M19 11a7 7 0 1 1-14 2 7 7 0 1 1 14-2ZM5 11c-8 7-3 10 8 4S26 4 18 7',
}
const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
const $ = (q) => document.querySelector(q)
const rows = [
  ['modes', 'Graj', 'play'],
  ['garage', 'Garaż', 'car'],
  ['drills', 'Trening', 'aim'],
  ['career', 'Kariera', 'trophy'],
  ['settings', 'Ustawienia', 'gear'],
]
const heading = (name) =>
  '<div class="page-heading"><button data-page="home" aria-label="Wstecz">' +
  icon('back') +
  '</button><h2>' +
  name +
  '</h2></div>'
const primary = (label, action) =>
  '<button class="launch" id="' + action + '">' + label + icon('next') + '</button>'
const modeRow = (id, [title, description, symbol], attribute) =>
  '<button class="mode-btn" data-' +
  attribute +
  '="' +
  id +
  '">' +
  icon(symbol) +
  '<span><strong>' +
  title +
  '</strong>' +
  description +
  '</span>' +
  icon('next') +
  '</button>'
const options = (values, prop, preview = () => '', cls = '') =>
  '<div class="select-list ' +
  cls +
  '">' +
  Object.entries(values)
    .map(
      ([id, label]) =>
        '<button data-prop="' + prop + '" data-value="' + id + '">' + preview(id) + label + '</button>',
    )
    .join('') +
  '</div>'
const label = (s, id = '') =>
  '<div class="section-title">' + s + (id ? '<b id="' + id + '"></b>' : '') + '</div>'
const shapes = {
  pulsar: 'M5 22l6-6 19-4 9-6h23l12 6 16-2v5l-4 2 3 10h-6a10 10 0 0 0-20 0H35a10 10 0 0 0-20 0H6Z',
  vector: 'M3 26l4-7 23-5 17-7h14l15 5 16-4-2 5-6 2 6 3-4 8h-4a9 9 0 0 0-18 0H33a9 9 0 0 0-18 0Z',
  atlas: 'M4 17l5-6 21-1 7-8h32l5 8h13l3 12-6 2a11 11 0 0 0-22 0H36a11 11 0 0 0-22 0H5Z',
}
const silhouette = (id) =>
  '<svg class="shape" viewBox="0 0 96 36"><path d="' +
  shapes[id] +
  '"/><circle cx="25" cy="26" r="7"/><circle cx="73" cy="26" r="7"/></svg>'
const switches = {
  ballCam: 'Kamera piłki',
  replays: 'Powtórki goli',
  lowPower: 'Tryb wydajności',
  still: 'Ogranicz ruch w menu',
}
const channels = {
  masterVolume: 'Ogólna',
  engineVolume: 'Silnik',
  effectsVolume: 'Efekty',
  crowdVolume: 'Trybuny',
}
const setting = (key, title) =>
  '<button class="setting" data-setting="' + key + '">' + title + '<span></span><i></i></button>'
function settings() {
  const sliders = Object.entries(channels)
    .map(
      ([key, title]) =>
        `<div class="mix-row">
          <label for="${key}">${title}</label>
          <input type="range" id="${key}" data-volume="${key}" min="0" max="100" step="1">
          <output for="${key}" aria-hidden="true"></output>
        </div>`,
    )
    .join('')
  return (
    heading('Ustawienia') +
    '<div class="mixer" role="group" aria-label="Mikser dźwięku">' +
    setting('muted', 'Dźwięk') +
    sliders +
    '</div>' +
    Object.entries(switches)
      .map(([key, title]) => setting(key, title))
      .join('') +
    primary('Gotowe', 'done')
  )
}
function garage() {
  return (
    heading('Garaż') +
    label('Nadwozie') +
    options(bodies, 'model', silhouette, 'bodies') +
    label('Malowanie') +
    options(paints, 'skin', (id) => '<i class="swatch ' + id + '"></i>', 'skins') +
    label('Kolor', 'hue') +
    '<div class="colors">' +
    Object.entries(colors)
      .map(
        ([name, value]) =>
          '<button data-prop="color" data-value="' +
          value +
          '" title="' +
          name +
          '" aria-label="' +
          name +
          '" style="--paint:#' +
          value.toString(16).padStart(6, '0') +
          '">' +
          icon('checked') +
          '</button>',
      )
      .join('') +
    '</div>' +
    label('Boost i eksplozja gola') +
    options(finishes, 'fx', (id) => '<i class="jets ' + id + '"></i>', 'exhaust') +
    '<div class="previews"><button id="test-fx">' +
    icon('bolt') +
    '<span>Podgląd boosta</span></button><button id="test-goal">' +
    icon('ball') +
    '<span>Podgląd gola</span></button></div>' +
    primary('Gotowe', 'done')
  )
}

export function makeMenu(profile, view, save, play, onVolumeChange, room) {
  const navRows = room
    ? [['duel', 'Pojedynek 1v1', 'duel'], ['modes', 'Graj solo', 'play'], ...rows.slice(1)]
    : rows
  const hub = $('#hub'),
    panel = $('#panel')
  hub.classList.toggle('voice', !!room)
  let page = 'home',
    testing = false,
    goal = false,
    previous = 'home',
    padMode = false,
    lastChoice = room ? 'duel' : 'modes'
  const controls = $('.commands').cloneNode(true)
  function showVolume(input) {
    const value = input.value + '%'
    input.style.setProperty('--level', value)
    input.setAttribute('aria-valuetext', value)
    input.nextElementSibling.value = value
  }
  function setVolume(input) {
    profile[input.dataset.volume] = input.valueAsNumber
    showVolume(input)
    save()
  }
  function showPreview(on, explosion = false) {
    testing = on
    goal = explosion
    view.hangar.preview(on)
    view.demoGoal(goal)
    hub.classList.toggle('demo-goal', goal)
    const b = $('#test-fx'),
      g = $('#test-goal')
    if (b) {
      b.setAttribute('aria-pressed', String(on))
      b.querySelector('span').textContent = on ? 'Wyłącz boost' : 'Podgląd boosta'
      g.setAttribute('aria-pressed', String(goal))
      g.querySelector('span').textContent = goal ? 'Wróć do auta' : 'Podgląd gola'
    }
  }
  function update() {
    $('#volume').innerHTML = icon(profile.muted ? 'muted' : 'sound')
    $('#volume').setAttribute('aria-pressed', String(!profile.muted))
    $('.rank-medal').textContent = Math.floor(profile.xp / 500) + 1
    $('.rank-bar strong').textContent = 'Poziom ' + (1 + Math.floor(profile.xp / 500))
    $('.rank-bar i').style.width = (profile.xp % 500) / 5 + '%'
    $('#show-car strong').textContent = bodies[profile.model]
    $('#show-car span').textContent = paints[profile.skin] + '  /  ' + finishes[profile.fx]
    for (const b of panel.querySelectorAll('[data-prop]'))
      b.setAttribute('aria-pressed', String(String(profile[b.dataset.prop]) === b.dataset.value))
    for (const b of panel.querySelectorAll('[data-setting]')) {
      const key = b.dataset.setting
      const on = key === 'muted' ? !profile[key] : profile[key]
      b.setAttribute('aria-pressed', String(on))
      b.querySelector('span').textContent = on ? 'Wł.' : 'Wył.'
    }
    if (page === 'garage')
      $('#hue').textContent = Object.keys(colors).find((key) => colors[key] === profile.color)
    if (page === 'modes') {
      for (const b of panel.querySelectorAll('[data-mode]'))
        b.setAttribute('aria-pressed', String(profile.mode === b.dataset.mode))
      $('#difficulty').hidden = profile.mode === 'striker'
      $('#personal').hidden = profile.mode !== 'striker'
    }
    if (page === 'settings') {
      $('#controls-tip').innerHTML =
        '<kbd>↑</kbd><kbd>↓</kbd> Wybór &nbsp; <kbd>←</kbd><kbd>→</kbd> Głośność &nbsp; ' +
        (padMode ? '<kbd>B</kbd>' : '<kbd>Esc</kbd>') +
        ' Wstecz'
    } else {
      $('#controls-tip').innerHTML = padMode
        ? '<kbd>✚</kbd> Wybór &nbsp; <kbd>A</kbd> Wybierz &nbsp; <kbd>B</kbd> Wstecz'
        : '<kbd>↑</kbd><kbd>↓</kbd> Wybór &nbsp; <kbd>Enter</kbd> Zatwierdź' +
          (page === 'home' ? '' : ' &nbsp; <kbd>Esc</kbd> Wstecz')
    }
    $('#instructions').innerHTML = icon('keys') + 'Sterowanie'
    $('.location').innerHTML = icon('orbit') + 'Orbital 07'
  }
  function lobby(info) {
    if (page !== 'duel') return
    const { connected, me, team, rival, ready, peerReady, seated, canClaim, note } = info
    const seats = panel.querySelectorAll('.driver')
    for (const [i, row] of seats.entries()) {
      const mine = i === team
      const name = seated ? (mine ? me : rival) : ''
      row.hidden = !seated
      row.querySelector('strong').textContent = name || 'Wolne miejsce'
      row.querySelector('small').textContent = (mine ? 'Ty  •  ' : '') + (i ? 'Pomarańczowi' : 'Niebiescy')
      const active = mine ? ready : peerReady
      row.querySelector('b').textContent = active ? 'Gotowy' : name ? 'W lobby' : '—'
      row.classList.toggle('ready', active)
    }
    const button = $('#race-ready')
    $('#release-seat').hidden = !connected || !seated || ready
    button.disabled = !connected || !(seated || canClaim)
    button.querySelector('span').textContent = !connected
      ? 'Łączenie…'
      : !seated
        ? canClaim
          ? 'Zajmij miejsce'
          : 'Komplet graczy'
        : ready
          ? 'Anuluj gotowość'
          : 'Jestem gotowy'
    $('#grid-note').textContent = !connected
      ? 'Czekamy na połączenie ze Stellarr.'
      : note ||
        (!seated
          ? 'Poczekaj na wolne miejsce lub zagraj solo.'
          : !rival
            ? 'Zaproś drugą osobę z kanału głosowego do Slipstream.'
            : ready
              ? 'Czekamy na gotowość rywala.'
              : 'Mecz ruszy, gdy oboje potwierdzicie gotowość.')
  }
  function open(id, keyboard = false) {
    if (page === 'duel' && id !== page && room.info().ready) room.cancel()
    showPreview(false)
    if (page !== 'help') previous = page
    page = id
    hub.dataset.page = id
    let html = ''
    if (id === 'home') {
      view.hangar.reset()
      html = navRows
        .map(
          ([nav, title, symbol]) =>
            '<button id="go-' +
            nav +
            '" class="nav-btn" data-page="' +
            nav +
            '">' +
            icon(symbol) +
            '<span>' +
            title +
            '</span>' +
            icon('next') +
            '</button>',
        )
        .join('')
    }
    if (id === 'garage') html = garage()
    if (id === 'duel') {
      html =
        heading('Pojedynek 1 na 1') +
        '<div class="grid-photo"><img src="./cover.webp" alt=""><b>Orbital 07</b><span>5 min</span></div>' +
        label('Kanał głosowy') +
        '<div class="driver"><div><small></small><strong></strong></div><b></b></div>'.repeat(2) +
        '<p id="grid-note" aria-live="polite"></p>' +
        primary('<span></span>', 'race-ready') +
        '<button id="release-seat">Zwolnij miejsce</button>'
    }
    if (id === 'modes') {
      html =
        heading('Wybierz tryb') +
        Object.entries(games)
          .map(([k, v]) => modeRow(k, v, 'mode'))
          .join('') +
        '<div id="difficulty">' +
        label('Poziom rywala') +
        options(levels, 'difficulty') +
        '</div>' +
        '<div id="personal">Rekord goli <strong>' +
        profile.best +
        '</strong></div>' +
        primary('Rozpocznij', 'start-game')
    }
    if (id === 'drills') html = heading('Trening') + drills().map((d, i) => modeRow(i, d, 'drill')).join('')
    if (id === 'settings') html = settings()
    if (id === 'career') {
      const records = [
        ['Mecze', profile.matches],
        ['Wygrane', profile.wins],
        ['Gole łącznie', profile.goals],
        ['Próby napastnika', profile.challenges],
        ['Rekord goli w minutę', profile.best],
      ]
      html =
        heading('Kariera') +
        '<div class="progress"><b>Poziom ' +
        (1 + Math.floor(profile.xp / 500)) +
        '</b><span>' +
        (profile.xp % 500) +
        ' / 500 PD</span><i style="--ratio:' +
        (profile.xp % 500) / 5 +
        '%"></i></div>' +
        records.map(([k, v]) => '<div class="record">' + k + '<b>' + v + '</b></div>').join('') +
        '<p>Ukończ mecz lub próbę, żeby zdobyć 50 PD. Za każdy gol dostajesz 15 PD, a za wygraną dodatkowe 50 PD.</p>'
    }
    if (id === 'help') html = heading('Sterowanie') + controls.outerHTML + primary('Wróć', 'back')
    panel.innerHTML = html
    if (id === 'duel') lobby(room.info())
    for (const input of panel.querySelectorAll('[data-volume]')) {
      input.value = profile[input.dataset.volume]
      showVolume(input)
    }
    if (!profile.still && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      panel.animate(
        [
          { opacity: 0.55, transform: 'translateX(-1em)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 170, easing: 'ease-out' },
      )
    panel.scrollTop = 0
    update()
    if (page === 'garage') showPreview(false)
    if (keyboard) focusFirst()
  }
  function focusFirst() {
    const first =
      page === 'home'
        ? $('#go-' + lastChoice)
        : panel.querySelector('[aria-pressed="true"],[data-drill],.setting,#back,#race-ready:enabled')
    ;(first || panel.querySelector('button'))?.focus()
  }
  function back() {
    if (goal) showPreview(false)
    else if (page === 'help') open(previous, true)
    else if (page !== 'home') open('home', true)
  }
  function store(redraw = false) {
    update()
    save()
    if (redraw) view.configure()
  }
  panel.oninput = ({ target }) => {
    if (target.dataset.volume) setVolume(target)
  }
  panel.onchange = ({ target }) => {
    if (target.dataset.volume) onVolumeChange?.(target.dataset.volume)
  }
  panel.onkeydown = (e) => {
    if (!e.target.dataset.volume) return
    // Let the browser handle range adjustment, including key repeat,
    // Home, End and PageUp/PageDown. Up/down moves between rows.
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') e.stopPropagation()
    if (e.repeat && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) e.preventDefault()
  }
  panel.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    const { page: dest, mode, prop, value, drill, setting } = b.dataset
    if (dest) {
      if (page === 'home') lastChoice = dest
      if (page === 'help') back()
      else open(dest, e.detail === 0)
    } else if (b.id === 'release-seat') {
      void room.releaseSeat()
    } else if (b.id === 'race-ready') {
      const info = room.info()
      if (!info.seated) void room.claim()
      else if (info.ready) room.cancel()
      else room.ready(profile)
    } else if (mode) {
      profile.mode = mode
      store()
    } else if (prop) {
      profile[prop] = prop === 'color' ? Number(value) : value
      if (prop === 'fx') showPreview(!goal, goal)
      else if (goal) showPreview(false)
      else if (testing && prop === 'model') showPreview(false)
      store(prop !== 'difficulty')
    } else if (setting) {
      profile[setting] = !profile[setting]
      store(setting === 'lowPower')
    } else if (drill !== undefined) play('practice', Number(drill))
    else if (b.id === 'test-goal') showPreview(false, !goal)
    else if (b.id === 'test-fx') showPreview(!testing)
    else if (b.id === 'start-game') play(profile.mode)
    else if (b.id === 'done' || b.id === 'back') back()
  }
  $('#wordmark').onclick = () => open('home')
  $('#volume').onclick = () => {
    profile.muted = !profile.muted
    store()
  }
  $('#rank').onclick = () => open('career')
  $('#instructions').onclick = () => (page === 'help' ? back() : open('help'))
  $('#show-car').onclick = () => open('garage')
  $('#rotateL').innerHTML = icon('back')
  $('#rotateR').innerHTML = icon('next')
  $('#rotateL').onclick = () => view.hangar.rotate(-Math.PI / 6)
  $('#rotateR').onclick = () => view.hangar.rotate(Math.PI / 6)
  const screen = $('#fullscreen')
  screen.hidden = !document.fullscreenEnabled
  screen.innerHTML = icon('expand')
  document.addEventListener(
    'fullscreenchange',
    () => (screen.innerHTML = icon(document.fullscreenElement ? 'shrink' : 'expand')),
  )
  screen.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      screen.hidden = true
    }
  }
  function navigate(x, y) {
    const active = document.activeElement
    if (!panel.contains(active)) return focusFirst()
    if (x && active.dataset.volume) {
      const before = active.valueAsNumber
      active.valueAsNumber += 5 * x
      if (before !== active.valueAsNumber) {
        setVolume(active)
        onVolumeChange?.(active.dataset.volume)
      }
      return
    }
    const { left, top, width, height } = active.getBoundingClientRect()
    let best,
      score = Infinity
    for (const b of panel.querySelectorAll('button, [data-volume]')) {
      if (b === active || !b.offsetWidth) continue
      const r = b.getBoundingClientRect()
      const dx = r.left - left + (r.width - width) / 2,
        dy = r.top - top + (r.height - height) / 2
      if ((x && dx * x < 4) || (y && dy * y < 4)) continue
      const distance = x ? Math.abs(dx) + Math.abs(dy) * 5 : Math.abs(dy) + Math.abs(dx) * 0.24
      if (distance < score) {
        score = distance
        best = b
      }
    }
    if (best) best.focus()
    else if (x && !goal) view.hangar.rotate(x * 0.36)
  }
  function key(code, fromPad = false) {
    if (fromPad !== padMode) {
      padMode = fromPad
      update()
    }
    if (code === 'Escape') back()
    else if (code === 'KeyH') $('#instructions').click()
    else if (code === 'KeyM') $('#volume').click()
    else if ((code === 'KeyQ' || code === 'KeyE') && !goal) view.hangar.rotate(code === 'KeyQ' ? -0.34 : 0.34)
    else if (code.startsWith('Arrow'))
      navigate(
        (code === 'ArrowRight') - (code === 'ArrowLeft'),
        (code === 'ArrowDown') - (code === 'ArrowUp'),
      )
    else if (code === 'Enter' || code === 'Space') {
      if (page === 'modes' && document.activeElement?.dataset.mode === profile.mode) $('#start-game').click()
      else if (hub.contains(document.activeElement)) document.activeElement.click()
      else if (page === 'home') open(room ? 'duel' : 'modes', true)
      else if (page === 'modes') play(profile.mode)
      else focusFirst()
    }
  }
  open('home')
  return {
    key,
    open,
    lobby,
    get previewMode() {
      return goal ? 'goal' : testing ? 'boost' : ''
    },
    hide() {
      showPreview(false)
      hub.hidden = true
    },
    show() {
      hub.hidden = false
      open('home')
    },
  }
}
