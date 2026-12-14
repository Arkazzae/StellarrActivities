import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readProfile, saveProfile, recordResult, colors, storageKey } from '../src/profile.js'
import { Match } from '../src/game.js'

function storage(text = null) {
  return {
    getItem(key) {
      assert.equal(key, storageKey)
      return text
    },
    setItem(key, next) {
      assert.equal(key, storageKey)
      text = next
    },
  }
}
test('vehicle, skin, FX and preferences persist between sessions', () => {
  const local = storage()
  const p = {
    ...readProfile(local),
    model: 'atlas',
    skin: 'circuit',
    color: colors.Limonka,
    fx: 'prism',
    lowPower: true,
    mode: 'rush',
    locale: 'en',
    difficulty: 'hard',
    teamSize: 4,
    duration: 120,
    unlimitedBoost: true,
    musicVolume: 29,
    musicInGame: true,
  }
  assert.equal(saveProfile(p, local), true)
  assert.deepEqual(readProfile(local), p)
})
test('older profiles keep mute and career data and start with the default mix', () => {
  const p = readProfile(storage(JSON.stringify({ muted: true, goals: 117, xp: 880 })))
  assert.equal(p.muted, true)
  assert.equal(p.goals, 117)
  assert.equal(p.xp, 880)
  assert.equal(p.musicInGame, false)
  assert.equal(p.locale, 'auto')
  assert.deepEqual([p.teamSize, p.duration, p.unlimitedBoost], [1, 300, false])
  assert.deepEqual(
    [p.masterVolume, p.engineVolume, p.effectsVolume, p.crowdVolume, p.musicVolume],
    [80, 75, 85, 55, 45],
  )
})
test('audio levels including zero and full volume survive a mute cycle and reload', () => {
  const local = storage()
  const mix = { masterVolume: 100, engineVolume: 0, effectsVolume: 49, crowdVolume: 1, musicVolume: 0 }
  const p = { ...readProfile(local), ...mix, muted: true }
  assert.ok(saveProfile(p, local))
  assert.deepEqual(readProfile(local), p)
  const restored = readProfile(local)
  restored.muted = false
  assert.ok(saveProfile(restored, local))
  assert.deepEqual(readProfile(local), { ...p, muted: false })
})
test('invalid mix values are rejected independently of other channels', () => {
  const defaults = readProfile(storage())
  for (const key of ['masterVolume', 'engineVolume', 'effectsVolume', 'crowdVolume', 'musicVolume']) {
    for (const value of [-1, 101, 2.5, '50', null, false, {}]) {
      const mix = { masterVolume: 27, engineVolume: 35, effectsVolume: 90, crowdVolume: 0, musicVolume: 100 }
      const p = readProfile(storage(JSON.stringify({ ...mix, [key]: value })))
      assert.deepEqual(p, { ...defaults, ...mix, [key]: defaults[key] })
    }
  }
})
test('unavailable storage and malformed or incompatible preferences fall back safely', () => {
  const defaults = readProfile(storage())
  const blocked = {
    getItem() {
      throw Error()
    },
    setItem() {
      throw Error()
    },
  }
  assert.deepEqual(readProfile(blocked), defaults)
  assert.equal(saveProfile(defaults, blocked), false)
  assert.deepEqual(readProfile(storage('{')), defaults)
  const bad = {
    model: '__proto__',
    skin: 'constructor',
    fx: 'invalid',
    color: 1,
    goals: -99,
    xp: 2.5,
    mode: [],
    replays: 0,
    difficulty: null,
    musicInGame: 1,
    locale: 'de',
  }
  assert.deepEqual(readProfile(storage(JSON.stringify(bad))), defaults)
})
test('only completed games and challenges earn points, and striker results are separate', () => {
  const p = readProfile(storage())
  const match = new Match('golden')
  assert.equal(recordResult(p, match), 0)
  match.score = [1, 0]
  match.phase = 'end'
  assert.equal(recordResult(p, match), 115)
  const solo = new Match('striker')
  solo.phase = 'end'
  solo.score[0] = 4
  assert.equal(recordResult(p, solo), 110)
  solo.score[0] = 2
  recordResult(p, solo)
  const practice = new Match('practice')
  practice.phase = 'end'
  assert.equal(recordResult(p, practice), 0)
  assert.deepEqual([p.xp, p.goals, p.matches, p.wins, p.challenges, p.best], [305, 7, 1, 1, 2, 4])
})

test('match settings are restored as numeric choices and a strict boost toggle', () => {
  const local = storage()
  for (const teamSize of [1, 2, 3, 4]) {
    for (const duration of [120, 180, 300, 600]) {
      const match = { teamSize, duration, unlimitedBoost: teamSize > 1 }
      saveProfile(match, local)
      const restored = readProfile(local)
      for (const [k, v] of Object.entries(match)) assert.equal(restored[k], v)
    }
  }
  for (const teamSize of [0, 5, 1.5, '2', null, true, {}]) {
    saveProfile({ teamSize, duration: 180, unlimitedBoost: 'true' }, local)
    const p = readProfile(local)
    assert.deepEqual([p.teamSize, p.duration, p.unlimitedBoost], [1, 180, false])
  }
  for (const duration of [0, 1, 90, 121, 601, 120.5, '600', false, null, {}]) {
    saveProfile({ teamSize: 3, duration, unlimitedBoost: true }, local)
    const p = readProfile(local)
    assert.deepEqual([p.teamSize, p.duration, p.unlimitedBoost], [3, 300, true])
  }
})

test('camera stabilization defaults on and remembers the chosen turn speed within its range', () => {
  const local = storage()
  const profile = readProfile(local)
  assert.equal(profile.comfortCamera, true)
  assert.equal(profile.cameraPace, 85)
  for (const speed of [60, 85, 100, 59, 101, '72', null]) {
    saveProfile({ ...profile, comfortCamera: false, cameraPace: speed }, local)
    const saved = readProfile(local)
    assert.equal(saved.comfortCamera, false)
    assert.equal(saved.cameraPace, [60, 85, 100].includes(speed) ? speed : 85)
  }
})
