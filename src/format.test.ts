import assert from 'node:assert/strict';
import { test } from 'node:test';
import { valueText } from './format.js';
import type { Reading } from './format.js';

const en = { language: 'en', fahrenheit: false } as const;
const de = { language: 'de', fahrenheit: false } as const;

test('shows numbers with their unit', () => {
  const cases: [Reading, string, string][] = [
    [{ service: '', type: 'CurrentTemperature', value: 21.54, unit: 'celsius', minStep: 0.1 }, '21.5°C', '21,5°C'],
    [{ service: '', type: 'CurrentTemperature', value: -3, unit: 'celsius' }, '-3°C', '-3°C'],
    [{ service: '', type: 'CurrentRelativeHumidity', value: 48.6, unit: 'percentage' }, '49%', '49%'],
    [{ service: '', type: 'CurrentAmbientLightLevel', value: 0.0001, unit: 'lux' }, '0 lx', '0 lx'],
    [{ service: '', type: 'RemainingDuration', value: 45, unit: 'seconds' }, '45 s', '45 s'],
    [{ service: '', type: 'RemainingDuration', value: 4_500, unit: 'seconds' }, '1:15 h', '1:15 h'],
    [{ service: '', type: 'RemainingDuration', value: 600, unit: 'seconds' }, '10 min', '10 min'],
    [{ service: '', type: 'CurrentConsumption', value: 23.46, unit: 'W', minStep: 0.1 }, '23.5 W', '23,5 W'],
    [{ service: '', type: 'CarbonDioxideLevel', value: 812 }, '812 ppm', '812 ppm'],
    [{ service: '', type: 'SomethingNew', value: 7, minStep: 1 }, '7', '7'],
  ];
  for (const [reading, english, german] of cases) {
    assert.equal(valueText(reading, en), english);
    assert.equal(valueText(reading, de), german);
  }
  assert.equal(valueText({ service: '', type: 'CurrentTemperature', value: 21.5, unit: 'celsius' }, { language: 'en', fahrenheit: true }), '70.7°F');
});

test('shows states as words', () => {
  assert.equal(valueText({ service: '', type: 'ContactSensorState', value: 1 }, en), 'open');
  assert.equal(valueText({ service: '', type: 'ContactSensorState', value: 0 }, de), 'zu');
  assert.equal(valueText({ service: '', type: 'On', value: true }, de), 'an');
  assert.equal(valueText({ service: '', type: 'On', value: 0 }, en), 'off');
  assert.equal(valueText({ service: '', type: 'LockCurrentState', value: 1 }, de), 'verriegelt');
  assert.equal(valueText({ service: '', type: 'SomethingNew', value: true }, en), 'yes');
  assert.equal(valueText({ service: '', type: 'ContactSensorState', value: 9 }, en), '9');
  assert.equal(valueText({ service: '', type: 'Condition', value: 'sunny' }, en), 'sunny');
});

test('shows nothing without a value', () => {
  for (const value of [null, undefined, '']) {
    assert.equal(valueText({ service: '', type: 'CurrentTemperature', value, unit: 'celsius' }, en), undefined);
  }
});
