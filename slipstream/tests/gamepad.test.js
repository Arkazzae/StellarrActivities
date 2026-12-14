import test from 'node:test'
import assert from 'node:assert/strict'
import { activePad, analog, controls, padLabels, padType, stickDirection } from '../src/gamepad.js'

const device = (index, id, mapping = 'standard') => ({
  id,
  index,
  mapping,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
})

test('the last active controller keeps its own labels, then falls back on disconnect', () => {
  const ps = device(1, 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')
  const xbox = device(0, 'Xbox Wireless Controller')
  assert.equal(padType(ps), 'ps')
  assert.equal(padType(xbox), 'xbox')
  assert.equal(padLabels(padType(ps)).jump, '✕')
  assert.match(controls('ps'), /R2/)
  assert.match(controls('xbox'), /RT/)
  ps.buttons[0].pressed = true
  assert.equal(activePad([xbox, null, ps], 0), ps)
  ps.buttons[0].pressed = false
  assert.equal(activePad([xbox, ps], 1), ps)
  ps.connected = false
  assert.equal(activePad([xbox, ps], 1), xbox)
  assert.equal(activePad([null, ps], 1), undefined)
})

test('raw DualShock 4 reports use the cross button, analogue triggers and directional hat', () => {
  const ds4 = device(0, 'DualShock 4', '')
  ds4.axes = [0, 0, 0, -1, 0.5, 0, 0, 0, 0, 1.28]
  ds4.buttons[1].pressed = true
  const pad = activePad([ds4])
  assert.equal(pad.buttons[0].pressed, true)
  assert.equal(pad.buttons[6].value, 0)
  assert.equal(pad.buttons[7].value, 0.75)
  assert.equal(
    pad.buttons.slice(12).some((b) => b.pressed),
    false,
  )
  ds4.axes[9] = -1
  assert.equal(activePad([ds4]).buttons[12].pressed, true)
  ds4.mapping = 'standard'
  assert.equal(activePad([ds4]).buttons[0].pressed, false)
})

test('stick drift stays neutral, deliberate input can hold a direction without flicker', () => {
  const pad = device(0, 'Xbox')
  assert.equal(analog(0.13), 0)
  assert.equal(analog(-1), -1)
  assert.equal(analog(1), 1)
  pad.axes[0] = 0.5
  assert.equal(stickDirection(pad, ''), '')
  assert.equal(stickDirection(pad, 'ArrowRight'), 'ArrowRight')
  pad.axes[1] = -0.9
  assert.equal(stickDirection(pad, ''), 'ArrowUp')
})
