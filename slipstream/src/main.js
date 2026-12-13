import { activePad, analog, controls, padLabels, padType, stickDirection } from './gamepad.js'
import { t as tr, onLocaleChange, setLocale } from './i18n.js'
import { FrameInterpolator } from './interpolate.js'
import './style.css'
import { makeMenu } from './menu.js'
import { games, readProfile, saveProfile, recordResult } from './profile.js'
import { Replay } from './replay.js'
import { makeAudio } from './audio.js'
import { Match, STEP } from './game.js'
import { makeView } from './view.js'
import { connectActivity } from './stellarr.js'
import { makeRoom } from './duel.js'
let activity, room
const profile = readProfile()
const audio = makeAudio(profile)
const frames = new FrameInterpolator()
window.addEventListener('keydown', audio.init)
window.addEventListener('pointerdown', audio.init)
window.addEventListener('touchend', audio.init)
document.addEventListener('visibilitychange', audio.configure)
const $ = (s) => document.querySelector(s)
let match = new Match(),
  replay = new Replay()
let view,
  menu,
  inHub = true,
  reward = 0,
  finished = false
let ballCam = profile.ballCam
let muted = profile.muted,
  paused = false,
  jump = false
const keys = new Set()
const localCar = () => match.cars[match.localSlot ?? match.localTeam ?? 0]
function persist(immediate = false) {
  if (activity) activity.persist(immediate)
  else $('#hub').classList.toggle('no-save', !saveProfile(profile))
}
function press(code) {
  const jumping = code === 'Space' || code === 'MouseRight'
  if (jumping && replay.active) {
    finishReplay()
    return
  }
  if (jumping && !keys.has(code)) jump = true
  keys.add(code)
}
function release() {
  keys.clear()
  jump = false
  document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'))
}
function pause(help = false) {
  if (inHub || (paused && (match.phase !== 'end' || finished))) return
  paused = true
  audio.stop()
  release()
  describePause(help)
  if (!$('#menu').open) $('#menu').showModal()
  $('#resume').focus()
}
let showHelp = false
function describePause(help) {
  showHelp = help
  const team = match.localTeam ?? 0,
    won = match.score[team] > match.score[1 - team]
  const end = match.phase === 'end',
    solo = match.mode === 'striker'
  if (!end && !$('#menu').open && document.hasFocus()) audio.choice('pause')
  if (end && !finished) {
    audio.finish(solo || won)
    reward = recordResult(profile, match)
    persist(true)
    finished = true
  }
  $('#title').textContent = end
    ? solo
      ? tr('Koniec próby', 'Attempt complete')
      : won
        ? tr('Wygrana!', 'Victory!')
        : tr('Przegrana', 'Defeat')
    : help
      ? tr('Sterowanie', 'Controls')
      : match.duel
        ? tr('Mecz trwa', 'Match in progress')
        : tr('Pauza', 'Paused')
  const score =
    match.teamSize > 1
      ? match.teamSize +
        'v' +
        match.teamSize +
        tr('   /   Niebiescy  ', '   /   Blue  ') +
        match.score[0] +
        ' – ' +
        match.score[1] +
        tr('  Pomarańczowi', '  Orange')
      : match.duel
        ? tr('Ty  ', 'You  ') + match.score[team] + ' – ' + match.score[1 - team] + '  ' + match.rivalName
        : match.training
          ? drillTitle(match.drill)
          : solo
            ? tr('Gole: ', 'Goals: ') + match.score[0] + tr('  ·  Rekord: ', '  ·  Best: ') + profile.best
            : games[match.mode][0] +
              tr('   /   Ty  ', '   /   You  ') +
              match.score[0] +
              ' – ' +
              match.score[1] +
              '  Viper'
  $('#scoreline').textContent = score + (end ? '   ·   +' + reward + tr(' PD', ' XP') : '')
  $('#resume').textContent = end
    ? match.duel
      ? tr('Wróć do lobby', 'Back to lobby')
      : tr('Zagraj ponownie', 'Play again')
    : tr('Wróć do gry', 'Resume')
  $('#again').hidden = end || match.duel
  $('#practice').hidden = !!match.duel
  $('#leave').textContent =
    match.duel && !end ? tr('Opuść pojedynek', 'Leave match') : tr('Menu główne', 'Main menu')
  $('#again').textContent = match.training
    ? tr('Nowy mecz', 'New match')
    : solo
      ? tr('Nowa próba', 'Try again')
      : tr('Nowy mecz', 'New match')
  $('#practice').textContent = match.training
    ? tr('Ustaw piłkę od nowa', 'Reset ball')
    : tr('Trening', 'Training')
  document.querySelectorAll('#menu .training').forEach((el) => (el.hidden = !match.training))
}
function startMatch(mode, drill = 0) {
  match = new Match(mode, profile.difficulty, false, profile)
  if (drill) match.kickoff(drill)
  enterMatch()
}
function startDuel(duel, rivalName) {
  match = duel
  match.rivalName = rivalName
  enterMatch()
}
function enterMatch() {
  audio.menu(false)
  view.lineup(match)
  audio.stop()
  audio.choice('launch')
  replay = match.duel ? match.replay : new Replay()
  view.reset()
  menu.hide()
  $('#overlay').hidden = false
  $('#overlay').dataset.side = match.localTeam ?? ''
  $('#race-count').textContent = ''
  $('#callout').textContent = ''
  $('#menu').close()
  paused = inHub = finished = false
  release()
  hud()
}
function resume() {
  if (match.duel && match.phase === 'end') {
    leave()
    menu.open('duel', true)
    return
  }
  if (match.phase === 'end') return startMatch(match.mode)
  audio.choice('resume')
  paused = false
  release()
  $('#menu').close()
}
function leave(interrupted = false) {
  if (match.duel) {
    if (!interrupted) room.cancel()
  }
  $('#menu').close()
  $('#overlay').hidden = true
  release()
  audio.stop()
  audio.choice('back')
  paused = false
  inHub = true
  view.lineup()
  audio.menu(true)
  menu.show()
  if (interrupted) menu.open('duel', true)
}
function toggle() {
  if (paused) resume()
  else pause()
}
function finishReplay() {
  if (match.phase !== 'goal') return
  if (match.duel) {
    room.skipReplay()
    release()
    return
  }
  replay = new Replay()
  match.finishGoal()
  release()
}
$('#skip').onclick = finishReplay
$('#pause').onclick = toggle
$('#guide').onclick = () => pause(true)
$('#menu').oncancel = (e) => {
  e.preventDefault()
  resume()
}
$('#resume').onclick = () => resume()
$('#again').onclick = () => startMatch(match.training ? 'match' : match.mode)
$('#practice').onclick = () => startMatch('practice')
$('#leave').onclick = () => leave()
function save() {
  persist()
  ballCam = profile.ballCam
  muted = profile.muted
  audio.configure()
  cameraLabel()
  $('#cam').style.color = ballCam ? '' : 'white'

  $('#waves').setAttribute('d', muted ? 'M16 9l6 6m-6 0 6-6' : 'M16 8q4 4 0 8m3-11q7 7 0 14')
}
$('#cam').onclick = () => {
  profile.ballCam = !ballCam
  save()
  audio.choice('camera')
}
$('#sound').onclick = () => {
  profile.muted = !muted
  save()
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return
  if (inHub) {
    if (
      ['Space', 'Enter', 'Escape', 'KeyH', 'KeyM', 'KeyQ', 'KeyE'].includes(e.code) ||
      e.code.startsWith('Arrow')
    ) {
      e.preventDefault()
      menu?.key(e.code)
    }
    return
  }
  if (e.code === 'Escape' && paused) return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    toggle()
    return
  }
  if (e.code === 'KeyH') {
    if (paused) resume()
    else pause(true)
    return
  }
  if (paused) return
  if (e.code === 'KeyC') $('#cam').click()
  if (e.code === 'KeyM') $('#sound').click()
  if (match.training && /^Digit[123]$/.test(e.code)) match.kickoff(Number(e.code.slice(-1)))
  if (e.code === 'KeyT' && match.training) match.kickoff()
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
  press(e.code)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  release()
  if (!inHub && !match.duel && (match.phase === 'play' || match.phase === 'goal')) pause()
})
// Mouse events fire for each button, including a jump while boost is held.
$('#game').onmousedown = (e) => {
  if (paused || inHub) return
  if (e.button === 0) press('MouseLeft')
  if (e.button === 2) press('MouseRight')
}
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) keys.delete('MouseLeft')
  if (e.button === 2) keys.delete('MouseRight')
})
window.oncontextmenu = (e) => e.preventDefault()
document.querySelectorAll('[data-code]').forEach((button) => {
  button.onpointerdown = (e) => {
    button.setPointerCapture(e.pointerId)
    press(button.dataset.code)
    button.classList.add('pressed')
  }
  button.onlostpointercapture = () => {
    keys.delete(button.dataset.code)
    button.classList.remove('pressed')
  }
})
const down = (...codes) => codes.some((k) => keys.has(k))
let pad,
  lastButtons = [],
  stick = '',
  repeatAt = 0
