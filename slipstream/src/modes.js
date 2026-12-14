import { BALL, RIDE } from './field.js'

const durations = { match: 300, practice: 300, golden: 0, rush: 90, striker: 60 }

export function rules(mode, difficulty, config = {}) {
  // Keep the original new Match(true) training API for drills and replays.
  if (mode === true) mode = 'practice'
  if (typeof mode !== 'string' || !Object.hasOwn(durations, mode)) mode = 'match'
  if (difficulty !== 'easy' && difficulty !== 'hard') difficulty = 'normal'
  const teams = mode !== 'practice' && mode !== 'striker'
  const teamSize = teams && [1, 2, 3, 4].includes(config?.teamSize) ? config.teamSize : 1
  const duration =
    mode === 'match' && [120, 180, 300, 600].includes(config?.duration) ? config.duration : durations[mode]
  return {
    mode,
    teamSize,
    duration,
    difficulty,
    time: duration,
    training: mode === 'practice',
    replays: mode !== 'practice' && mode !== 'striker',
    unlimitedBoost: !teams || mode === 'rush' || (mode === 'match' && config?.unlimitedBoost === true),
  }
}

// Car position, heading towards the orange goal, ball position and pass
// velocity. Mirror the sequence on its second lap for opposite-foot shots.
// Angles are measured from the -Z axis, positive towards the left touchline.
const chances = [
  // A low return down the middle, followed by two rolling crosses.
  [0, -31, 0, 0, BALL, -65, 0, 0, 6],
  [9, -32, 12, -5, BALL, -48, 9.5, 0, 1],
  [-11, -30, -15, 4, BALL, -48, -11, 0, 2],
  // A dropping ball, a diagonal cutback and a through ball.
  [0, -32, 0, 0, 7.5, -52, 0, 0, 3.2],
  [14, -34, 20, 17, BALL, -56, -8, 0, 6],
  [-7, -27, -10, -6, BALL, -42, 1, 0, -5],
  // A bouncing cross and a quicker strike from just outside the box.
  [-10, -29, -13, -14, 5, -55, 7, 1, 5],
  [4, -41, 5, 1, BALL, -58, 2, 0, 8],
]

export function serve(player, ball, shot) {
  const index = (shot - 1) % chances.length
  const side = Math.floor((shot - 1) / chances.length) % 2 ? -1 : 1
  const [x, z, angle, bx, by, bz, vx, vy, vz] = chances[index]
  player.p.set(x * side, RIDE, z)
  player.q.setFromAxisAngle(player.normal, (angle * side * Math.PI) / 180)
  ball.p.set(bx * side, by, bz)
  ball.v.set(vx * side, vy, vz)
  if (by === BALL) ball.spin.set(vz / BALL, 0, (-vx * side) / BALL).clampLength(0, 6)
}
