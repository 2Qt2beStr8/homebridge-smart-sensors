import { isWord } from './format.js';
import type { Reading } from './format.js';
import type { ValueInfo } from './values.js';

/** A device as the Homebridge UI describes it. Its state is grouped by the clusters of Matter. */
export interface MatterService {
  /** "matter:<uuid>", with ":<part>" for a part of a device. It stays the same as long as the accessory exists. */
  uniqueId: string;
  serviceName: string;
  deviceType: string;
  clusters: Record<string, Record<string, unknown> | undefined>;
}

export const MATTER_PREFIX = 'matter:';

export function isMatterService(value: unknown): value is MatterService {
  const item = value as Partial<MatterService & { protocol: string }> | null;
  return typeof item === 'object' && item !== null && item.protocol === 'matter'
    && typeof item.uniqueId === 'string' && item.uniqueId.startsWith(MATTER_PREFIX)
    && typeof item.serviceName === 'string' && typeof item.clusters === 'object' && item.clusters !== null;
}

type Shape = Omit<Reading, 'service'>;
/** Name in the list, and the reading in the terms of HomeKit. So texts and conditions work for both. */
type Convert = (value: unknown, deviceType: string) => { name: string; reading: Shape } | undefined;

/** A number divided by a factor. Matter sends whole numbers, such as hundredths of a degree. Null means that there is no value. */
function scaled(name: string, type: string, factor: number, unit?: string, minStep?: number): Convert {
  return value => ({ name, reading: { type, value: numeric(value) === undefined ? undefined : (numeric(value) ?? 0) / factor, unit, minStep } });
}

/** Large numbers can arrive as text. */
function numeric(value: unknown): number | undefined {
  const number = typeof value === 'number' || (typeof value === 'string' && value !== '') ? Number(value) : NaN;
  return Number.isFinite(number) ? number : undefined;
}

/** A Matter state as the HomeKit state with the same meaning. */
function state(name: string, type: string, states: number[]): Convert {
  return value => ({ name, reading: { type, value: states[numeric(value) ?? -1] } });
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[key] : undefined;
}

const CONCENTRATION_UNITS = ['ppm', 'ppb', 'ppt', 'mg', 'µg', 'ng', undefined, 'Bq'];

