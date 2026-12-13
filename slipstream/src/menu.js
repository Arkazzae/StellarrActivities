import './menu.css'
import { t, setLocale, onLocaleChange } from './i18n.js'
import { getTrackTitle } from './music.js'
import { padLabels, controls } from './gamepad.js'
import {
  bodies,
  colors,
  drills,
  finishes,
  games,
  levels,
  locales,
  paints,
  teamSizes,
  matchDurations,
} from './profile.js'

const icons = {
  crown: 'M3 6l5 4 4-6 4 6 5-4-2 12H5zM6 21h12',
  duel: 'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9v-2q0-4 7-4t7 4v2zm15-16a3.5 3.5 0 1 1 0 7m1 3q6 0 6 4v2h-4',
  play: 'M6 3.8 20 12 6 20.2Z',
  car: 'M3 11 5.5 5h13l2.5 6 1 1v6h-3v-2H5v2H2v-6Zm0 0h18M5 13.5h2m10 0h2M4.5 9 2 8.5M19.5 9l2.5-.5',
  ball: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 7l4.8 3.6-1.9 5.4H9l-1.8-5.4ZM12 7V2m4.8 8.6 4.7-1.8M15 16l3 4m-9-4-3 4m1.2-9.4L2.5 9',
  trophy: 'M6 3h12v5c0 5-2 7-6 7s-6-2-6-7ZM6 5H2c0 5 2 6 5 6m11-6h4c0 5-2 6-5 6m-5 4v5m-5 1h10',
  aim: 'M2 12h5m10 0h5M12 2v5m0 10v5m8-10a8 8 0 1 1-16 0 8 8 0 1 1 16 0Zm-7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
  reset: 'M3 10a9 9 0 1 1 1.8 7M3 4v6h6',
  exit: 'M10 3H4v18h6M9 12h12m-5-5 5 5-5 5',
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
export const icon = (name) =>
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + icons[name] + '"/></svg>'
const $ = (q) => document.querySelector(q)
const englishColors = {
  Kobalt: 'Cobalt',
  Lód: 'Ice',
  Mięta: 'Mint',
  Limonka: 'Lime',
  Złoto: 'Gold',
  Koral: 'Coral',
  Fuksja: 'Fuchsia',
  Ametyst: 'Amethyst',
  Perła: 'Pearl',
  Grafit: 'Graphite',
}
const colorName = (name) => t(name, englishColors[name])
const rows = (online) => [
  ...(online
    ? [
        ['duel', t('Graj online', 'Play online'), 'duel'],
        ['modes', t('Graj solo', 'Play solo'), 'play'],
      ]
    : [['modes', t('Graj', 'Play'), 'play']]),
  ['garage', t('Garaż', 'Garage'), 'car'],
  ['drills', t('Trening', 'Training'), 'aim'],
  ['career', t('Kariera', 'Career'), 'trophy'],
  ['settings', t('Ustawienia', 'Settings'), 'gear'],
]
const heading = (name, extra = '') =>
  '<div class="page-heading"><button data-page="home" aria-label="' +
  t('Wstecz', 'Back') +
  '">' +
  icon('back') +
  '</button><h2>' +
  name +
  '</h2>' +
  extra +
  '</div>'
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
export const options = (values, prop, preview = () => '', cls = '') =>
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
const switches = () => ({
  ballCam: t('Kamera piłki', 'Ball cam'),
  comfortCamera: t('Stabilizacja kamery', 'Camera comfort'),
  replays: t('Powtórki goli', 'Goal replays'),
  lowPower: t('Tryb wydajności', 'Performance mode'),
  still: t('Ogranicz ruch w menu', 'Reduce menu motion'),
})
const channels = () => ({
  masterVolume: t('Ogólna', 'Master'),
  engineVolume: t('Silnik', 'Engine'),
  effectsVolume: t('Efekty', 'Effects'),
  crowdVolume: t('Trybuny', 'Crowd'),
  musicVolume: t('Muzyka', 'Music'),
})
const setting = (key, title) =>
  '<button class="setting" data-setting="' +
  key +
  '">' +
  title +
  '<span class="switch-state"></span><i></i></button>'
const formats = Object.fromEntries(teamSizes.map((n) => [n, n + 'v' + n]))
const times = Object.fromEntries(matchDurations.map((n) => [n, n / 60 + ' min']))

function matchOptions() {
  return (
    '<div class="match-options">' +
    '<div role="group" aria-label="' +
    t('Format meczu', 'Team size') +
    '">' +
    label(t('Format meczu', 'Team size'), 'format-detail') +
    options(formats, 'teamSize', undefined, 'team-sizes') +
    '</div>' +
    '<div id="classic-settings">' +
    '<div role="group" aria-label="' +
    t('Czas meczu', 'Match length') +
    '">' +
    label(t('Czas meczu', 'Match length')) +
    options(times, 'duration') +
    '</div>' +
    setting('unlimitedBoost', icon('bolt') + t('Nieskończony boost', 'Unlimited boost')) +
    '</div></div>'
  )
}

function roster(size) {
  return [t('Niebiescy', 'Blue'), t('Pomarańczowi', 'Orange')]
    .map(
      (team, i) =>
        '<div class="squad"><h3>' +
        team +
        '</h3>' +
        Array.from(
          { length: size },
          (_, n) =>
            '<div class="driver" data-slot="' +
            (n * 2 + i) +
            '">' +
            icon('crown') +
            '<strong dir="auto"></strong><b></b></div>',
        ).join('') +
        '</div>',
    )
    .join('')
}

function lobbyPage() {
  return (
    heading(t('Graj online', 'Play online')) +
    '<div class="grid-photo"><img src="./cover.webp" alt=""><b>Orbital 07</b><span></span></div>' +
    matchOptions() +
    '<div class="lineup">' +
    label(t('Kanał głosowy', 'Voice channel'), 'ready-count') +
    '<div class="squads"></div>' +
    '<p id="grid-note" aria-live="polite"></p></div>' +
    '<div class="lobby-actions">' +
    primary('<span></span>', 'race-ready') +
    '<button id="release-seat">' +
    t('Zwolnij miejsce', 'Leave seat') +
    '</button></div>'
  )
}

export function settingsFields(prefix = '') {
  const slider = (key, title, min = 0) => {
    const id = prefix + key
    return `<div class="mix-row${min ? ' pace-row' : ''}">
      <label for="${id}">${title}</label>
      <input type="range" id="${id}" data-range="${key}" ${min ? '' : 'data-volume="' + key + '"'} min="${min}" max="100" step="1">
      <output for="${id}" aria-hidden="true"></output>
    </div>`
  }
  const sliders = Object.entries(channels())
    .map(([key, title]) => slider(key, title))
    .join('')
  return (
    '<div class="mixer" role="group" aria-label="' +
    t('Mikser dźwięku', 'Audio mixer') +
    '">' +
    setting('muted', t('Dźwięk', 'Sound')) +
    sliders +
    setting(
      'musicInGame',
      '<span>' +
        t('Muzyka podczas meczu', 'Music during matches') +
        (prefix ? '' : '<small id="now-playing"></small>') +
        '</span>',
    ) +
    '</div>' +
    Object.entries(switches())
      .map(
        ([key, title]) =>
          setting(key, title) +
          (key === 'comfortCamera' ? slider('cameraPace', t('Tempo obrotu', 'Turn speed'), 60) : ''),
      )
      .join('')
  )
}

export const languages = () =>
  '<div class="languages" role="group" aria-label="' +
  t('Język', 'Language') +
  '">' +
  options(locales, 'locale') +
  '</div>'
function settings() {
  return (
    heading(t('Ustawienia', 'Settings'), languages()) +
    settingsFields() +
    primary(t('Gotowe', 'Done'), 'done')
  )
}
function garage() {
  return (
    heading(t('Garaż', 'Garage')) +
    label(t('Nadwozie', 'Body')) +
    options(bodies, 'model', silhouette, 'bodies') +
    label(t('Malowanie', 'Decal')) +
    options(paints, 'skin', (id) => '<i class="swatch ' + id + '"></i>', 'skins') +
    label(t('Kolor', 'Color'), 'hue') +
    '<div class="colors">' +
    Object.entries(colors)
      .map(
        ([name, value]) =>
          '<button data-prop="color" data-value="' +
          value +
          '" title="' +
          colorName(name) +
          '" aria-label="' +
          colorName(name) +
          '" style="--paint:#' +
          value.toString(16).padStart(6, '0') +
          '">' +
          icon('checked') +
          '</button>',
      )
      .join('') +
    '</div>' +
    label(t('Boost i eksplozja gola', 'Boost and goal explosion')) +
    options(finishes, 'fx', (id) => '<i class="jets ' + id + '"></i>', 'exhaust') +
    '<div class="previews"><button id="test-fx">' +
    icon('bolt') +
    '<span></span></button><button id="test-goal">' +
    icon('ball') +
    '<span></span></button></div>' +
    primary(t('Gotowe', 'Done'), 'done')
  )
}

export function showRange(input) {
  const value = input.value + '%'
  input.style.setProperty(
    '--level',
    ((input.valueAsNumber - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100 + '%',
  )
  input.setAttribute('aria-valuetext', value)
  input.nextElementSibling.value = value
}

export function highlight(panel, source) {
  const pace = panel.querySelector('.pace-row')
  if (pace) pace.hidden = !source.comfortCamera
  for (const b of panel.querySelectorAll('[data-prop]'))
    b.setAttribute('aria-pressed', String(String(source[b.dataset.prop]) === b.dataset.value))
  for (const b of panel.querySelectorAll('[data-setting]')) {
    const key = b.dataset.setting
    const on = key === 'muted' ? !source[key] : source[key]
    b.setAttribute('aria-pressed', String(on))
    b.querySelector('.switch-state').textContent = on ? t('Wł.', 'On') : t('Wył.', 'Off')
  }
}

export function makeMenu(profile, view, save, play, onVolumeChange, room) {
  const hub = $('#hub'),
    panel = $('#panel')
  hub.classList.toggle('voice', !!room)
  let page = 'home',
    testing = false,
    goal = false,
    previous = 'home',
    padMode = false,
    lastChoice = room ? 'duel' : 'modes'
  let padType, helpDevice
  function translateHub() {
    for (const element of hub.querySelectorAll('[data-aria-en]')) {
      element.dataset.ariaPl ??= element.getAttribute('aria-label')
      element.setAttribute('aria-label', t(element.dataset.ariaPl, element.dataset.ariaEn))
    }
    $('.rotation span').textContent = t('OBRÓĆ', 'ROTATE')
  }

  function setRange(input) {
    profile[input.dataset.range] = input.valueAsNumber
    showRange(input)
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
      b.querySelector('span').textContent = on
        ? t('Wyłącz boost', 'Stop boost')
        : t('Podgląd boosta', 'Preview boost')
      g.setAttribute('aria-pressed', String(goal))
      g.querySelector('span').textContent = goal
        ? t('Wróć do auta', 'Back to car')
        : t('Podgląd gola', 'Preview goal')
    }
  }
  function update() {
    $('#volume').innerHTML = icon(profile.muted ? 'muted' : 'sound')
    $('#volume').setAttribute('aria-pressed', String(!profile.muted))
    $('.rank-medal').textContent = Math.floor(profile.xp / 500) + 1
    $('.rank-bar strong').textContent = t('Poziom ', 'Level ') + (1 + Math.floor(profile.xp / 500))
    $('.rank-bar i').style.width = (profile.xp % 500) / 5 + '%'
    $('#show-car strong').textContent = bodies[profile.model]
    $('#show-car span').textContent = paints[profile.skin] + '  /  ' + finishes[profile.fx]
    if (page === 'duel') lobby(room.info())
    else highlight(panel, page === 'help' ? { device: helpDevice } : profile)
    if (page === 'garage')
      $('#hue').textContent = colorName(Object.keys(colors).find((key) => colors[key] === profile.color))
    if (page === 'modes') {
      for (const b of panel.querySelectorAll('[data-mode]'))
        b.setAttribute('aria-pressed', String(profile.mode === b.dataset.mode))
      $('#difficulty').hidden = profile.mode === 'striker'
      $('.match-options').hidden = profile.mode === 'striker'
      $('#classic-settings').hidden = profile.mode !== 'match'
      const bots = profile.teamSize * 2 - 1
      $('#format-detail').textContent =
        bots + (bots === 1 ? ' bot' : t(bots === 3 ? ' boty' : ' botów', ' bots'))
      $('#personal').hidden = profile.mode !== 'striker'
    }
    if (page === 'settings') $('#now-playing').textContent = getTrackTitle()
    if (page === 'help') panel.querySelector('.commands').innerHTML = controls(helpDevice)
    const keys = padLabels(padType)
    const hint = (name, value) => '<kbd class="pad-' + name + '">' + value + '</kbd>'
    const move = (padMode ? '<kbd>✚</kbd>' : '<kbd>↑</kbd><kbd>↓</kbd>') + t(' Wybór', ' Navigate')
    const confirm =
      (padMode ? hint('confirm', keys.confirm) : '<kbd>Enter</kbd>') + t(' Zatwierdź', ' Select')
    const back = (padMode ? hint('back', keys.back) : '<kbd>Esc</kbd>') + t(' Wstecz', ' Back')
    const volume = '<kbd>←</kbd><kbd>→</kbd>' + t(' Zmień', ' Adjust')
    const hints = [move, confirm]
    if (page === 'settings') hints.push(volume)
    if (padMode || page !== 'home') hints.push(back)
    $('#controls-tip').innerHTML = hints.join(' &nbsp; ')
    $('#instructions').innerHTML = icon('keys') + t('Sterowanie', 'Controls')
    $('.location').innerHTML = icon('orbit') + 'Orbital 07'
  }
  function lobby(info) {
    if (page !== 'duel') return
    const {
      connected,
      host,
      config,
      players,
      ready,
      seated,
      inSeat,
      canClaim,
      note,
      count,
      readyCount,
      waitingCount,
    } = info
    const { teamSize, duration } = config
    highlight(panel, config)
    const grid = panel.querySelector('.squads')
    if (grid.childElementCount === 0 || grid.dataset.size !== String(teamSize)) {
      grid.dataset.size = teamSize
      grid.innerHTML = roster(teamSize)
    }
    for (const b of panel.querySelectorAll('.match-options button'))
      b.disabled = !host || !connected || !seated
    $('.grid-photo span').textContent = formats[teamSize] + '  ·  ' + times[duration]
    $('#format-detail').textContent = host
      ? t('Ty ustawiasz', 'Your settings')
      : t('Ustawia gospodarz', 'Host settings')
    $('#ready-count').textContent = t('Gotowi ', 'Ready ') + readyCount + '/' + Math.max(2, count)
    for (const row of grid.querySelectorAll('.driver')) {
      const player = players[row.dataset.slot]
      const crown = row.querySelector('svg')
      crown.toggleAttribute('hidden', !player?.host)
      const name = player
        ? (player.me ? t('Ty · ', 'You · ') : '') + player.name
        : count < 2
          ? t('Wolne miejsce', 'Open slot')
          : 'Bot'
      const status = player ? (player.ready ? t('Gotowy', 'Ready') : t('W lobby', 'In lobby')) : ''
      row.querySelector('strong').textContent = name
      row.querySelector('b').textContent = status
      row.title = (player?.host ? t('Gospodarz · ', 'Host · ') : '') + name
      row.classList.toggle('ready', !!player?.ready)
      row.classList.toggle('empty', !player)
    }
    const button = $('#race-ready')
    $('#release-seat').hidden = !connected || !inSeat || ready
    button.disabled = !connected || (!seated && (inSeat || !canClaim))
    button.querySelector('span').textContent = !connected
      ? t('Łączenie…', 'Connecting…')
      : !seated
        ? inSeat
          ? t('Poza składem', 'Waiting')
          : canClaim
            ? t('Zajmij miejsce', 'Join')
            : t('Komplet graczy', 'Full')
        : ready
          ? t('Anuluj gotowość', 'Cancel ready')
          : t('Jestem gotowy', 'Ready up')
    const waiting = !seated
      ? inSeat
        ? t(
            'Czekasz na miejsce w składzie. Gospodarz może powiększyć drużyny.',
            'Waiting for a spot. The host can increase the team size.',
          )
        : t('Zajmij wolne miejsce lub zagraj solo.', 'Join an open slot or play solo.')
      : count < 2
        ? t('Zaproś jeszcze jedną osobę z kanału głosowego.', 'Invite another player from the voice channel.')
        : ready
          ? t('Czekamy na gotowość pozostałych graczy.', 'Waiting for the other players to ready up.')
          : t('Mecz ruszy, gdy wszyscy potwierdzą gotowość.', 'The match starts when everyone is ready.')
    const fill = count < teamSize * 2 ? t(' Wolne miejsca uzupełnią boty.', ' Bots fill open slots.') : ''
    const extra =
      waitingCount && seated ? t(' Poza składem ', ' Waiting for a spot ') + waitingCount + '.' : ''
    const message = connected
      ? note || waiting + (seated ? fill : '') + extra
      : t('Czekamy na połączenie ze Stellarr.', 'Waiting for a connection to Stellarr.')
    const noteBox = $('#grid-note')
    if (noteBox.textContent !== message) noteBox.textContent = message
  }
  function open(id, keyboard = false) {
    if (page === 'duel' && id !== page && room.info().ready) room.cancel()
    showPreview(false)
    if (page !== 'help') previous = page
    page = id
    hub.dataset.page = id
    if (id === 'help') helpDevice = document.documentElement.dataset.pad || 'keyboard'
    if (id === 'home') view.hangar.reset()
    render(id)
    if (keyboard) focusFirst()
  }
  function render(id, refresh = false) {
    let html = ''
    if (id === 'home') {
      html = rows(!!room)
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
    if (id === 'duel') html = lobbyPage()
    if (id === 'modes') {
      html =
        heading(t('Wybierz tryb', 'Choose a mode')) +
        '<div class="game-modes">' +
        Object.entries(games)
          .map(([k, v]) => modeRow(k, v, 'mode'))
          .join('') +
        '</div>' +
        matchOptions() +
        '<div id="difficulty" role="group" aria-label="' +
        t('Poziom botów', 'Bot difficulty') +
        '">' +
        label(t('Poziom botów', 'Bot difficulty')) +
        options(levels, 'difficulty') +
        '</div>' +
        '<div id="personal">' +
        t('Rekord goli', 'Best score') +
        ' <strong data-stat="best"></strong></div>' +
        primary(t('Rozpocznij', 'Start match'), 'start-game')
    }
    if (id === 'drills')
      html =
        heading(t('Trening', 'Training')) +
        drills()
          .map((d, i) => modeRow(i, d, 'drill'))
          .join('')
    if (id === 'settings') html = settings()
    if (id === 'career') {
      const records = [
        ['matches', t('Mecze', 'Matches')],
        ['wins', t('Wygrane', 'Wins')],
        ['goals', t('Gole łącznie', 'Total goals')],
        ['challenges', t('Próby napastnika', 'Striker attempts')],
        ['best', t('Rekord goli w minutę', 'Most goals in a minute')],
      ]
      html =
        heading(t('Kariera', 'Career')) +
        '<div class="progress"><b>' +
        t('Poziom ', 'Level ') +
        (1 + Math.floor(profile.xp / 500)) +
        '</b><span>' +
        (profile.xp % 500) +
        ' / 500 ' +
        t('PD', 'XP') +
        '</span><i style="--ratio:' +
        (profile.xp % 500) / 5 +
        '%"></i></div>' +
        records
          .map(([stat, title]) => '<div class="record">' + title + '<b data-stat="' + stat + '"></b></div>')
          .join('') +
        '<p>' +
        t(
          'Ukończ mecz lub próbę, żeby zdobyć 50 PD. Za każdy gol dostajesz 15 PD, a za wygraną dodatkowe 50 PD.',
          'Finish a match or challenge to earn 50 XP. Each goal adds 15 XP and a win adds another 50 XP.',
        ) +
        '</p>'
    }
    if (id === 'help')
      html =
        heading(t('Sterowanie', 'Controls')) +
        options(
          { keyboard: t('Klawiatura', 'Keyboard'), ps: 'PS4', xbox: 'Xbox' },
          'device',
          undefined,
          'devices',
        ) +
        '<div class="commands"></div>' +
        primary(t('Wróć', 'Back'), 'back')
    panel.innerHTML = html
    for (const field of panel.querySelectorAll('[data-stat]')) field.textContent = profile[field.dataset.stat]
    for (const input of panel.querySelectorAll('[data-range]')) {
      input.value = profile[input.dataset.range]
      showRange(input)
    }
    if (!refresh && !profile.still && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      panel.animate(
        [
          { opacity: 0.55, transform: 'translateX(-1em)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 170, easing: 'ease-out' },
      )
    panel.scrollTop = 0
    update()
    if (page === 'garage') showPreview(testing, goal)
  }
  function focusFirst() {
    const first =
      page === 'home'
        ? $('#go-' + lastChoice)
        : page === 'duel'
          ? panel.querySelector('#race-ready:enabled,#release-seat:not([hidden])')
          : panel.querySelector('[aria-pressed="true"],[data-drill],.setting,#back')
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
    if (target.dataset.range) setRange(target)
  }
  panel.onchange = ({ target }) => {
    if (target.dataset.volume) onVolumeChange?.(target.dataset.volume)
  }
  panel.onkeydown = (e) => {
    if (!e.target.dataset.range) return
    // Let the browser handle range adjustment, including key repeat,
    // Home, End and PageUp/PageDown. Up/down moves between rows.
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') e.stopPropagation()
    if (e.repeat && (e.code === 'ArrowUp' || e.code === 'ArrowDown')) e.preventDefault()
  }
  panel.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b || b.disabled) return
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
    } else if (prop === 'teamSize' || prop === 'duration' || setting === 'unlimitedBoost') {
      const key = prop || setting
      if (page === 'duel') {
        // A guest's personal presets never override the host's fixture.
        const { host, config, seated } = room.info()
        const next = prop ? Number(value) : !config[key]
        if (host && seated && config[key] !== next) room.configure({ ...config, [key]: next })
      } else {
        profile[key] = prop ? Number(value) : !profile[key]
        store()
      }
    } else if (prop === 'locale') {
      profile.locale = value
      setLocale(value)
      store()
    } else if (prop === 'device') {
      helpDevice = value
      update()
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
  $('#instructions').onclick = (e) => (page === 'help' ? back() : open('help', e.detail === 0))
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
    if (page === 'home') {
      if (y > 0 && active.id === 'go-settings') return $('#instructions').focus()
      if (y < 0 && active.id === 'instructions') return $('#go-settings').focus()
    }
    if (!panel.contains(active)) return focusFirst()
    if (y && page === 'settings' && !active.closest('.page-heading')) {
      // Preserve the logical row order if narrow screens split the mixer
      // and the remaining settings into two columns.
      const fields = [...panel.querySelectorAll('.setting, [data-range], #done')].filter(
        (el) => el.offsetWidth,
      )
      const target = fields[fields.indexOf(active) + y]
      if (target) target.focus()
      else if (y < 0) panel.querySelector('[data-prop="locale"][aria-pressed="true"]').focus()
      return
    }
    if (x && active.dataset.range) {
      const before = active.valueAsNumber
      active.valueAsNumber += 5 * x
      if (before !== active.valueAsNumber) {
        setRange(active)
        if (active.dataset.volume) onVolumeChange?.(active.dataset.volume)
      }
      return
    }
    const { left, top, width, height } = active.getBoundingClientRect()
    let best,
      score = Infinity
    for (const b of panel.querySelectorAll('button, [data-range]')) {
      if (b === active || b.disabled || !b.offsetWidth) continue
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
    const type = document.documentElement.dataset.pad
    if (fromPad !== padMode || type !== padType) {
      padMode = fromPad
      hub.classList.toggle('using-pad', padMode)
      padType = type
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
  onLocaleChange(() => {
    const fields = () => [...panel.querySelectorAll('button, input')]
    const focus = fields().indexOf(document.activeElement)
    const scroll = panel.scrollTop
    translateHub()
    render(page, true)
    panel.scrollTop = scroll
    if (focus >= 0) fields()[focus]?.focus({ preventScroll: true })
  })
  translateHub()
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
