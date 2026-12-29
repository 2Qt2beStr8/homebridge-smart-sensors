import { createHash } from 'node:crypto';
import type { PlatformConfig } from 'homebridge';
import type { When } from './condition.js';
import type { Login } from './homebridge-ui.js';

/** A value of another plugin. */
export interface ValueRef {
  /** Which value it is, see values.ts and matter.ts. */
  source: string;
  /** Name for the log. */
  title: string;
}

export type Condition = ValueRef & { when: When };

/** How the sensor appears in the Home app. */
export const SHOW_AS = ['contact', 'leak', 'occupancy', 'motion'] as const;
export type ShowAs = typeof SHOW_AS[number];

export type RuleSettings =
  /** On when one or more conditions are met for some time. */
  | { kind: 'rule'; match: 'all' | 'any'; conditions: Condition[]; minutes: number }
  /** On for ten minutes after an appliance has finished. */
  | { kind: 'finished'; power: ValueRef; watts: number | undefined; minutes: number }
  /** On when an appliance that should always run needs no power. */
  | { kind: 'stopped'; power: ValueRef; watts: number | undefined; minutes: number }
  /** On when the battery of any device is low. */
  | { kind: 'battery'; limit: number; exclude: string[] }
  /** On when it is humid inside and air from outside makes the room drier. */
  | { kind: 'ventilation'; insideTemperature: ValueRef; insideHumidity: ValueRef; outsideTemperature: ValueRef; outsideHumidity: ValueRef; humidity: number; difference: number; minutes: number };

export interface SensorSettings {
  /** Stays the same when the sensor gets a new name, so rooms and automations are kept. */
  id: string;
  name: string;
  show: ShowAs;
  rule: RuleSettings;
}

export interface Settings {
  sensors: SensorSettings[];
  /** Temperatures in the log. */
  fahrenheit: boolean;
  /** The Homebridge user for the values of Matter devices. */
  homebridgeLogin: Login | undefined;
  /** Write more to the log. */
  debug: boolean;
  /** What is wrong in the settings, for the log. */
  problems: string[];
  /** False if a sensor was left out. Then no accessory may be removed: a typing error must not cost rooms and automations. */
  complete: boolean;
}

const MAX_NAME_LENGTH = 64;
const MAX_MINUTES = 10_080;
export const DEFAULTS = { finished: 5, stopped: 180, battery: 15, humidity: 60, difference: 2, ventilation: 5 } as const;

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Trimmed text. Undefined if there is none. */
function text(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') {
    return undefined;
  }
  return String(value).trim() || undefined;
}

/** A number, also one that was typed with a comma. */
function number(value: unknown): number | undefined {
  const entered = Number(text(value)?.replace(',', '.') ?? NaN);
  return Number.isFinite(entered) ? entered : undefined;
}

/** A name that HomeKit accepts: letters, numbers, spaces and simple punctuation, with a letter or number at both ends. */
export function homeName(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}\p{Zs}’'&!._:;()/,-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, MAX_NAME_LENGTH)
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
}

/** User name and password. Undefined without a user name. */
export function readLogin(value: unknown): Login | undefined {
  const entry = record(value);
  const username = text(entry['username']);
  return username ? { username, password: typeof entry['password'] === 'string' ? entry['password'] : '' } : undefined;
}

function readRef(value: unknown): ValueRef | undefined {
  const entry = record(value);
  const source = text(entry['source']);
  return source ? { source, title: text(entry['title']) ?? 'Value' } : undefined;
}

/** Minutes, or the default if they make no sense. */
function readMinutes(value: unknown, fallback: number, least = 0): number {
  const minutes = number(value);
  return minutes === undefined || minutes < least ? fallback : Math.min(minutes, MAX_MINUTES);
}

function readWatts(value: unknown): number | undefined {
  const watts = number(value);
  return watts !== undefined && watts > 0 ? watts : undefined;
}

