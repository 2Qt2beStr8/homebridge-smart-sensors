import assert from 'node:assert/strict';
import { test } from 'node:test';
import { batteriesOf } from './battery.js';
import { isActive } from './condition.js';
import { valueText } from './format.js';
import { isMatterService, matterValues } from './matter.js';
import type { MatterService } from './matter.js';
import { matterDevice } from './testing/fake-ui.js';

const show = (deviceType: string, clusters: Record<string, object>) => {
  const device = matterDevice('a', 'Device', deviceType, clusters);
  assert.ok(isMatterService(device));
  return matterValues(device).map(({ value, reading, numeric }) => [value, valueText(reading, { language: 'en', fahrenheit: false }), numeric]);
};

test('reads the values of an outlet with a power meter', () => {
  assert.deepEqual(show('OnOffPlugInUnit', {
    onOff: { onOff: true, globalSceneControl: true },
    electricalPowerMeasurement: { activePower: 45_670, voltage: 231_400, activeCurrent: 212, frequency: null },
    electricalEnergyMeasurement: { cumulativeEnergyImported: { energy: '1234567' } },
  }), [
    ['On', 'on', false], ['Power', '45.7 W', true], ['Voltage', '231 V', true], ['Current', '0.21 A', true], ['Energy', '1.23 kWh', true],
  ]);
});

test('translates sensors and other devices', () => {
  assert.deepEqual(show('TemperatureSensor', { temperatureMeasurement: { measuredValue: 2150 }, relativeHumidityMeasurement: { measuredValue: 4200 } }), [
    ['Temperature', '21.5°C', true], ['Humidity', '42%', true],
  ]);
  assert.deepEqual(show('LightSensor', { illuminanceMeasurement: { measuredValue: 20_001 } }), [['Light level', '100 lx', true]]);
  assert.deepEqual(show('WaterLeakDetector', { booleanState: { stateValue: true } }), [['Leak', 'water', false]]);
  assert.deepEqual(show('MotionSensor', { occupancySensing: { occupancy: { occupied: true } } }), [['Occupancy', 'occupied', false]]);
  assert.deepEqual(show('DoorLock', { doorLock: { lockState: 1 } }), [['Lock', 'locked', false]]);
  assert.deepEqual(show('AirQualitySensor', { carbonDioxideConcentrationMeasurement: { measuredValue: 812, measurementUnit: 0 } }), [['Carbon dioxide', '812 ppm', true]]);
});

test('percentage and warning of a battery belong to one device', () => {
  const contact = matterDevice('a:door', 'Door', 'ContactSensor', { booleanState: { stateValue: true }, powerSource: { batPercentRemaining: 30, batChargeLevel: 1 } }) as MatterService;
  assert.deepEqual(batteriesOf(matterValues(contact)), [{ key: 'matter:a:door', name: 'Door', percent: 15, low: true }]);
});

test('knows no value where Matter knows none', () => {
  const device = matterDevice('a', 'D', 'ContactSensor', {
    temperatureMeasurement: { measuredValue: null }, booleanState: { stateValue: null }, electricalEnergyMeasurement: { cumulativeEnergyImported: null },
  }) as MatterService;
  const values = matterValues(device);
  assert.equal(values.length, 3);
  assert.deepEqual(values.map(({ reading }) => [reading.value, isActive(reading)]), [[undefined, undefined], [undefined, undefined], [undefined, undefined]]);
  assert.equal(isMatterService({ protocol: 'hap', uniqueId: 'x' }), false);
  assert.equal(isMatterService(null), false);
});
