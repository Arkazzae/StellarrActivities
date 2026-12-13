export const bodies = { pulsar: 'Pulsar', vector: 'Vector', atlas: 'Atlas' }
export const paints = { stock: 'Fabryczny', rally: 'Rajdowy', circuit: 'Obwód', nova: 'Supernowa' }
export const finishes = { ion: 'Jony', solar: 'Słońce', prism: 'Pryzmat', plasma: 'Plazma' }
export const colors = {
  Kobalt: 0x075aff,
  Lód: 0x00ceff,
  Mięta: 0x14d69b,
  Limonka: 0xb3ed21,
  Złoto: 0xffbc0f,
  Koral: 0xff3439,
  Fuksja: 0xf72891,
  Ametyst: 0x8440fe,
  Perła: 0xe9f3ff,
  Grafit: 0x202c44,
}
export const games = {
  match: ['Klasyczny', '5 min · Pojedynek z Viperem', 'ball'],
  rush: ['Turbo', '90 s · Nieskończony boost', 'bolt'],
  golden: ['Złoty gol', 'Pierwszy gol kończy mecz', 'trophy'],
  striker: ['Napastnik', '60 s · Strzel jak najwięcej goli', 'aim'],
}
export const levels = { easy: 'Łatwy', normal: 'Normalny', hard: 'Trudny' }
export const drills = [
  ['Swobodny', 'Puste boisko i pełny boost', 'ball'],
  ['Prowadzenie', 'Utrzymaj piłkę na masce', 'car'],
  ['Podanie', 'Przyjmij piłkę i uderz na bramkę', 'aim'],
  ['Lob', 'Przechwyć wysoką piłkę w locie', 'bolt'],
]
export const teamSizes = [1, 2, 3, 4]
export const storageKey = 'slipstream.profile.v1'
const initial = {
  model: 'pulsar',
  skin: 'rally',
  color: colors.Kobalt,
  fx: 'ion',
  difficulty: 'normal',
  mode: 'match',
  muted: false,
  masterVolume: 80,
  engineVolume: 75,
  effectsVolume: 85,
  crowdVolume: 55,
  musicVolume: 45,
  musicInGame: false,
  lowPower: false,
  ballCam: true,
  replays: true,
  still: false,
  goals: 0,
  wins: 0,
  matches: 0,
  challenges: 0,
  best: 0,
  xp: 0,
}
export function readProfile(storage) {
  const profile = { ...initial }
  try {
    const data = JSON.parse((storage ?? window.localStorage).getItem(storageKey))
    if (!data) return profile
    for (const [key, value] of Object.entries(initial)) {
      if (typeof value === 'boolean' && typeof data[key] === 'boolean') profile[key] = data[key]
      if (typeof value === 'number' && Number.isSafeInteger(data[key]) && data[key] >= 0) {
        if (key.endsWith('Volume') && data[key] > 100) continue
        profile[key] = data[key]
      }
    }
    for (const [key, allowed] of Object.entries({
      model: bodies,
      skin: paints,
      fx: finishes,
      difficulty: levels,
      mode: games,
    })) {
      if (typeof data[key] === 'string' && Object.hasOwn(allowed, data[key])) profile[key] = data[key]
    }
    if (!Object.values(colors).includes(profile.color)) profile.color = initial.color
  } catch {
    /* Play with defaults if private storage isn't accessible. */
  }
  return profile
}
export function saveProfile(profile, storage) {
  try {
    ;(storage ?? window.localStorage).setItem(storageKey, JSON.stringify(profile))
    return true
  } catch {
    return false
  }
}
export function recordResult(p, match) {
  if (match.phase !== 'end' || match.training) return 0
  const team = match.localTeam ?? 0
  const ours = match.score[team],
    theirs = match.score[1 - team]
  const challenge = match.mode === 'striker'
  if (challenge) {
    p.challenges++
    p.best = Math.max(p.best, ours)
  } else {
    p.matches++
    if (ours > theirs) p.wins++
  }
  p.goals += ours
  const award = 50 + ours * 15 + (!challenge && ours > theirs ? 50 : 0)
  p.xp += award
  return award
}