/** A text instead of a rule says what is missing. */
function readRule(entry: Record<string, unknown>): RuleSettings | string {
  const kind = text(entry['kind']) ?? 'rule';
  switch (kind) {
    case 'rule':
      return readConditions(entry);
    case 'finished':
    case 'stopped': {
      const power = readRef(entry['power']);
      return power
        ? { kind, power, watts: readWatts(entry['watts']), minutes: readMinutes(entry['minutes'], DEFAULTS[kind], 0.5) }
        : 'the power of the appliance is missing';
    }
    case 'battery': {
      const limit = number(entry['limit']);
      return {
        kind,
        limit: limit !== undefined && limit >= 0 && limit <= 100 ? limit : DEFAULTS.battery,
        exclude: list(entry['exclude']).filter(item => typeof item === 'string'),
      };
    }
    case 'ventilation': {
      const insideTemperature = readRef(entry['insideTemperature']);
      const insideHumidity = readRef(entry['insideHumidity']);
      const outsideTemperature = readRef(entry['outsideTemperature']);
      const outsideHumidity = readRef(entry['outsideHumidity']);
      if (!insideTemperature || !insideHumidity || !outsideTemperature || !outsideHumidity) {
        return 'temperature and humidity are needed from inside and outside';
      }
      const humidity = number(entry['humidity']);
      const difference = number(entry['difference']);
      return {
        kind,
        insideTemperature,
        insideHumidity,
        outsideTemperature,
        outsideHumidity,
        humidity: humidity !== undefined && humidity > 0 && humidity < 100 ? humidity : DEFAULTS.humidity,
        difference: difference !== undefined && difference > 0 ? difference : DEFAULTS.difference,
        minutes: readMinutes(entry['minutes'], DEFAULTS.ventilation),
      };
    }
    default:
      return `"${kind}" is not a known kind of sensor`;
  }
}

function readConditions(entry: Record<string, unknown>): RuleSettings | string {
  const conditions: Condition[] = [];
  for (const item of list(entry['conditions']).map(record)) {
    const ref = readRef(item);
    if (!ref) {
      return 'a value is missing';
    }
    const kind = text(item['when']);
    if (kind === 'active' || kind === 'inactive') {
      conditions.push({ ...ref, when: { kind } });
      continue;
    }
    if (kind !== 'above' && kind !== 'below') {
      return `the condition for "${ref.title}" is missing`;
    }
    const limit = number(item['limit']);
    if (limit === undefined) {
      return `the limit for "${ref.title}" is missing`;
    }
    const margin = number(item['margin']);
    conditions.push({ ...ref, when: { kind, limit, ...(margin !== undefined && margin >= 0 ? { margin } : {}) } });
  }
  if (conditions.length === 0) {
    return 'it has no condition';
  }
  return { kind: 'rule', match: entry['match'] === 'any' ? 'any' : 'all', conditions, minutes: readMinutes(entry['minutes'], 0) };
}

export function readSettings(config: PlatformConfig): Settings {
  const problems: string[] = [];
  const sensors: SensorSettings[] = [];
  const entries = list(config['sensors']).map(record);
  for (const [index, entry] of entries.entries()) {
    const name = homeName(text(entry['name']) ?? '');
    const label = name ? `Sensor "${name}"` : `Sensor ${index + 1}`;
    if (!name) {
      problems.push(`${label}: the name is missing. It needs at least one letter or number.`);
      continue;
    }
    // The settings page gives every sensor an ID. A sensor that was written by hand is known by its name.
    const id = text(entry['id']) ?? createHash('sha256').update(name).digest('hex').slice(0, 12);
    if (sensors.some(sensor => sensor.id === id || sensor.name === name)) {
      problems.push(`${label}: there is already a sensor with this name or ID. It is left out.`);
      continue;
    }
    const rule = readRule(entry);
    if (typeof rule === 'string') {
      problems.push(`${label}: ${rule}. The sensor does not work. Open it in the plugin settings.`);
      continue;
    }
    const show = SHOW_AS.find(item => item === entry['show']) ?? 'contact';
    sensors.push({ id, name, show, rule });
  }
  return {
    sensors,
    fahrenheit: config['temperatureUnit'] === 'fahrenheit',
    homebridgeLogin: readLogin(config['homebridgeLogin']),
    debug: config['debug'] === true,
    problems,
    complete: sensors.length === entries.length,
  };
}
