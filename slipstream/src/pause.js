import './pause.css'
import { icon, highlight, settingsFields, showRange, languages, options } from './menu.js'
import { t, setLocale } from './i18n.js'
import { controls, padLabels } from './gamepad.js'
import { getTrackTitle } from './music.js'
import { games, bodies, drills } from './profile.js'

const dialog = document.querySelector('#menu')
const $ = (selector) => dialog.querySelector(selector)
const pad = () => document.documentElement.dataset.pad
function key(label) {
  const kbd = document.createElement('kbd')
  kbd.textContent = label
  return kbd
}
const size = (m) => m.teamSize + 'v' + m.teamSize
const team = (side) => (side ? t('Pomarańczowi', 'Orange') : t('Niebiescy', 'Blue'))
const text = (element, value) => {
  if (element.textContent !== value) element.textContent = value
}

export function makePause(profile, { save, resume, start, leave, audio, refresh, drivers }) {
  let page, match, reward, device, last, track
  const body = $('#pause-body')
  const board = $('#pause-summary')
  const mixer = $('#pause-mixer')
  const guide = $('#pause-guide')
  const nav = $('nav')
  const fields = () =>
    [...dialog.querySelectorAll('button,input')].filter((el) => el.getClientRects().length && !el.disabled)

  function setButton(id, label, symbol, hide = false) {
    const b = $('#' + id)
    b.hidden = hide
    b.innerHTML = icon(symbol) + '<span>' + label + '</span>' + icon('next')
  }
  function tool(id, glyph, label) {
    const b = $('#' + id)
    b.innerHTML = icon(glyph)
    b.title = label
    b.setAttribute('aria-label', label)
  }
  function head() {
    tool(
      'pause-sound',
      profile.muted ? 'muted' : 'sound',
      profile.muted ? t('Włącz dźwięk', 'Unmute') : t('Wycisz', 'Mute'),
    )
    tool(
      'pause-screen',
      document.fullscreenElement ? 'shrink' : 'expand',
      document.fullscreenElement
        ? t('Opuść pełny ekran', 'Exit full screen')
        : t('Pełny ekran', 'Full screen'),
    )
    $('#pause-screen').hidden = !document.fullscreenEnabled
    tool('pause-back', 'back', t('Wstecz', 'Back'))
    dialog.classList.toggle('still', profile.still)
  }
  document.addEventListener('fullscreenchange', () => {
    if (dialog.open) head()
  })

  function renderBoard() {
    const challenge = match.mode === 'striker'
    const end = match.phase === 'end'
    const format = match.training ? t('Trening', 'Training') : games[match.mode][0]
    const score = match.score.join(' – ')
    const xp = '+' + reward + t(' PD', ' XP')
    const clock = document.querySelector('#clock').textContent
    const versus = !match.training && !challenge
    const mode = versus ? (match.overtime ? t('Dogrywka', 'Overtime') : format) + ' / ' + size(match) : format
    const lead = match.training
      ? drills()[match.drill][0]
      : challenge
        ? t('Gole ', 'Goals ') + match.score[0]
        : score
    text($('#compact-score'), mode + '    ' + lead + (match.training ? '' : '    ' + (end ? xp : clock)))
    text($('#pause-heading'), mode)
    board.replaceChildren()
    const info = document.createElement('span')
    info.id = 'scoreline'
    info.textContent = mode + '   ' + lead + (end ? '   ' + xp : '')
    board.append(info)
    if (match.training) {
      const section = document.createElement('div')
      section.className = 'practice-list'
      drills().forEach(([name, detail, glyph], index) => {
        const b = document.createElement('button')
        b.innerHTML = icon(glyph) + '<span>' + name + '<small>' + detail + '</small></span>' + icon('next')
        b.setAttribute('aria-pressed', String(index === match.drill))
        b.onclick = () => start('practice', index)
        section.append(b)
      })
      board.append(section)
    } else if (challenge) {
      const stats = document.createElement('div')
      stats.className = 'attempt'
      for (const [name, value] of [
        [t('Gole', 'Goals'), match.score[0]],
        [t('Rekord', 'Best'), profile.best],
        [t('Czas', 'Time'), clock],
      ]) {
        const col = document.createElement('div')
        const stat = document.createElement('strong')
        stat.textContent = value
        col.append(stat, name)
        stats.append(col)
      }
      board.append(stats)
    } else {
      const scorebar = document.createElement('div')
      scorebar.className = 'match-strip'
      for (const side of [0, 1]) {
        const emblem = document.querySelector(side ? '.score.orange svg' : '.score.cyan svg').cloneNode(true)
        const box = document.createElement('div')
        box.append(emblem, String(match.score[side]))
        scorebar.append(box)
        if (!side) {
          const time = document.createElement('time')
          time.textContent = clock
          scorebar.append(time)
        }
      }
      board.append(scorebar)
      const list = document.createElement('div')
      list.className = 'team-lists'
      const roster = drivers()
      for (const side of [0, 1]) {
        const column = document.createElement('section')
        const title = document.createElement('h3')
        title.textContent = team(side)
        column.append(title)
        for (let i = side; i < roster.length; i += 2) {
          const entry = roster[i]
          const row = document.createElement('div')
          const local = i === (match.localSlot ?? 0)
          const bot = !local && !match.names?.[i]
          const label = document.createElement('b')
          label.dir = 'auto'
          label.textContent = local ? t('Ty', 'You') : entry.name
          const car = document.createElement('small')
          car.textContent = (bot ? 'BOT / ' : '') + bodies[entry.model]
          row.append(label, car)
          if (local) row.className = 'mine'
          column.append(row)
        }
        list.append(column)
      }
      board.append(list)
    }
    if (end) {
      const earned = document.createElement('div')
      earned.className = 'earned'
      earned.innerHTML =
        icon('trophy') +
        '<strong>' +
        xp +
        '</strong><span>' +
        t('Poziom ', 'Level ') +
        (1 + Math.floor(profile.xp / 500)) +
        '</span><progress max="500" value="' +
        (profile.xp % 500) +
        '"></progress>'
      board.append(earned)
    }
  }

  function tick(force = false) {
    if (!dialog.open) return
    const next =
      getTrackTitle() + profile.muted + profile.musicInGame + profile.musicVolume + profile.masterVolume
    if (force || track !== next) {
      track = next
      const playing =
        !profile.muted &&
        profile.musicVolume &&
        profile.masterVolume &&
        (match.phase === 'end' || profile.musicInGame)
      $('#pause-track').innerHTML =
        icon(profile.muted ? 'muted' : 'sound') +
        (playing ? getTrackTitle() : t('Dźwięk i muzyka', 'Audio and music'))
    }
    if (page !== 'main' && page !== 'board') return
    const status = document.querySelector('#clock').textContent + ':' + match.score.join('-') + match.phase
    if (force || status !== last) {
      last = status
      renderBoard()
    }
  }

  function labels() {
    const end = match.phase === 'end'
    const challenge = match.mode === 'striker'
    const online = match.duel
    const side = match.localTeam ?? 0
    const won = match.score[side] > match.score[1 - side]
    const title = end
      ? challenge
        ? t('Koniec próby', 'Attempt complete')
        : won
          ? t('Wygrana!', 'Victory!')
          : t('Przegrana', 'Defeat')
      : online
        ? t('Mecz trwa', 'Match live')
        : t('Pauza', 'Paused')
    $('#title').textContent = title
    dialog.dataset.state = end ? 'results' : online ? 'live' : 'pause'
    $('.pause-venue').innerHTML = icon('orbit') + 'Orbital 07'
    setButton(
      'resume',
      end
        ? online
          ? t('Wróć do lobby', 'Back to lobby')
          : t('Zagraj ponownie', 'Play again')
        : t('Wróć do gry', 'Resume'),
      'play',
    )
    setButton('pause-settings', t('Ustawienia', 'Settings'), 'gear')
    setButton('pause-controls', t('Sterowanie', 'Controls'), 'keys')
    setButton(
      'pause-board',
      match.training ? t('Ćwiczenia', 'Drills') : t('Podsumowanie', 'Match summary'),
      'trophy',
    )
    setButton(
      'again',
      match.training
        ? t('Nowy mecz', 'New match')
        : challenge
          ? t('Nowa próba', 'Try again')
          : t('Zacznij od nowa', 'Restart'),
      'reset',
      end || online,
    )
    setButton(
      'practice',
      match.training ? t('Ustaw piłkę od nowa', 'Reset ball') : t('Trening', 'Training'),
      'aim',
      !!online,
    )
    setButton(
      'leave',
      online && !end ? t('Opuść mecz', 'Leave match') : t('Menu główne', 'Main menu'),
      'exit',
    )
    head()
  }

  function renderControls() {
    $('.commands').innerHTML = controls(device)
    for (const row of guide.querySelectorAll('.training')) row.hidden = !match.training
  }
  function show(next, focus = true) {
    page = next
    dialog.dataset.page = page
    const settings = page === 'settings'
    const help = page === 'controls'
    const extra = settings || help
    guide.hidden = !help
    mixer.hidden = !settings
    board.hidden = extra
    $('#pause-back').hidden = page === 'main'
    for (const id of ['settings', 'controls', 'board'])
      $('#pause-' + id).setAttribute('aria-expanded', String(page === id))
    $('#pause-options').innerHTML = settings ? languages() : ''
    if (settings) {
      $('#pause-heading').textContent = t('Ustawienia', 'Settings')
      mixer.innerHTML = settingsFields('pause-')
      for (const input of mixer.querySelectorAll('input')) {
        input.value = profile[input.dataset.range]
        showRange(input)
      }
      highlight($('#pause-pane'), profile)
    } else mixer.replaceChildren()
    if (help) {
      $('#pause-heading').textContent = t('Sterowanie', 'Controls')
      $('#pause-options').innerHTML = options(
        { keyboard: t('Klawiatura', 'Keyboard'), ps: 'PS4', xbox: 'Xbox' },
        'device',
      )
      highlight($('#pause-pane'), { device })
    }
    renderControls()
    const hint = padLabels(pad())
    const back = page === 'main' ? $('#resume span').textContent : t('Wstecz', 'Back')
    $('#pause-keys').replaceChildren(
      key(pad() ? '↕' : '↑ ↓'),
      t(' Wybór', ' Select'),
      key(pad() ? hint.confirm : 'Enter'),
      t(' Zatwierdź', ' Confirm'),
      key(pad() ? hint.back : 'Esc'),
      ' ' + back,
    )
    body.scrollTop = 0
    tick(true)
    if (focus) {
      const first =
        page === 'main'
          ? $('#resume')
          : settings
            ? mixer.querySelector('button')
            : help
              ? $('#pause-options [aria-pressed="true"]')
              : $('#pause-back')
      first.focus({ preventScroll: true })
    }
  }
  function open(m, earned, help) {
    match = m
    reward = earned
    device = pad() || 'keyboard'
    labels()
    if (!dialog.open) dialog.showModal()
    show(help ? 'controls' : 'main')
    nav.scrollTop = 0
  }
  function localize() {
    if (!dialog.open) return
    const previous = document.activeElement
    const index = fields().indexOf(previous)
    const scroll = body.scrollTop
    device = pad() || device
    labels()
    show(page, false)
    body.scrollTop = scroll
    fields()[index]?.focus({ preventScroll: true })
  }
  function back() {
    if (page === 'main') return resume()
    const id = page
    show('main', false)
    $('#pause-' + id).focus()
    audio.choice('back')
  }
  function toggle(setting) {
    profile[setting] = !profile[setting]
    save()
    if (setting === 'lowPower') refresh()
    head()
    if (page === 'settings') highlight($('#pause-pane'), profile)
    tick(true)
  }
  function move(code) {
    const active = document.activeElement
    const horizontal = code === 'ArrowRight' || code === 'ArrowLeft'
    const dir = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1
    if (horizontal && active.dataset.range) {
      active.value = active.valueAsNumber + dir * 5
      active.dispatchEvent(new Event('input', { bubbles: true }))
      return
    }
    const group = active.closest('.select-list')
    if (group && horizontal) {
      const options = [...group.querySelectorAll('button')]
      options[(options.indexOf(active) + dir + options.length) % options.length].focus()
      return
    }
    if (horizontal && dir < 0 && page !== 'main') return back()
    let items = fields().filter((el) => !el.closest('.pause-head,.pause-foot'))
    if (page === 'main' && nav.contains(active) && !horizontal) items = items.filter((el) => nav.contains(el))
    if (page !== 'main' && !nav.contains(active)) items = items.filter((el) => !nav.contains(el))
    const i = items.indexOf(active)
    items[(i + dir + items.length) % items.length]?.focus()
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  dialog.onkeydown = (e) => {
    if (e.code.startsWith('Arrow')) {
      if (e.target.dataset.range && ['ArrowLeft', 'ArrowRight'].includes(e.code)) return
      e.preventDefault()
      move(e.code)
    }
  }
  dialog.onclick = (e) => {
    const button = e.target.closest('button')
    if (!button) return
    const { prop, value, setting } = button.dataset
    if (button.id === 'resume') return resume()
    if (button.id === 'leave') return leave()
    if (button.id === 'again') return start(match.training ? 'match' : match.mode)
    if (button.id === 'practice') return start('practice')
    if (button.id === 'pause-back') return back()
    if (button.id === 'pause-screen') return document.querySelector('#fullscreen').click()
    if (button.id === 'pause-sound') return toggle('muted')
    if (setting) toggle(setting)
    else if (prop === 'locale') {
      profile.locale = value
      setLocale(value)
      save()
      highlight($('#pause-pane'), profile)
    } else if (prop === 'device') {
      device = value
      renderControls()
      highlight($('#pause-pane'), { device })
    } else if (button.id.startsWith('pause-')) {
      const next = button.id === 'pause-track' ? 'settings' : button.id.slice(6)
      if (page === next) return back()
      if (next === 'controls') device = pad() || 'keyboard'
      show(next)
    }
    audio.choice('select')
  }
  dialog.oninput = ({ target }) => {
    if (!target.dataset.range) return
    profile[target.dataset.range] = target.valueAsNumber
    showRange(target)
    save()
  }
  return {
    open,
    localize,
    tick,
    move,
    back,
    close() {
      dialog.close()
      mixer.replaceChildren()
      $('#pause-options').replaceChildren()
    },
  }
}
