import { bindLocale } from './i18n.js'
import { readProfile } from './profile.js'

// The launcher supplies this module from the activity origin. No dependency
// on a server or even localStorage in the self-contained build.
const sdkUrl = '/_stellarr/sdk/v1.js'
export async function connectActivity(profile, audio) {
  if (window.parent === window) return null
  let session
  try {
    const sdk = await import(/* @vite-ignore */ sdkUrl)
    session = await sdk.connect({})
  } catch (error) {
    console.warn('Stellarr unavailable, switching to local play.', error)
    return null
  }
  bindLocale(session)
  session.media.volume.subscribe((gain) => audio.setVolume(gain))
  session.shell?.dock?.subscribe(({ visible, height }) => {
    document.documentElement.style.setProperty('--dock', (visible ? height : 0) + 'px')
  })
  const persist = await progressStore(session.progress, profile, (failed) => {
    document.querySelector('#hub').classList.toggle('no-save', failed)
  })
  return { session, persist }
}

// One revision in flight. Coalesce slider and garage changes and never
// overwrite a newer save made by another active frame.
export async function progressStore(progress, profile, failure) {
  let revision,
    sent,
    latest,
    timer,
    busy = false
  try {
    const stored = await progress.load()
    revision = stored.revision
    const saved = stored.data?.profile
    Object.assign(profile, readProfile({ getItem: () => JSON.stringify(saved) }))
    sent = JSON.stringify(profile)
  } catch {
    failure(true)
    return () => {}
  }
  async function flush() {
    if (busy || latest === sent) return
    const value = latest
    busy = true
    try {
      revision = await progress.save({ profile: JSON.parse(value) }, revision)
      sent = value
      failure(false)
    } catch {
      failure(true)
    } finally {
      busy = false
      if (value !== latest) void flush()
    }
  }
  return (immediate = false) => {
    latest = JSON.stringify(profile)
    clearTimeout(timer)
    if (immediate) void flush()
    else timer = setTimeout(flush, 300)
  }
}
