import { t } from './i18n.js'

const ps = {
  confirm: '✕',
  back: '○',
  jump: '✕',
  boost: '○',
  drift: '□',
  camera: '△',
  gas: 'R2',
  brake: 'L2',
  left: 'L1',
  right: 'R1',
  reset: 'Share',
  pause: 'Options',
}
const xbox = {
  confirm: 'A',
  back: 'B',
  jump: 'A',
  boost: 'B',
  drift: 'X',
  camera: 'Y',
  gas: 'RT',
  brake: 'LT',
  left: 'LB',
  right: 'RB',
  reset: 'View',
  pause: 'Menu',
}
export const padLabels = (type) => (type === 'ps' ? ps : xbox)

export function controls(type) {
  const pad = type === 'ps' || type === 'xbox' ? padLabels(type) : null
  const stick = t('Lewa gałka', 'Left stick')
  const rows = [
    [
      t('Jazda i skręt', 'Drive and steer'),
      pad ? pad.gas + ' / ' + pad.brake + ' + ' + stick : 'W A S D  /  ↑ ← ↓ →',
    ],
    [t('Skok i drugi skok', 'Jump and double jump'), pad?.jump ?? t('Spacja / PPM', 'Space / RMB')],
    [
      t('Przewrót', 'Flip'),
      pad ? pad.jump + ' × 2 + ' + stick : t('Drugi skok + kierunek', 'Second jump + direction'),
    ],
    [t('Dopalacz', 'Boost'), pad?.boost ?? t('LPM / B', 'LMB / B')],
    ['Drift', pad?.drift ?? 'Shift'],
    [t('Nos w górę / w dół', 'Pitch up / down'), pad ? stick + ' ↓ / ↑' : 'S / W'],
    [t('Obrót w locie', 'Air roll'), pad ? pad.left + ' / ' + pad.right : 'Q / E'],
    [t('Kamera piłki / widok wstecz', 'Ball cam / rear view'), pad ? pad.camera + ' / R3' : 'C / R'],
    [t('Prowadzenie / podanie / lob', 'Dribble / pass / lob'), pad ? '← / ↑ / →' : '1 / 2 / 3', true],
    [t('Ustaw piłkę od nowa', 'Reset ball'), pad?.reset ?? 'T', true],
    [pad ? t('Pauza', 'Pause') : t('Dźwięk / pauza', 'Sound / pause'), pad?.pause ?? 'M / Esc'],
  ]
  return rows
    .map(([action, key, training]) => {
      const attr = training ? ' class="training"' : ''
      return '<span' + attr + '>' + action + '</span><b' + attr + '>' + key + '</b>'
    })
    .join('')
}

export function padType(device) {
  return /dualshock|dualsense|playstation|wireless controller.*054c|054c|^wireless controller$/i.test(
    device.id,
  )
    ? 'ps'
    : 'xbox'
}

// Most browsers already expose the standard Xbox layout. Only remap the
// raw DS4 HID layout if its separate trigger and hat axes are present.
function normalize(device) {
  if (device.mapping === 'standard') return device
  const { axes, buttons } = device
  if (padType(device) !== 'ps' || axes.length < 10 || buttons.length < 14) return
  const mapped = [buttons[1], buttons[2], buttons[0], ...buttons.slice(3, 12)]
  for (const i of [6, 7]) {
    const value = (axes[i - 3] + 1) / 2
    mapped[i] = { value, pressed: value > 0.5 }
  }
  const hat = Math.round((axes[9] + 1) * 3.5)
  for (const direction of [0, 4, 6, 2]) {
    const gap = Math.abs(hat - direction)
    const pressed = hat >= 0 && hat <= 7 && (gap <= 1 || gap === 7)
    mapped.push({ pressed, value: Number(pressed) })
  }
  return { id: device.id, index: device.index, axes, buttons: mapped }
}

export function activePad(devices, index) {
  let first, previous
  for (const device of devices ?? []) {
    if (!device || device.connected === false) continue
    const pad = normalize(device)
    if (!pad) continue
    first ??= pad
    if (device.index === index) previous = pad
    if (pad.buttons.some((b) => b.pressed) || Math.hypot(pad.axes[0], pad.axes[1]) > 0.25) return pad
  }
  return previous ?? first
}

export function analog(value = 0, deadZone = 0.14) {
  return Math.sign(value) * Math.max(0, Math.min(1, (Math.abs(value) - deadZone) / (1 - deadZone)))
}

export function stickDirection(pad, previous) {
  const [x, y] = pad.axes
  if (Math.max(Math.abs(x), Math.abs(y)) < (previous ? 0.37 : 0.61)) return ''
  return Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : y > 0 ? 'ArrowDown' : 'ArrowUp'
}
