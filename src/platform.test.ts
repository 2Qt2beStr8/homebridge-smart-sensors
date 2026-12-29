import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { WARM_UP_MS } from './platform.js';
import { FakeHome } from './testing/fake-home.js';
import { FakeHomebridge } from './testing/fake-homebridge.js';

const MAIN = '0E:11:22:33:44:01';
const MINUTE = 60_000;
const fridge = {
  id: 'a1', name: 'Fridge too warm', kind: 'rule', show: 'contact', minutes: 10,
  conditions: [{ source: `${MAIN}/5/8/CurrentTemperature`, title: 'Fridge: Temperature', when: 'above', limit: 8 }],
};

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 });
  const home = new FakeHome();
  const temperature = home.add(MAIN, 5, 'Fridge', 'TemperatureSensor', [{ type: 'CurrentTemperature', value: 9, unit: 'celsius' }]);
  const homebridge = new FakeHomebridge(home);
  t.after(() => homebridge.stop());
  const pass = async (ms: number): Promise<void> => {
    for (let left = ms; left > 0; left -= 1_000) {
      t.mock.timers.tick(1_000);
      if (left % 10_000 === 0) {
        await new Promise(resolve => setImmediate(resolve));
      }
    }
  };
  return {
    home,
    temperature,
    homebridge,
    pass,
    start: async (sensors: object[], extra: object = {}): Promise<void> => {
      homebridge.start({ sensors, ...extra });
      home.discover(MAIN);
      await pass(10_000);
    },
  };
}

test('a sensor appears in the Home app and turns on when its rule is met', async t => {
  const { homebridge, home, temperature, start, pass } = setup(t);
  await start([fridge]);
  assert.deepEqual(homebridge.names(), ['Fridge too warm']);
  assert.equal(homebridge.value('Fridge too warm', 'ConfiguredName'), 'Fridge too warm');
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 0);
  await pass(WARM_UP_MS + 9 * MINUTE);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 0);
  await pass(MINUTE);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 1);
  assert.equal(homebridge.value('Fridge too warm', 'StatusActive'), true);
  assert.ok(homebridge.lines.includes('info: Fridge too warm: on. Fridge: Temperature 9°C.'));
  home.change(temperature, 5);
  await pass(2_000);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 0);
  assert.ok(homebridge.lines.includes('info: Fridge too warm: off.'));
});

test('a restart neither reports a second time nor ends the message for a moment', async t => {
  const { homebridge, temperature, home, start, pass } = setup(t);
  await start([fridge]);
  await pass(WARM_UP_MS + 11 * MINUTE);
  homebridge.stop();
  homebridge.lines.length = 0;
  // Right after the start, many plugins report 0 °C.
  home.change(temperature, 0);
  await start([fridge]);
  await pass(20_000);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 1);
  home.change(temperature, 9);
  await pass(10 * MINUTE);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 1);
  assert.ok(!homebridge.lines.some(line => line.includes(': on')));
});

test('with a changed rule, the old state is forgotten', async t => {
  const { homebridge, start, pass } = setup(t);
  await start([fridge]);
  await pass(WARM_UP_MS + 11 * MINUTE);
  homebridge.stop();
  await start([{ ...fridge, conditions: [{ ...fridge.conditions[0], limit: 12 }] }]);
  assert.equal(homebridge.value('Fridge too warm', 'ContactSensorState'), 0);
});

test('the kind of sensor and the name can be changed, and a name from the Home app stays', async t => {
  const { homebridge, start } = setup(t);
  await start([fridge]);
  homebridge.stop();
  await start([{ ...fridge, name: 'Fridge' }]);
  assert.deepEqual(homebridge.names(), ['Fridge']);
  assert.equal(homebridge.value('Fridge', 'ConfiguredName'), 'Fridge');
  homebridge.rename('Fridge', 'Cold place');
  homebridge.stop();
  await start([{ ...fridge, name: 'Refrigerator' }]);
  assert.equal(homebridge.value('Refrigerator', 'ConfiguredName'), 'Cold place');
  for (const [show, characteristic, off] of [['leak', 'LeakDetected', 0], ['occupancy', 'OccupancyDetected', 0], ['motion', 'MotionDetected', false]] as const) {
    homebridge.stop();
    await start([{ ...fridge, show }]);
    assert.equal(homebridge.services('Fridge too warm').length, 1);
    assert.equal(homebridge.value('Fridge too warm', characteristic), off);
  }
});

test('a deleted sensor disappears, but not because of a typing error in another one', async t => {
  const { homebridge, start } = setup(t);
  const second = { ...fridge, id: 'b2', name: 'Second' };
  await start([fridge, second]);
  homebridge.stop();
  await start([fridge, { ...second, conditions: [] }]);
  assert.deepEqual(homebridge.names(), ['Fridge too warm', 'Second']);
  assert.ok(homebridge.lines.some(line => line.startsWith('warn: Sensor "Second": it has no condition')));
  homebridge.stop();
  await start([fridge]);
  assert.deepEqual(homebridge.names(), ['Fridge too warm']);
  assert.ok(homebridge.lines.includes('info: Removed from HomeKit: Second.'));
  homebridge.stop();
  await start([]);
  assert.deepEqual(homebridge.names(), []);
});

test('says so when a value is missing, but not for an outlet without a switch', async t => {
  const { home, homebridge, start, pass } = setup(t);
  home.add(MAIN, 7, 'Washer', 'Outlet', [{ type: 'CurrentConsumption', value: 0, unit: 'W' }]);
  await start([
    { ...fridge, conditions: [{ ...fridge.conditions[0], source: `${MAIN}/99/8/CurrentTemperature` }] },
    { id: 'w', name: 'Washer finished', kind: 'finished', power: { source: `${MAIN}/7/8/CurrentConsumption`, title: 'Washer: Power' } },
  ]);
  await pass(WARM_UP_MS);
  home.events.emit('discovery-ended');
  assert.deepEqual(homebridge.lines.filter(line => line.startsWith('warn') && line.includes('not found')).map(line => /"(.+?)"/.exec(line)?.[1]), ['Fridge: Temperature']);
  assert.equal(homebridge.value('Fridge too warm', 'StatusActive'), false);
  assert.equal(homebridge.value('Washer finished', 'StatusActive'), true);
});

test('watches the batteries of all devices, but not its own sensors', async t => {
  const { home, homebridge, start, pass } = setup(t);
  home.add(MAIN, 6, 'Door', 'Battery', [{ type: 'BatteryLevel', value: 8, unit: 'percentage' }, { type: 'StatusLowBattery', value: 1 }]);
  await start([{ id: 'b', name: 'Battery low', kind: 'battery', limit: 15 }]);
  await pass(WARM_UP_MS + 6 * MINUTE);
  assert.equal(homebridge.value('Battery low', 'ContactSensorState'), 1);
  assert.ok(homebridge.lines.includes('info: Battery low: on. Door 8%.'));
});

test('without sensors, the log says what to do', t => {
  const { homebridge } = setup(t);
  homebridge.start({});
  assert.deepEqual(homebridge.lines, ['info: There is no sensor yet. Open the plugin settings and create the first one.']);
});
