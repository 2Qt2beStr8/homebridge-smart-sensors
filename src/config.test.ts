import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeName, readSettings } from './config.js';
import type { Settings } from './config.js';

const read = (sensors: unknown, extra: object = {}): Settings => readSettings({ platform: 'SmartSensors', sensors, ...extra });
const fridge = { id: 'a1', name: 'Fridge too warm', kind: 'rule', show: 'leak', minutes: 10, conditions: [{ source: 's', title: 'Fridge: Temperature', when: 'above', limit: 8 }] };
const ref = (source: string) => ({ source, title: source });

test('reads a rule as the settings page writes it', () => {
  const { sensors, problems, complete } = read([fridge]);
  assert.deepEqual(problems, []);
  assert.equal(complete, true);
  assert.deepEqual(sensors, [{
    id: 'a1', name: 'Fridge too warm', show: 'leak',
    rule: { kind: 'rule', match: 'all', minutes: 10, conditions: [{ source: 's', title: 'Fridge: Temperature', when: { kind: 'above', limit: 8 } }] },
  }]);
});

test('reads all other kinds, with defaults for what is empty or makes no sense', () => {
  const { sensors, problems } = read([
    { name: 'Washer', kind: 'finished', power: ref('p') },
    { name: 'Freezer', kind: 'stopped', power: ref('p'), watts: '12,5', minutes: 60 },
    { name: 'Battery', kind: 'battery', limit: 200, exclude: ['a', 5] },
    { name: 'Air', kind: 'ventilation', insideTemperature: ref('1'), insideHumidity: ref('2'), outsideTemperature: ref('3'), outsideHumidity: ref('4'), humidity: 55 },
  ]);
  assert.deepEqual(problems, []);
  assert.deepEqual(sensors.map(({ rule }) => rule), [
    { kind: 'finished', power: ref('p'), watts: undefined, minutes: 5 },
    { kind: 'stopped', power: ref('p'), watts: 12.5, minutes: 60 },
    { kind: 'battery', limit: 15, exclude: ['a'] },
    { kind: 'ventilation', insideTemperature: ref('1'), insideHumidity: ref('2'), outsideTemperature: ref('3'), outsideHumidity: ref('4'), humidity: 55, difference: 2, minutes: 5 },
  ]);
  assert.ok(sensors.every(({ show, id }) => show === 'contact' && id.length === 12));
});

test('says what is wrong and leaves the sensor out', () => {
  const condition = fridge.conditions[0];
  for (const [entry, message] of [
    [{ ...fridge, name: ' ! ' }, /Sensor 1: the name is missing/],
    [{ ...fridge, conditions: [] }, /Sensor "Fridge too warm": it has no condition/],
    [{ ...fridge, conditions: 'x' }, /no condition/],
    [{ ...fridge, conditions: [{ ...condition, source: '' }] }, /a value is missing/],
    [{ ...fridge, conditions: [{ ...condition, when: 'x' }] }, /the condition for "Fridge: Temperature" is missing/],
    [{ ...fridge, conditions: [{ ...condition, limit: 'warm' }] }, /the limit for "Fridge: Temperature" is missing/],
    [{ ...fridge, kind: 'x' }, /"x" is not a known kind/],
    [{ name: 'W', kind: 'finished' }, /the power of the appliance is missing/],
    [{ name: 'A', kind: 'ventilation', insideTemperature: ref('1') }, /from inside and outside/],
  ] as const) {
    const { sensors, problems, complete } = read([entry]);
    assert.equal(sensors.length, 0);
    assert.equal(complete, false);
    assert.match(problems[0] ?? '', message);
  }
  assert.match(read([fridge, { ...fridge, id: 'b' }]).problems[0] ?? '', /already a sensor/);
  assert.equal(read([fridge, { ...fridge, name: 'Other' }]).sensors.length, 1, 'the same ID');
});

test('a limit can be typed with a comma, and the margin can be set', () => {
  const [sensor] = read([{ ...fridge, minutes: '2,5', match: 'any', conditions: [{ ...fridge.conditions[0], limit: '-18,5', margin: 0 }] }]).sensors;
  assert.deepEqual(sensor?.rule, { kind: 'rule', match: 'any', minutes: 2.5, conditions: [{ source: 's', title: 'Fridge: Temperature', when: { kind: 'above', limit: -18.5, margin: 0 } }] });
});

test('reads the general settings', () => {
  const empty = readSettings({ platform: 'SmartSensors' });
  assert.deepEqual(empty, { sensors: [], fahrenheit: false, homebridgeLogin: undefined, debug: false, problems: [], complete: true });
  const full = read([], { temperatureUnit: 'fahrenheit', debug: true, homebridgeLogin: { username: ' me ', password: ' x ' } });
  assert.deepEqual([full.fahrenheit, full.debug, full.homebridgeLogin], [true, true, { username: 'me', password: ' x ' }]);
});

test('makes a name that HomeKit accepts', () => {
  assert.equal(homeName('  Kühlschrank: 🔥 zu warm!  '), 'Kühlschrank: zu warm');
  assert.equal(homeName('x'.repeat(80)).length, 64);
});