const button = (i) => !!pad?.buttons[i]?.pressed
const axis = (i) => analog(pad?.axes[i])
let padAllowed = true
function pollPad() {
  if (!padAllowed) return
  const previous = pad
  try {
    pad = activePad(navigator.getGamepads?.(), previous?.index)
  } catch (error) {
    // Embedded games may run in a frame without gamepad permissions.
    if (error.name !== 'SecurityError') throw error
    padAllowed = false
    pad = null
  }
  if (!!pad !== !!previous || pad?.id !== previous?.id || pad?.index !== previous?.index) {
    lastButtons = []
    stick = ''
    document.documentElement.dataset.pad = pad ? padType(pad) : ''
    localize()
  }
  if (!pad) return
  const tapped = (i) => button(i) && !lastButtons[i]
  const now = performance.now()
  const direction = inHub || paused ? stickDirection(pad, stick) : ''
  const navigate = direction && (direction !== stick || now >= repeatAt)
  if (navigate) repeatAt = now + (stick === direction ? 145 : 390)
  stick = direction
  if (navigate || pad.buttons.some((_, i) => tapped(i))) audio.init()
  if (inHub) {
    if (navigate) menu.key(direction, true)
    else
      for (const [i, code] of [
        [0, 'Enter'],
        [1, 'Escape'],
        [9, 'Enter'],
        [12, 'ArrowUp'],
        [13, 'ArrowDown'],
        [14, 'ArrowLeft'],
        [15, 'ArrowRight'],
        [4, 'KeyQ'],
        [5, 'KeyE'],
      ]) {
        if (tapped(i)) {
          menu.key(code, true)
          break
        }
      }
  } else if (tapped(9)) toggle()
  else if (paused) {
    if (tapped(0)) document.activeElement?.click()
    else if (tapped(1)) resume()
    else if (navigate || tapped(12) || tapped(13) || tapped(14) || tapped(15)) {
      const buttons = [...document.querySelectorAll('#menu button:not([hidden])')]
      const dir = tapped(12) || tapped(14) || direction === 'ArrowUp' || direction === 'ArrowLeft' ? -1 : 1
      buttons[(buttons.indexOf(document.activeElement) + dir + buttons.length) % buttons.length].focus()
    }
  } else if (!paused) {
    if (tapped(3)) $('#cam').click()
    if (tapped(0)) {
      if (replay.active) finishReplay()
      else jump = true
    }
    if (match.training) {
      if (tapped(8)) match.kickoff()
      if (tapped(14)) match.kickoff(1)
      if (tapped(12)) match.kickoff(2)
      if (tapped(15)) match.kickoff(3)
    }
  }
  lastButtons = pad.buttons.map((b) => b.pressed)
}
function player() {
  const steer = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft')
  const gas = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown')
  const padThrottle = analog((pad?.buttons[7]?.value ?? 0) - (pad?.buttons[6]?.value ?? 0), 0.07)
  const drift = down('ShiftLeft', 'ShiftRight') || button(2)
  const freeRoll = drift && !localCar().onGround
  return {
    throttle: gas || padThrottle,
    pitch: -gas || axis(1),
    steer: steer || axis(0),
    roll: down('KeyE') - down('KeyQ') || button(5) - button(4) || (freeRoll ? steer || axis(0) : 0),
    freeRoll,
    jump,
    held: down('Space', 'MouseRight') || button(0),
    boost: down('KeyB', 'MouseLeft') || button(1),
    drift,
  }
}

