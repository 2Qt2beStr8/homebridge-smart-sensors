import type { Language, Reading } from './format.js';

/** What a value has to be. Limits of temperatures are always in degrees Celsius. */
export type When =
  | { kind: 'active' }
  | { kind: 'inactive' }
  | { kind: 'above'; limit: number; margin?: number | undefined }
  | { kind: 'below'; limit: number; margin?: number | undefined };

/** HomeKit states that mean "something is up", for types where this is not simply every value except 0. */
const ACTIVE_STATES: Record<string, number[]> = {
  AirQuality: [4, 5],
  ChargingState: [1],
  CurrentDoorState: [0, 2, 3, 4],
  TargetDoorState: [0],
  CurrentHeaterCoolerState: [2, 3],
  LockCurrentState: [0, 2, 3],
  LockTargetState: [0],
  SecuritySystemCurrentState: [4],
  SecuritySystemTargetState: [0, 1, 2],
};

/** Texts that mean the opposite of "something is up". */
const INACTIVE_TEXTS = new Set(['false', 'off', '0', 'inactive']);

type Pair = readonly [active: string, inactive: string];
const OPEN: Record<Language, Pair> = { en: ['open', 'closed'], de: ['offen', 'geschlossen'] };
const ON: Record<Language, Pair> = { en: ['on', 'off'], de: ['an', 'aus'] };
const ALARM: Record<Language, Pair> = { en: ['alarm', 'no alarm'], de: ['Alarm', 'kein Alarm'] };
const LOCK: Record<Language, Pair> = { en: ['not locked', 'locked'], de: ['nicht verriegelt', 'verriegelt'] };
const HEATING: Record<Language, Pair> = { en: ['heating or cooling', 'not heating or cooling'], de: ['heizt oder kühlt', 'heizt und kühlt nicht'] };
const OTHER: Record<Language, Pair> = { en: ['active', 'not active'], de: ['aktiv', 'nicht aktiv'] };

/** How the two states of a type are called in the settings. */
const PAIRS: Record<string, Record<Language, Pair>> = {
  Active: ON,
  On: ON,
  InUse: ON,
  OutletInUse: { en: ['in use', 'not in use'], de: ['in Benutzung', 'nicht in Benutzung'] },
  AirQuality: { en: ['bad', 'not bad'], de: ['schlecht', 'nicht schlecht'] },
  CarbonDioxideDetected: { en: ['too high', 'ok'], de: ['zu hoch', 'in Ordnung'] },
  CarbonMonoxideDetected: ALARM,
  ChargingState: { en: ['charging', 'not charging'], de: ['lädt', 'lädt nicht'] },
  ContactSensorState: OPEN,
  CurrentDoorState: { en: ['not closed', 'closed'], de: ['nicht geschlossen', 'geschlossen'] },
  TargetDoorState: OPEN,
  CurrentHeaterCoolerState: HEATING,
  CurrentHeatingCoolingState: HEATING,
  TargetHeatingCoolingState: ON,
  FilterChangeIndication: { en: ['due', 'not due'], de: ['fällig', 'nicht fällig'] },
  LeakDetected: { en: ['water', 'dry'], de: ['Wasser', 'trocken'] },
  LockCurrentState: LOCK,
  LockTargetState: LOCK,
  MotionDetected: { en: ['motion', 'no motion'], de: ['Bewegung', 'keine Bewegung'] },
  OccupancyDetected: { en: ['occupied', 'empty'], de: ['belegt', 'frei'] },
  SecuritySystemCurrentState: ALARM,
  SecuritySystemTargetState: ON,
  SmokeDetected: { en: ['smoke', 'no smoke'], de: ['Rauch', 'kein Rauch'] },
  StatusLowBattery: { en: ['low', 'ok'], de: ['schwach', 'in Ordnung'] },
};

export function stateNames(type: string, language: Language): Pair {
  return (PAIRS[type] ?? OTHER)[language];
}

/** The names of all types that have their own, for the settings page. */
export function allStateNames(language: Language): Record<string, Pair> {
  return Object.fromEntries(Object.entries(PAIRS).map(([type, names]) => [type, names[language]]));
}

/** Open, on, motion, smoke, low battery and so on. Undefined if there is no value. */
export function isActive({ type, value }: Reading): boolean | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  const states = ACTIVE_STATES[type];
  if (states) {
    return states.includes(Number(value));
  }
  return typeof value === 'string' ? !INACTIVE_TEXTS.has(value.trim().toLowerCase()) : Number(value) !== 0;
}

/** The value as a number. Undefined if there is none. */
export function numberOf(reading: Reading | undefined): number | undefined {
  const value = reading?.value;
  if (value === null || value === undefined || value === '' || typeof value === 'string') {
    return undefined;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

/** So far a value has to come back until the condition is over. Otherwise the sensor would flutter when a value stays close to its limit. */
export function marginOf(limit: number, unit: string | undefined): number {
  switch (unit) {
    case 'celsius': return 0.5;
    case 'percentage': return 2;
    default: return Math.abs(limit) * 0.05;
  }
}

/**
 * Whether the condition is met. Undefined if the value is not known.
 *
 * @param before Whether it was met the last time.
 */
export function isMet(when: When, reading: Reading | undefined, before: boolean): boolean | undefined {
  if (!reading) {
    return undefined;
  }
  if (when.kind === 'active' || when.kind === 'inactive') {
    const active = isActive(reading);
    return active === undefined ? undefined : active === (when.kind === 'active');
  }
  const number = numberOf(reading);
  if (number === undefined) {
    return undefined;
  }
  const margin = before ? when.margin ?? marginOf(when.limit, reading.unit) : 0;
  return when.kind === 'above' ? number > when.limit - margin : number < when.limit + margin;
}

/** AND and OR with values that may be unknown: undefined if the unknown ones decide. */
export function combine(match: 'all' | 'any', results: (boolean | undefined)[]): boolean | undefined {
  const decides = match === 'any';
  if (results.includes(decides)) {
    return decides;
  }
  return results.includes(undefined) ? undefined : !decides;
}
