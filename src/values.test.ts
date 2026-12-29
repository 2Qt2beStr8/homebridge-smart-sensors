import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { MANUFACTURER } from './settings.js';
import { FakeHome } from './testing/fake-home.js';
import { HomeValues, bridgeAccess, listValues, searchServices } from './values.js';

const MAIN = '0E:11:22:33:44:01';
const CHILD = '0E:11:22:33:44:02';
const flush = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

function setup(t: TestContext, wanted: Record<string, string>) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const home = new FakeHome();
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const values = new HomeValues(home.client, new Map(Object.entries(wanted)), { debug: () => undefined, info: write, warn: write });
  t.after(() => values.stop());
  values.start();
  const settle = async (): Promise<void> => {
    t.mock.timers.tick(2_000);
    await flush();
  };
  return { home, lines, values, settle };
}

test('reads the bridges and PINs of this Homebridge', () => {
  assert.deepEqual(bridgeAccess({
    bridge: { username: MAIN.toLowerCase(), pin: '031-45-154' },
    platforms: [{ platform: 'A' }, { platform: 'B', _bridge: { username: CHILD } }, { platform: 'C', _bridge: { username: 'cc', pin: '1' } }, null],
    accessories: 'x',
  }), { pin: '031-45-154', pins: { CC: '1' }, usernames: [MAIN, CHILD, 'CC'] });
  assert.equal(bridgeAccess({}), undefined);
  assert.equal(bridgeAccess(undefined), undefined);
});

test('lists what can be chosen, without the sensors of this plugin', () => {
  const home = new FakeHome();
  home.add(MAIN, 5, 'Kitchen', 'TemperatureSensor', [
    { type: 'CurrentTemperature', value: 21.5, unit: 'celsius' }, { type: 'StatusActive', value: true }, { type: 'Logs', value: 'x', format: 'tlv8' },
    { type: 'Secret', value: 1, canRead: false },
  ]);
  home.add(MAIN, 1, 'Bridge', 'ProtocolInformation', [{ type: 'Version', value: '1' }]);
  home.add(MAIN, 6, 'Bath', 'ContactSensor', [{ type: 'ContactSensorState', value: 1, format: 'uint8' }]);
  home.add(MAIN, 7, 'Mine', 'ContactSensor', [{ type: 'ContactSensorState', value: 1, format: 'uint8' }], MANUFACTURER);
  assert.deepEqual(listValues(home.services).map(({ source, device, value, numeric }) => [source, device, value, numeric]), [
    [`${MAIN}/6/8/ContactSensorState`, 'Bath', 'ContactSensorState', false],
    [`${MAIN}/5/8/CurrentTemperature`, 'Kitchen', 'CurrentTemperature', true],
  ]);
});

test('keeps chosen values up to date', async t => {
  const kitchen = `${MAIN}/5/8/CurrentTemperature`;
  const { home, values, settle } = setup(t, { [kitchen]: 'Kitchen' });
  const sensor = home.add(MAIN, 5, 'Kitchen', 'TemperatureSensor', [{ type: 'CurrentTemperature', value: 21.5, unit: 'celsius' }]);
  const other = home.add(MAIN, 6, 'Bath', 'TemperatureSensor', [{ type: 'CurrentTemperature', value: 24 }]);
  assert.equal(values.get(kitchen), undefined);
  home.discover(MAIN);
  await settle();
  assert.equal(values.get(kitchen)?.value, 21.5);
  assert.equal(values.get(`${MAIN}/6/8/CurrentTemperature`), undefined);

  home.change(sensor, 22);
  home.change(other, 25);
  assert.equal(values.get(kitchen)?.value, 22);
  home.change(sensor, 22, -70402);
  assert.equal(values.get(kitchen)?.value, undefined);
});

test('forgets the values of a bridge that is gone, and searches it again', async t => {
  const kitchen = `${MAIN}/5/8/CurrentTemperature`;
  const { home, values, settle } = setup(t, { [kitchen]: 'Kitchen' });
  home.add(MAIN, 5, 'Kitchen', 'TemperatureSensor', [{ type: 'CurrentTemperature', value: 21.5 }]);
  home.discover(MAIN);
  await settle();

  home.monitor.emit('monitor-close', { username: CHILD });
  assert.equal(values.get(kitchen)?.value, 21.5);
  home.monitor.emit('monitor-close', { username: MAIN });
  assert.equal(values.get(kitchen), undefined);
  t.mock.timers.tick(300_000);
  assert.equal(home.searches, 1);

  home.monitor.emit('monitor-refresh', { username: MAIN });
  await flush();
  assert.equal(values.get(kitchen)?.value, 21.5);
  const { refreshes } = home;
  t.mock.timers.tick(300_000);
  assert.equal(home.searches, 1);
  assert.equal(home.refreshes, refreshes);
  t.mock.timers.tick(300_000);
  assert.equal(home.refreshes, refreshes + 1);
});

test('explains missing values once', async t => {
  const { home, lines, settle } = setup(t, { [`${MAIN}/5/8/On`]: 'Lamp' });
  home.events.emit('discovery-ended');
  home.events.emit('discovery-ended');
  assert.equal(lines.length, 1);
  assert.match(lines[0] ?? '', /Enable UI Accessory Control/);
  home.discover(MAIN);
  await settle();
  home.events.emit('discovery-ended');
  assert.match(lines[1] ?? '', /Value "Lamp" was not found/);
});

test('the search of the settings page ends when all bridges are found, or no other one answers', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const home = new FakeHome();
  home.add(MAIN, 5, 'Kitchen', 'TemperatureSensor', [{ type: 'CurrentTemperature', value: 21.5 }]);
  const complete = searchServices(home.client, 2);
  home.discover(MAIN);
  home.discover(MAIN);
  home.discover(CHILD);
  t.mock.timers.tick(0);
  assert.equal((await complete).found, 2);
  assert.equal(home.destroyed, true);

  const partial = searchServices(home.client, 3);
  home.discover(MAIN);
  t.mock.timers.tick(3_000);
  assert.equal((await partial).services.length, 1);

  const none = searchServices(home.client, 1);
  t.mock.timers.tick(10_000);
  assert.deepEqual(await none, { found: 0, services: [] });
});

test('reads all batteries when a sensor watches them, and forgets those of a bridge that is gone', async t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const home = new FakeHome();
  const quiet = (): void => undefined;
  const values = new HomeValues(home.client, new Map(), { debug: quiet, info: quiet, warn: quiet }, true);
  t.after(() => values.stop());
  values.start();
  const door = home.add(MAIN, 5, 'Door', 'Battery', [{ type: 'BatteryLevel', value: 40 }, { type: 'ChargingState', value: 0 }]);
  home.add(CHILD, 5, 'Mine', 'Battery', [{ type: 'BatteryLevel', value: 1 }], MANUFACTURER);
  home.discover(MAIN);
  t.mock.timers.tick(2_000);
  await flush();
  const seen = (): unknown[] => values.batteryValues().map(({ device, reading }) => [device, reading.type, reading.value]);
  assert.deepEqual(seen(), [['Door', 'BatteryLevel', 40]]);
  home.change(door, 12);
  assert.deepEqual(seen(), [['Door', 'BatteryLevel', 12]]);
  home.monitor.emit('monitor-close', { username: MAIN });
  assert.deepEqual(seen(), []);
});
