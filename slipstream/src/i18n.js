// Settings belong to the player. Keep tracking Stellarr while a manual
// choice is active so switching back to Auto uses its latest language.
let preference = 'auto'
let supplied = 'pl'
let current = 'pl'
const listeners = new Set()

export const locale = () => current
export const t = (pl, en) => (current === 'en' ? en : pl)

function apply() {
  const next = preference === 'auto' ? supplied : preference
  if (typeof document !== 'undefined') document.documentElement.lang = next
  if (current === next) return
  current = next
  for (const listener of listeners) listener(current)
}

export function setLocale(value) {
  preference = value === 'en' || value === 'pl' ? value : 'auto'
  apply()
}

export function onLocaleChange(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function bindLocale(session) {
  function receive(value) {
    // Stellarr may provide a language or a regional BCP 47 tag.
    supplied = typeof value === 'string' && /^en(?:[-_][a-z0-9]+)*$/i.test(value.trim()) ? 'en' : 'pl'
    apply()
  }
  receive(session?.locale?.get?.() ?? session?.context?.locale)
  const unsubscribe = session?.locale?.subscribe?.(receive)
  return () => {
    unsubscribe?.()
    receive(null)
  }
}
