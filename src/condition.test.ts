import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allStateNames, combine, isActive, isMet, marginOf, stateNames } from './condition.js';
import type { Reading } from './format.js';

const reading = (type: string, value: Reading['value'], unit?: string): Reading => ({ type, service: '', value, unit });
const celsius = (value: number | undefined): Reading => reading('CurrentTemperature', value, 'celsius');

test('knows which HomeKit states mean that something is up', () => {
  const states: [string, Reading['value'], boolean | undefined][] = [
    ['ContactSensorState', 1, true], ['ContactSensorState', 0, false], ['On', true, true], ['On', 0, false],
    ['CurrentDoorState', 1, false], ['CurrentDoorState', 0, true], ['LockCurrentState', 1, false], ['LockCurrentState', 0, true],
    ['StatusLowBattery', 1, true], ['MotionDetected', undefined, undefined], ['MotionDetected', null, undefined], ['Text', '', undefined], ['Text', 'x', true],
    ['Text', 'false', false], ['Text', 'Off', false], ['Text', '0', false], ['Text', ' inactive ', false],
  ];
  for (const [type, value, expected] of states) {
    assert.equal(isActive(reading(type, value)), expected, `${type} ${String(value)}`);
  }
});

test('a value near its limit does not flutter', () => {
  const warm = { kind: 'above', limit: 8 } as const;
  assert.equal(isMet(warm, celsius(8), false), false);
  assert.equal(isMet(warm, celsius(8.1), false), true);
  assert.equal(isMet(warm, celsius(7.6), true), true, 'still too warm');
  assert.equal(isMet(warm, celsius(7.5), true), false);
  const cold = { kind: 'below', limit: 5, margin: 2 } as const;
  assert.equal(isMet(cold, celsius(4.9), false), true);
  assert.equal(isMet(cold, celsius(6.9), true), true);
  assert.equal(isMet(cold, celsius(7), true), false);
  assert.equal(isMet({ ...cold, margin: 0 }, celsius(5), true), false);
  assert.deepEqual([marginOf(8, 'celsius'), marginOf(60, 'percentage'), marginOf(-100, 'W'), marginOf(1000, undefined)], [0.5, 2, 5, 50]);
});

test('without a value, a condition is neither met nor not met', () => {
  for (const kind of ['active', 'inactive'] as const) {
    assert.equal(isMet({ kind }, undefined, true), undefined);
    assert.equal(isMet({ kind }, reading('On', undefined), true), undefined);
  }
  assert.equal(isMet({ kind: 'above', limit: 1 }, celsius(undefined), true), undefined);
  assert.equal(isMet({ kind: 'above', limit: 1 }, reading('Text', '5'), true), undefined);
  assert.equal(isMet({ kind: 'inactive' }, reading('On', false), false), true);
});

test('AND and OR only decide when the unknown values do not matter', () => {
  assert.equal(combine('all', [true, true]), true);
  assert.equal(combine('all', [true, undefined]), undefined);
  assert.equal(combine('all', [false, undefined]), false);
  assert.equal(combine('any', [false, false]), false);
  assert.equal(combine('any', [false, undefined]), undefined);
  assert.equal(combine('any', [true, undefined]), true);
});

test('the settings page calls the states by their names', () => {
  assert.deepEqual(stateNames('ContactSensorState', 'de'), ['offen', 'geschlossen']);
  assert.deepEqual(stateNames('ContactSensorState', 'en'), ['open', 'closed']);
  assert.deepEqual(stateNames('Something', 'de'), ['aktiv', 'nicht aktiv']);
  assert.deepEqual(allStateNames('en')['LeakDetected'], ['water', 'dry']);
});
