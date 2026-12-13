import { gain } from './sound-kit.js'

const album = [
  { title: 'Euphoric Ascent', url: './euphoric-ascent.ogg' },
  { title: 'Where the Colors Change', url: './where-the-colors-change.ogg' },
  { title: 'We Come Alive', url: './we-come-alive.ogg' },
]

let current = 0
export const getTrackTitle = () => album[current].title

// One streaming source keeps the whole album out of the decoded audio heap.
// The element stays connected to the same limiter and Stellarr volume control.
export function soundtrack(ctx, master, profile) {
  const song = new Audio()
  song.crossOrigin = 'anonymous'
  song.preload = 'none'
  const fader = gain(master)
  ctx.createMediaElementSource(song).connect(fader)
  let place = 'menu',
    ducked = false,
    index = -1
  let inGame = false
  let playing = false,
    timer,
    request = 0
  const failed = new Set()

  function select(next) {
    if (failed.has(next)) next = album.findIndex((_, i) => !failed.has(i))
    if (next === index || next < 0) return
    index = next
    request++
    playing = false
    song.src = album[index].url
    current = index
    const label = document.getElementById('now-playing')
    if (label) label.textContent = getTrackTitle()
  }

  function update(next = place, preview = ducked) {
    const match = next === 'match'
    if ((next === 'results' && place !== next) || (match && profile.musicInGame && !inGame)) select(1)
    inGame = match && profile.musicInGame
    place = next
    ducked = preview
    const play =
      (!match || profile.musicInGame) &&
      !profile.muted &&
      !document.hidden &&
      profile.masterVolume > 0 &&
      profile.musicVolume > 0 &&
      !failed.has(index)
    const level = ducked ? 0.19 : match ? 0.26 : 0.47
    const target = play ? (level * profile.musicVolume) / 100 : 0
    fader.gain.setTargetAtTime(target, ctx.currentTime, play && !ducked ? 0.12 : 0.055)
    if (playing === play) return
    playing = play
    const id = ++request
    clearTimeout(timer)
    if (!play) {
      timer = setTimeout(() => song.pause(), 340)
      return
    }
    song.play().catch((error) => {
      if (id !== request) return
      playing = false
      // Browser gesture policies can be retried on the next key or click.
      if (error.name === 'NotAllowedError' || error.name === 'AbortError') return
      console.warn('Soundtrack unavailable', album[index].title, error)
      failed.add(index)
      select((index + 1) % album.length)
      update()
    })
  }
  song.addEventListener('ended', () => {
    select((index + 1) % album.length)
    playing = false
    update()
  })
  select(0)
  return update
}
