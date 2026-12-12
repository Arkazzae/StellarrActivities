import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as afterWrite } from 'node:timers/promises'
import { readProfile, recordResult } from '../src/profile.js'
import { progressStore } from '../src/stellarr.js'

test('private profiles load validated fields and queue only the last change during a write', async () => {
  let finish
  const saves = [],
    failures = []
  const account = {
    load: async () => ({ revision: 8, data: { profile: { model: 'atlas', skin: 'unexpected', xp: 950 } } }),
    save: async (data, revision) => {
      saves.push([data.profile.xp, revision])
      if (saves.length === 1)
        await new Promise((resolve) => {
          finish = resolve
        })
      return revision + 1
    },
  }
  const p = readProfile()
  p.muted = true
  const persist = await progressStore(account, p, (f) => failures.push(f))
  assert.equal(p.model, 'atlas')
  assert.equal(p.skin, 'rally')
  assert.equal(p.muted, false)
  persist(true)
  assert.equal(saves.length, 0)
  p.xp++
  persist(true)
  p.xp++
  persist(true)
  p.xp++
  persist(true)
  assert.deepEqual(saves, [[951, 8]])
  finish()
  await afterWrite()
  assert.deepEqual(saves, [
    [951, 8],
    [953, 9],
  ])
  assert.deepEqual(failures, [false, false])
})

test('a failed read cannot overwrite stored progress with local defaults', async () => {
  let failed = false
  const persist = await progressStore(
    {
      load: async () => {
        throw Error('offline')
      },
      save: async () => assert.fail('write after load error'),
    },
    readProfile(),
    (result) => (failed = result),
  )
  persist(true)
  assert.equal(failed, true)
})

test('career credits goals, wins and experience to the local driver on either team', () => {
  const p = readProfile(),
    m = { phase: 'end', mode: 'match', score: [1, 3], localTeam: 1 }
  assert.equal(recordResult(p, m), 145)
  assert.equal(p.goals, 3)
  assert.equal(p.wins, 1)
  assert.equal(recordResult(p, { ...m, localTeam: 0 }), 65)
  assert.equal(p.goals, 4)
  assert.equal(p.wins, 1)
})
