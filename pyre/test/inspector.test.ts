import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world.ts';
import { M } from '../src/materials.ts';
import { inspect, pressureText } from '../src/probe.ts';
import { Session } from '../src/session.ts';

test('the inspector reads motion, lifetime and the cell itself', () => {
  const w = new World(10, 10);
  w.set(55, M.sand);
  w.drift[55] = 3; w.fall[55] = 4;
  const sand = inspect(w, 5, 5);
  assert.equal(sand.name, 'Piasek');
  assert.equal(sand.speed, 5);
  assert.ok(Math.abs(sand.heading - 53.13) < .01, 'heading measured clockwise from the right, screen-down positive');
  assert.equal(sand.life, null);
  assert.equal(sand.component, null);
  w.set(22, M.fire);
  const fire = inspect(w, 2, 2);
  assert.ok(fire.life !== null && fire.life > 0, 'fire shows seconds to live');
  assert.equal(pressureText(-0.0001), '0,00 j.u.');
  assert.equal(pressureText(.5), '+0,50 j.u.');
});

test('component setpoints and states change the whole cluster through a session command', () => {
  const session = new Session(new World(12, 6));
  const w = session.world;
  for (let x = 2; x < 6; x++) w.set(2 * 12 + x, M.pump);
  const pump = inspect(w, 3, 2).component!;
  assert.equal(pump.setpoint?.label, 'Nastawa');
  assert.equal(pump.setpoint?.text, '0,00 j.u.', '20 °C housing holds the ambient 0');
  assert.equal(pump.state, 0, 'a painted pump waits for a spark or krzem P');
  session.submit({ type: 'component', x: 3, y: 2, temp: pump.setpoint!.toTemp(.5) });
  session.submit({ type: 'component', x: 5, y: 2, state: 1 });
  session.flush();
  for (let x = 2; x < 6; x++) {
    assert.equal(w.temp[2 * 12 + x], 30, 'every cell of the pump got the 30 °C housing for +0,50 j.u.');
    assert.equal(w.content[2 * 12 + x], 1, 'and the whole cluster switched on');
  }
  assert.equal(inspect(w, 2, 2).component!.setpoint!.text, '+0,50 j.u.');
  // Sensors: the temperature sensor's threshold is its own temperature.
  w.set(4 * 12 + 8, M.tempSensor);
  const sensor = inspect(w, 8, 4).component!;
  assert.deepEqual(sensor.states, ['Nad progiem', 'Pod progiem']);
  session.submit({ type: 'component', x: 8, y: 4, temp: sensor.setpoint!.toTemp(sensor.setpoint!.value + sensor.setpoint!.step) });
  session.flush();
  assert.equal(w.temp[4 * 12 + 8], 105);
  // Plain matter is not a component: the command leaves it alone.
  w.set(0, M.sand, 20);
  session.submit({ type: 'component', x: 0, y: 0, temp: 500 });
  session.flush();
  assert.equal(w.temp[0], 20);
});
