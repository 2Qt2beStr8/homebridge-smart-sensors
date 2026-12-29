import { isActive, numberOf } from './condition.js';
import { MATTER_PREFIX } from './matter.js';
import type { ValueInfo } from './values.js';

/** One device with a battery. */
export interface Battery {
  key: string;
  name: string;
  percent: number | undefined;
  /** The device itself says that the battery is low. */
  low: boolean | undefined;
}

/** The part of a source that names the device and not the value. */
export function deviceKey(source: string): string {
  return source.startsWith(MATTER_PREFIX) ? source.slice(0, source.indexOf('/')) : source.slice(0, source.lastIndexOf('/'));
}

/** Percentage and warning of a device belong together. */
export function batteriesOf(values: ValueInfo[]): Battery[] {
  const batteries = new Map<string, Battery>();
  for (const { source, device, reading } of values) {
    if (reading.type !== 'BatteryLevel' && reading.type !== 'StatusLowBattery') {
      continue;
    }
    const key = deviceKey(source);
    const battery = batteries.get(key) ?? { key, name: device, percent: undefined, low: undefined };
    if (reading.type === 'BatteryLevel') {
      battery.percent = numberOf(reading);
    } else {
      battery.low = isActive(reading);
    }
    batteries.set(key, battery);
  }
  return [...batteries.values()];
}
