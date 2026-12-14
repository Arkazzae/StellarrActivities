import { t } from './i18n.js'

// Keep the saved keys independent of the displayed language.
function names(entries) {
  const values = {}
  for (const [id, [pl, en]] of Object.entries(entries))
    Object.defineProperty(values, id, { enumerable: true, get: () => t(pl, en) })
  return values
}

export const bodies = { pulsar: 'Pulsar', vector: 'Vector', atlas: 'Atlas' }
export const paints = names({
  stock: ['Fabryczny', 'Factory'],
  rally: ['Rajdowy', 'Rally'],
  circuit: ['Obwód', 'Circuit'],
  nova: ['Supernowa', 'Supernova'],
})
export const finishes = names({
  ion: ['Jony', 'Ion'],
  solar: ['Słońce', 'Solar'],
  prism: ['Pryzmat', 'Prism'],
  plasma: ['Plazma', 'Plasma'],
})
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
  get match() {
    return [t('Klasyczny', 'Classic'), t('Czas i boost do wyboru', 'Set time and boost'), 'ball']
  },
  get rush() {
    return ['Turbo', t('90 s · Boost bez limitu', '90 s · Unlimited boost'), 'bolt']
  },
  get golden() {
    return [t('Złoty gol', 'Golden Goal'), t('Pierwszy gol wygrywa', 'First goal wins'), 'trophy']
  },
  get striker() {
    return [t('Napastnik', 'Striker'), t('60 s · Strzelaj gole', '60 s · Score goals'), 'aim']
  },
}
export const teamSizes = [1, 2, 3, 4]
export const matchDurations = [120, 180, 300, 600]
export const levels = names({
  easy: ['Łatwy', 'Easy'],
  normal: ['Normalny', 'Normal'],
  hard: ['Trudny', 'Hard'],
})
export const locales = { auto: 'Auto', pl: 'PL', en: 'EN' }
export const drills = () => [
  [t('Swobodny', 'Free Play'), t('Puste boisko i pełny boost', 'Empty field and unlimited boost'), 'ball'],
  [t('Prowadzenie', 'Dribbling'), t('Utrzymaj piłkę na masce', 'Balance the ball on your hood'), 'car'],
  [t('Podanie', 'Passing'), t('Przyjmij piłkę i uderz na bramkę', 'Control the pass and shoot'), 'aim'],
  ['Lob', t('Przechwyć wysoką piłkę w locie', 'Intercept a high ball in the air'), 'bolt'],
]
export const storageKey = 'slipstream.profile.v1'
const initial = {
  model: 'pulsar',
  skin: 'rally',
  color: colors.Kobalt,
  fx: 'ion',
  difficulty: 'normal',
  mode: 'match',
  locale: 'auto',
  teamSize: 1,
  duration: 300,
  unlimitedBoost: false,
  muted: false,
  masterVolume: 80,
  engineVolume: 75,
  effectsVolume: 85,
  crowdVolume: 55,
  musicVolume: 45,
  musicInGame: false,
  lowPower: false,
  ballCam: true,
  comfortCamera: true,
  cameraPace: 85,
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
        if (key === 'cameraPace' && (data[key] < 60 || data[key] > 100)) continue
        if (key === 'teamSize' && !teamSizes.includes(data[key])) continue
        if (key === 'duration' && !matchDurations.includes(data[key])) continue
        profile[key] = data[key]
      }
    }
    for (const [key, allowed] of Object.entries({
      model: bodies,
      skin: paints,
      fx: finishes,
      difficulty: levels,
      mode: games,
      locale: locales,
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
