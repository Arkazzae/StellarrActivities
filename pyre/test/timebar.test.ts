// The time controls in the top bar: the simulated clock, the tempo keys and
// where the custom tooltip lands under a control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clockText, shiftTempo, TEMPOS } from '../src/settings.ts';
import { tipPlace } from '../src/tooltip.ts';

test('the clock shows simulated time: 40 steps make a second', () => {
  assert.equal(clockText(0), '0:00');
  assert.equal(clockText(39), '0:00');
  assert.equal(clockText(40), '0:01');
  assert.equal(clockText(40 * 75), '1:15');
  assert.equal(clockText(40 * 3600 + 40 * 62), '1:01:02');
});

test('tempo keys step through the five speeds and stop at both ends', () => {
  assert.deepEqual(TEMPOS, [.25, .5, 1, 2, 4]);
  assert.equal(shiftTempo(1, 1), 2);
  assert.equal(shiftTempo(1, -1), .5);
  assert.equal(shiftTempo(4, 1), 4);
  assert.equal(shiftTempo(.25, -1), .25);
  // A tempo off the list (an old save) counts as 1×.
  assert.equal(shiftTempo(3, 1), 2);
});

test('a tooltip sits centred under its control and never leaves the window', () => {
  const rect = { left: 100, bottom: 40, width: 30 };
  assert.deepEqual(tipPlace(rect, 60, 1000), { left: 85, top: 48 });
  assert.deepEqual(tipPlace({ left: 0, bottom: 40, width: 20 }, 80, 1000), { left: 8, top: 48 });
  assert.deepEqual(tipPlace({ left: 980, bottom: 40, width: 20 }, 80, 1000), { left: 912, top: 48 });
});
