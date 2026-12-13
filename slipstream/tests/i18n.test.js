import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { manifestOf } from '../node_modules/@stellarr/sdk/dev/files.js'
import { bindLocale, locale, onLocaleChange, setLocale, t } from '../src/i18n.js'
import { readProfile } from '../src/profile.js'
import { progressStore } from '../src/stellarr.js'

test('standalone defaults to Polish and saved language preferences override the SDK only for this player', async () => {
  assert.equal(locale(), 'pl')
  assert.equal(t('Graj', 'Play'), 'Graj')
  const profile = readProfile()
  assert.equal(profile.locale, 'auto')
  const saved = []
  const persist = await progressStore(
    {
      load: async () => ({ revision: 1, data: { profile: { locale: 'en' } } }),
      save: async (data, revision) => {
        saved.push(data.profile.locale)
        return revision + 1
      },
    },
    profile,
    () => {},
  )
  const release = bindLocale({ context: { locale: 'pl-PL' } })
  setLocale(profile.locale)
  assert.equal(t('Graj', 'Play'), 'Play')
  profile.locale = 'auto'
  setLocale(profile.locale)
  persist(true)
  assert.equal(locale(), 'pl')
  assert.deepEqual(saved, ['auto'])
  release()
})

test('the live SDK locale changes only the automatic language and preserves the latest regional tag', () => {
  let language = 'EN-gb'
  let notify
  const received = []
  const unsubscribe = onLocaleChange((next) => received.push(next))
  const release = bindLocale({
    context: { locale: 'pl' },
    locale: {
      get: () => language,
      subscribe(fn) {
        notify = (next) => fn((language = next))
        fn(language)
        return () => {
          notify = null
        }
      },
    },
  })
  assert.equal(locale(), 'en')
  notify('en-US')
  notify('PL-pl')
  setLocale('pl')
  notify('en')
  assert.equal(locale(), 'pl')
  setLocale('auto')
  assert.equal(locale(), 'en')
  notify('de')
  assert.equal(locale(), 'pl')
  unsubscribe()
  notify('en')
  assert.deepEqual(received, ['en', 'pl', 'en', 'pl'])
  release()
  assert.equal(notify, null)
  assert.equal(locale(), 'pl')
})

test('the SDK accepts a single bilingual listing for both launch modes', () => {
  const manifest = manifestOf(readFileSync(new URL('../public/stellarr.json', import.meta.url)))
  assert.deepEqual(manifest.launchModes, ['voice', 'personal'])
  assert.match(manifest.description, /solo .*ze znajomymi/)
  assert.match(manifest.description, /join friends/)
  assert.equal(manifest.seats, 8)
})