const CONVERT: Record<string, Record<string, Convert>> = {
  onOff: { onOff: value => ({ name: 'On', reading: { type: 'On', value: typeof value === 'boolean' ? value : undefined } }) },
  levelControl: {
    // The level of a lamp goes from 1 to 254. Other devices use it for something else.
    currentLevel: (value, deviceType) => /Light|Dimm/.test(deviceType) ? scaled('Brightness', 'Brightness', 2.54, 'percentage')(value, deviceType) : undefined,
  },
  temperatureMeasurement: { measuredValue: scaled('Temperature', 'CurrentTemperature', 100, 'celsius') },
  relativeHumidityMeasurement: { measuredValue: scaled('Humidity', 'CurrentRelativeHumidity', 100, 'percentage') },
  pressureMeasurement: { measuredValue: scaled('Air pressure', 'AirPressure', 1, 'hPa', 1) },
  illuminanceMeasurement: {
    // A logarithmic scale. 0 means too dark to measure.
    measuredValue: value => {
      const level = numeric(value);
      return { name: 'Light level', reading: { type: 'CurrentAmbientLightLevel', value: level === undefined ? undefined : level === 0 ? 0 : 10 ** ((level - 1) / 10_000), unit: 'lux' } };
    },
  },
  thermostat: {
    localTemperature: scaled('Temperature', 'CurrentTemperature', 100, 'celsius'),
    occupiedHeatingSetpoint: scaled('Heating target', 'TargetTemperature', 100, 'celsius'),
    occupiedCoolingSetpoint: scaled('Cooling target', 'TargetTemperature', 100, 'celsius'),
    systemMode: value => ({ name: 'Mode', reading: { type: 'TargetHeatingCoolingState', value: ({ 0: 0, 1: 3, 3: 2, 4: 1 } as Record<number, number>)[numeric(value) ?? -1] } }),
  },
  occupancySensing: {
    occupancy: value => {
      const occupied = field(value, 'occupied');
      return { name: 'Occupancy', reading: { type: 'OccupancyDetected', value: typeof occupied === 'boolean' ? occupied : undefined } };
    },
  },
  booleanState: {
    stateValue: (value, deviceType) => {
      const known = typeof value === 'boolean';
      if (/Contact/.test(deviceType)) {
        // In Matter, true means closed.
        return { name: 'Contact', reading: { type: 'ContactSensorState', value: known ? Number(!value) : undefined } };
      }
      if (/Leak/.test(deviceType)) {
        return { name: 'Leak', reading: { type: 'LeakDetected', value: known ? Number(value) : undefined } };
      }
      return { name: /Rain/.test(deviceType) ? 'Rain' : 'State', reading: { type: /Rain/.test(deviceType) ? 'RainDetected' : 'State', value: known ? value : undefined } };
    },
  },
  smokeCoAlarm: { smokeState: state('Smoke', 'SmokeDetected', [0, 1, 1]), coState: state('Carbon monoxide', 'CarbonMonoxideDetected', [0, 1, 1]) },
  powerSource: {
    batPercentRemaining: scaled('Battery', 'BatteryLevel', 2, 'percentage'),
    batChargeLevel: state('Battery low', 'StatusLowBattery', [0, 1, 1]),
  },
  doorLock: { lockState: state('Lock', 'LockCurrentState', [2, 1, 0, 0]) },
  windowCovering: {
    // Matter counts how far it is closed, HomeKit how far it is open.
    currentPositionLiftPercent100ths: value => {
      const closed = numeric(value);
      return { name: 'Position', reading: { type: 'CurrentPosition', value: closed === undefined ? undefined : 100 - closed / 100, unit: 'percentage' } };
    },
  },
  fanControl: { percentCurrent: scaled('Fan speed', 'RotationSpeed', 1, 'percentage') },
  airQuality: { airQuality: state('Air quality', 'AirQuality', [0, 2, 3, 3, 4, 5, 5]) },
  electricalPowerMeasurement: {
    activePower: scaled('Power', 'Consumption', 1_000, 'W', 0.1),
    voltage: scaled('Voltage', 'Voltage', 1_000, 'V', 1),
    activeCurrent: scaled('Current', 'ElectricCurrent', 1_000, 'A', 0.01),
  },
  electricalEnergyMeasurement: {
    cumulativeEnergyImported: value => scaled('Energy', 'TotalConsumption', 1_000_000, 'kWh', 0.01)(field(value, 'energy'), ''),
  },
};
for (const [cluster, name, type] of [
  ['carbonDioxide', 'Carbon dioxide', 'CarbonDioxideLevel'],
  ['carbonMonoxide', 'Carbon monoxide level', 'CarbonMonoxideLevel'],
  ['pm25', 'Fine dust PM2.5', 'PM2_5Density'],
  ['pm10', 'Fine dust PM10', 'PM10Density'],
  ['totalVolatileOrganicCompounds', 'VOC', 'VOCDensity'],
] as const) {
  CONVERT[`${cluster}ConcentrationMeasurement`] = { measuredValue: scaled(name, type, 1) };
}

/** The kind of device, as HomeKit would call it. */
function serviceOf(deviceType: string): string {
  return /Light(?!Switch|Sensor)|Dimm/.test(deviceType) ? 'Lightbulb'
    : /Fan|AirPurifier/.test(deviceType) ? 'Fan'
      : /Valve/.test(deviceType) ? 'Valve'
        : /WindowCovering/.test(deviceType) ? 'WindowCovering'
          : 'Switch';
}

/** All values of a device that make sense in a sensor. */
export function matterValues({ uniqueId, serviceName, deviceType, clusters }: MatterService): ValueInfo[] {
  const service = serviceOf(deviceType);
  return Object.entries(clusters).flatMap(([cluster, attributes]) => Object.entries(CONVERT[cluster] ?? {}).flatMap(([attribute, convert]) => {
    const raw = attributes?.[attribute];
    const result = raw === undefined ? undefined : convert(raw, deviceType);
    if (!result) {
      return [];
    }
    const unit = cluster.endsWith('ConcentrationMeasurement') ? CONCENTRATION_UNITS[numeric(attributes?.['measurementUnit']) ?? -1] : result.reading.unit;
    const reading = { ...result.reading, service, unit };
    const isNumber = typeof reading.value !== 'boolean' && !isWord(reading.type);
    return [{ source: `${uniqueId}/${cluster}/${attribute}`, device: serviceName, value: result.name, reading, numeric: isNumber }];
  }));
}