function drillTitle(index) {
  return tr(['TRENING', 'PROWADZENIE', 'PODANIE', 'LOB'], ['TRAINING', 'DRIBBLE', 'PASS', 'LOB'])[index]
}
function cameraLabel() {
  $('#cam span').textContent = ballCam ? tr('KAMERA PIŁKI', 'BALL CAM') : tr('KAMERA AUTA', 'CAR CAM')
}
function localize() {
  const type = document.documentElement.dataset.pad
  const labels = padLabels(type)
  const space = tr('Spacja', 'Space')
  const key = (name) => '<kbd>' + name + '</kbd>'
  cameraLabel()
  $('#cam kbd').textContent = type ? labels.camera : 'C'
  $('#cam').title = tr('Zmień kamerę', 'Switch camera') + ' (' + $('#cam kbd').textContent + ')'
  $('#guide').innerHTML = key('H') + ' ' + tr('Sterowanie', 'Controls')
  $('.scoreboard').setAttribute('aria-label', tr('Wynik', 'Score'))
  for (const [id, label, shortcut] of [
    ['sound', tr('Dźwięk', 'Sound'), 'M'],
    ['pause', tr('Pauza', 'Pause'), type ? labels.pause : 'Esc'],
  ]) {
    const button = $('#' + id)
    button.setAttribute('aria-label', label)
    button.title = label + ' (' + shortcut + ')'
  }
  $('#replay strong').textContent = tr('POWTÓRKA', 'REPLAY')
  $('#skip').innerHTML = tr('Pomiń ', 'Skip ') + key(type ? labels.jump : space)
  $('.pad-tips').innerHTML = [
    key(labels.gas),
    tr('Gaz', 'Gas'),
    key(labels.jump),
    tr('Skok', 'Jump'),
    key(labels.drift),
    'Drift',
    key(labels.boost),
    'Boost',
    key(labels.camera),
    tr('Kamera', 'Camera'),
  ].join(' ')
  $('#tips').innerHTML = [
    [key('WASD'), tr('Jazda', 'Drive')],
    [key(space), tr('Skok', 'Jump')],
    [key('Shift'), 'Drift'],
    [key(tr('LPM', 'LMB')), 'Boost'],
  ]
    .map((row) => '<div>' + row.join(' ') + '</div>')
    .join('')
  $('.touch [data-code="Space"]').textContent = tr('Skok', 'Jump')
  $('#menu .commands').innerHTML = controls(type)
  $('#callout').textContent = ''
  if (paused) describePause(showHelp)
}
function hud() {
  const time = match.overtime ? Math.floor(match.time) : Math.ceil(match.time)
  $('#blue').textContent = match.score[0]
  $('#orange').textContent = match.score[1]
  $('#clock').textContent =
    match.training || match.mode === 'golden'
      ? '∞'
      : (match.overtime ? '+' : '') + Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0')
  const solo = match.mode === 'striker'
  $('.scoreboard').classList.toggle('solo', solo)
  if (solo) $('#shot-clock i').style.transform = 'scaleX(' + Math.min(1, match.shotTime / 6) + ')'
  $('#mode').textContent = match.training
    ? drillTitle(match.drill)
    : match.overtime
      ? tr('DOGRYWKA', 'OVERTIME')
      : solo
        ? tr('STRZAŁ ', 'SHOT ') + match.shot
        : match.mode === 'match'
          ? ''
          : games[match.mode][0].toUpperCase()
  if (match.duel && !match.overtime)
    $('#mode').textContent = match.localTeam
      ? tr('TY  •  POMARAŃCZOWI', 'YOU  •  ORANGE')
      : tr('TY  •  NIEBIESCY', 'YOU  •  BLUE')
  if (match.teamSize > 1 && !match.overtime) {
    const mode = $('#mode')
    mode.textContent =
      match.teamSize + 'v' + match.teamSize + (mode.textContent ? '  •  ' + mode.textContent : '')
  }
  const { boost: fuel, demoTime } = localCar()
  if (demoTime > 0 && !replay.active)
    $('#mode').textContent = tr('POWRÓT ZA ', 'RESPAWN IN ') + Math.ceil(demoTime)
  $('#boost').textContent = Math.round(fuel)
  $('#fuelArc').style.strokeDasharray = fuel * 0.9 + ' 120'
  $('#tips').style.opacity = match.elapsed < 1.6 && !localCar().boosting ? 1 : 0
  $('#overlay').classList.toggle('replay', replay.active)
  $('#overlay').classList.toggle('has-pad', !!pad)
  $('.pad-tips').style.opacity = match.elapsed < 1.6 && !replay.active ? 1 : 0
  if (match.duel && match.reviewTicks > 0 && !replay.active) {
    $('#mode').textContent = tr('POWTÓRKA U INNYCH GRACZY', 'OTHER PLAYERS WATCHING REPLAY')
    $('#callout').textContent = ''
  } else if (match.phase === 'goal' && !replay.active) {
    if ($('#callout').childNodes.length) return
    $('#callout').style.color = match.scorer ? '#ff8b38' : '#72edff'
    $('#callout').innerHTML =
      (match.teamSize > 1
        ? match.scorer
          ? tr('GOL POMARAŃCZOWYCH', 'ORANGE SCORES')
          : tr('GOL NIEBIESKICH', 'BLUE SCORES')
        : match.duel
          ? match.scorer === match.localTeam
            ? tr('TWÓJ GOL!', 'YOU SCORED!')
            : tr('GOL RYWALA', 'OPPONENT SCORES')
          : match.scorer
            ? tr('GOL VIPERA', 'VIPER SCORES')
            : tr('GOL!', 'GOAL!')) +
      '<small>' +
      match.shotSpeed +
      ' KM/H</small>'
  } else $('#callout').textContent = ''
}
async function start() {
  const connection = connectActivity(profile, audio)
  await Promise.all([
    document.fonts.load('italic 900 60px Barlow', 'SLIPSTREAM'),
    document.fonts.load('700 60px "Barlow Condensed"'),
  ])
  activity = await connection
  if (activity) {
    window.addEventListener('pagehide', () => activity.persist(true))
    if (activity.session.context.launchMode === 'voice') {
      room = makeRoom(activity.session, {
        start: startDuel,
        replays: () => profile.replays,
        interrupt: () => leave(true),
        changed: (info) => menu?.lobby(info),
      })
    }
  }
  setLocale(profile.locale)
  localize()
  onLocaleChange(localize)
  view = await makeView($('#game'), match, profile)
  menu = makeMenu(profile, view, save, startMatch, audio.audition, room)
  $('#hub').addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (!button || !inHub) return
    const { prop, page } = button.dataset
    if (prop === 'color' || prop === 'skin') audio.choice('paint')
    else if (button.id === 'done' || button.id === 'back' || page === 'home') audio.choice('back')
    else audio.choice(prop)
  })
  const { draw } = view
  save()
  let last = performance.now(),
    acc = 0,
    t = 0
  function loop(now) {
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1))
    last = now
    pollPad()
    room?.pulse()
    if (inHub) {
      t += dt
      acc = 0
      const scored = view.preview(t, dt)
      audio.preview(menu.previewMode, scored)
    } else if (match.duel) {
      t += dt
      const notice = room.tick(dt, paused ? null : player())
      jump = false
      if ($('#race-count').textContent !== notice) $('#race-count').textContent = notice
      if (!finished) {
        const scene = replay.active ? replay.state : match
        draw(
          replay.active ? scene : (room.sample() ?? scene),
          t,
          dt,
          ballCam,
          !replay.active && (down('KeyR') || button(11)),
        )
        if (!paused) audio.update(scene, view.camera, notice)
        hud()
        match.events.length = 0
        if (match.phase === 'end') pause()
      }
    } else if (!paused) {
      t += dt
      if (!replay.active) acc += dt
      while (acc >= STEP) {
        if (match.phase === 'goal' && match.goalTime <= STEP && match.replays && profile.replays) {
          replay.start(match)
          if (replay.active) {
            acc = 0
            release()
            break
          }
        }
        const firstEvent = match.events.length
        if (acc < STEP * 2) frames.capture(match)
        match.step(player())
        if (match.replays && profile.replays) replay.record(match, firstEvent)
        jump = false
        acc -= STEP
      }
      if (replay.active) {
        const state = replay.advance(dt)
        draw(state, t, dt, ballCam, false)
        audio.update(state, view.camera)
        if (!replay.active) finishReplay()
      } else {
        draw(frames.sample(match, acc / STEP), t, dt, ballCam, down('KeyR') || button(11))
        audio.update(match, view.camera)
      }
      const countdown = match.countdown ?? ''
      if ($('#race-count').textContent !== countdown) $('#race-count').textContent = countdown
      hud()
      match.events.length = 0
      if (match.phase === 'end') pause()
    }
    requestAnimationFrame(loop)
  }
  loop(last)
  $('#load').style.opacity = 0
  setTimeout(() => $('#load').remove(), 500)
}
start().catch((e) => {
  console.error(e)
  $('#load small').textContent = tr(
    'Nie można uruchomić gry. Sprawdź obsługę WebGL 2.',
    'Unable to start. Check WebGL 2 support.',
  )
})
