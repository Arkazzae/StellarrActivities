import test from 'node:test'
import { strict as assert } from 'node:assert'
import { Match, STEP } from '../src/game.js'
import { matchSignals } from '../src/signals.js'

function recorder() {
  const update = matchSignals()
  const sounds = []
  return {
    sounds,
    sample(match) {
      // A render can visit a simulation frame twice, including after a pause.
      for (let i = 0; i < 2; i++) update(match, (kind) => sounds.push(kind))
    },
  }
}

test('match signals are edge triggered, including when boost runs out under a held button', () => {
  const { sounds, sample } = recorder()
  const match = new Match()
  match.cars[0].boost = 0.6
  sample(match)
  for (let i = 0; i < 30; i++) {
    match.step({ boost: true })
    sample(match)
  }
  assert.deepEqual(sounds, ['kickoff', 'empty'])
  match.phase = 'goal'
  sample(match)
  sample({ ...match, phase: 'replay' })
  match.kickoff()
  sample(match)
  match.step({ throttle: 1 })
  sample(match)
  assert.deepEqual(sounds, ['kickoff', 'empty', 'replay', 'kickoff'])
})

test('one tick per second at the end of regulation, one overtime signal, no counting up', () => {
  const { sounds, sample } = recorder()
  const match = new Match('rush')
  // Keep the ball on the ground through zero so the clock decides the round.
  match.cars.length = 1
  match.time = 5 + STEP
  match.phase = 'play'
  sample(match)
  for (let i = 0; i < 602; i++) {
    match.step({})
    sample(match)
  }
  assert.ok(match.overtime)
  assert.deepEqual(sounds, [...Array(5).fill('tick'), 'overtime'])
  match.step({ throttle: 1 })
  sample(match)
  for (let i = 0; i < 400; i++) {
    match.step({})
    sample(match)
  }
  assert.equal(sounds.length, 7)
  assert.equal(sounds.at(-1), 'kickoff')
})

test('no invented countdown during drills or golden goal', () => {
  for (const mode of ['practice', 'golden']) {
    const { sounds, sample } = recorder()
    const match = new Match(mode)
    sample(match)
    match.step({ jump: true })
    sample(match)
    assert.deepEqual(sounds, mode === 'practice' ? [] : ['kickoff'])
  }
})

test('a restart plays three ticks and a single start cue while the round clock is frozen', () => {
  const { sounds, sample } = recorder()
  const match = new Match()
  match.finishGoal()
  sample(match)
  for (let tick = 0; tick < 360; tick++) {
    match.step({})
    sample(match)
  }
  assert.equal(match.time, 300)
  assert.deepEqual(sounds, ['tick', 'tick', 'tick', 'kickoff'])
})
