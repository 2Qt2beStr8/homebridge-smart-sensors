import { AlwaysOnWatch, readAlwaysOn } from './always-on.js';
import type { AlwaysOnMemory } from './always-on.js';
import { ApplianceWatch, readMemory } from './appliance.js';
import type { ApplianceMemory } from './appliance.js';
import { batteriesOf, deviceKey } from './battery.js';
import type { Battery } from './battery.js';
import { combine, isActive, isMet, numberOf } from './condition.js';
import type { RuleSettings, ValueRef } from './config.js';
import { valueText } from './format.js';
import type { Reading } from './format.js';
import { waterInAir } from './humidity.js';
import { MATTER_PREFIX } from './matter.js';
import type { Log, ValueInfo } from './values.js';

const MINUTE_MS = 60_000;
/** The "finished" sensor stays on for this long, or until the appliance starts again. */
export const FINISHED_MS = 10 * MINUTE_MS;
/** A battery has to be low for this long. Some plugins report 0 % for a moment after their start. */
export const BATTERY_MS = 5 * MINUTE_MS;
/** So much more than the limit a battery needs until it counts as charged. */
const BATTERY_MARGIN = 5;
/** When another battery gets low, the sensor goes off for this long. Otherwise the Home app would not send a new notification. */
export const AGAIN_MS = 5_000;
/** A battery that has not been seen for this long belongs to a device that is gone. */
export const FORGET_MS = 6 * 60 * MINUTE_MS;
const HUMIDITY_MARGIN = 5;

/** The values of all other plugins as they are now. */
export interface Home {
  /** Undefined if the value is not known, for example because its bridge restarts. */
  get(source: string): Reading | undefined;
  batteries(): ValueInfo[];
}

export interface RuleContext {
  name: string;
  log: Log;
  fahrenheit: boolean;
}

/** Decides whether a sensor is on. It is asked again every second. */
export interface Rule {
  readonly on: boolean;
  /** False while a value is missing. Then nothing changes. */
  readonly known: boolean;
  /** What has to survive a restart of Homebridge. Only plain data. */
  readonly memory: object;
  update(home: Home, now: number): void;
  /** Why the sensor is on, for the log. */
  reason(): string;
  stop(): void;
}

interface HoldMemory {
  on: boolean;
  /** Since when the condition is met. */
  since: number | undefined;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function readHold(value: unknown): HoldMemory {
  const { on, since } = record(value);
  return { on: on === true, since: typeof since === 'number' ? since : undefined };
}

/** On when the condition is met for some time, off at once when it is not. While it is unknown, nothing changes and the time goes on. */
function hold(memory: HoldMemory, met: boolean | undefined, now: number, ms: number): void {
  if (met === undefined) {
    return;
  }
  if (!met) {
    memory.on = false;
    memory.since = undefined;
    return;
  }
  // The clock of a small computer can jump after its start.
  if (memory.since === undefined || memory.since > now) {
    memory.since = now;
  }
  if (now - memory.since >= ms) {
    memory.on = true;
  }
}

function describe(ref: ValueRef, reading: Reading | undefined, fahrenheit: boolean): string {
  return `${ref.title} ${(reading && valueText(reading, { language: 'en', fahrenheit })) ?? 'unknown'}`;
}

/** The switch of an outlet. It is next to its power: an outlet that is off may keep its last power reading. */
export function switchOf(source: string): string {
  return source.startsWith(MATTER_PREFIX) ? `${deviceKey(source)}/onOff/onOff` : `${deviceKey(source)}/On`;
}

function isSwitchedOn(home: Home, source: string): boolean | undefined {
  const reading = home.get(switchOf(source));
  return reading && isActive(reading);
}

class ConditionRule implements Rule {
  readonly memory: HoldMemory & { met: boolean[] };
  known = false;
  private text = '';

  constructor(private readonly settings: RuleSettings & { kind: 'rule' }, private readonly context: RuleContext, stored: unknown) {
    const { met } = record(stored);
    this.memory = { ...readHold(stored), met: settings.conditions.map((_, index) => Array.isArray(met) && met[index] === true) };
  }

  get on(): boolean {
    return this.memory.on;
  }

  update(home: Home, now: number): void {
    const { conditions, match, minutes } = this.settings;
    const results = conditions.map(({ source, when }, index) => {
      const met = isMet(when, home.get(source), this.memory.met[index] === true);
      if (met !== undefined) {
        this.memory.met[index] = met;
      }
      return met;
    });
    const met = combine(match, results);
    this.known = met !== undefined;
    if (this.known) {
      this.text = conditions.map(condition => describe(condition, home.get(condition.source), this.context.fahrenheit)).join(', ');
    }
    hold(this.memory, met, now, minutes * MINUTE_MS);
  }

  reason(): string {
    return this.text;
  }

  stop(): void {
    // No timers.
  }
}

class FinishedRule implements Rule {
  readonly memory: ApplianceMemory & { finishedAt: number | undefined };
  known = false;
  private readonly watch: ApplianceWatch;
  private now = 0;

  constructor(private readonly settings: RuleSettings & { kind: 'finished' }, { name, log }: RuleContext, stored: unknown) {
    const { finishedAt } = record(stored);
    this.memory = Object.assign(readMemory(stored), { finishedAt: typeof finishedAt === 'number' ? finishedAt : undefined });
    this.watch = new ApplianceWatch({ watts: settings.watts, finishMs: settings.minutes * MINUTE_MS }, this.memory, event => {
      switch (event) {
        case 'started':
          this.memory.finishedAt = undefined;
          log.info(`${name}: the appliance is running (more than ${this.watch.limit.toFixed(1)} W).`);
          break;
        case 'finished':
          this.memory.finishedAt = Date.now();
          break;
        case 'learned':
          log.debug(`${name}: the appliance counts as running from ${this.watch.limit.toFixed(1)} W.`);
          break;
        case 'silent':
          log.warn(`${name}: the outlet reports 0 W. Very small loads are often reported as 0 W, and then the plugin cannot tell whether the appliance is running.`);
      }
    });
  }

  get on(): boolean {
    const { finishedAt } = this.memory;
    return finishedAt !== undefined && this.now - finishedAt < FINISHED_MS;
  }

  update(home: Home, now: number): void {
    const { source } = this.settings.power;
    const power = numberOf(home.get(source));
    const isOff = isSwitchedOn(home, source) === false;
    this.known = power !== undefined || isOff;
    // The watch leaves everything as it is while the power is unknown.
    this.watch.update(isOff ? power ?? 0 : power, isOff);
    this.now = Math.max(now, this.memory.finishedAt ?? 0);
  }

  reason(): string {
    return `The appliance has finished (less than ${this.watch.limit.toFixed(1)} W)`;
  }

  stop(): void {
    this.watch.stop();
  }
}

class StoppedRule implements Rule {
  readonly memory: AlwaysOnMemory;
  known = false;
  private readonly watch: AlwaysOnWatch;
  private why = '';

  constructor(private readonly settings: RuleSettings & { kind: 'stopped' }, { name, log }: RuleContext, stored: unknown) {
    const { watts, minutes } = settings;
    this.memory = readAlwaysOn(stored);
    this.watch = new AlwaysOnWatch({ pauseMs: minutes * MINUTE_MS, watts, measures: true }, this.memory, {
      onChange: reason => {
        this.why = reason === 'idle' ? `it needs less than ${this.watch.limit.toFixed(1)} W for ${minutes} minutes`
          : reason === 'off' ? 'its outlet is off'
            : reason === 'unreachable' ? 'its outlet does not answer. Is the power gone?' : '';
      },
      onSilent: () => log.warn(`${name}: the outlet has only reported 0 W so far. The plugin can tell if the outlet is off, but not if the appliance has stopped.`),
    });
  }

  get on(): boolean {
    return this.watch.stopped;
  }

  update(home: Home): void {
    const { source } = this.settings.power;
    const reading = home.get(source);
    this.known = reading !== undefined;
    if (!reading) {
      // The bridge of the device restarts. That says nothing about the appliance, so the time starts again.
      this.watch.stop();
      return;
    }
    // A HomeKit device that does not answer has no value. For Matter this only means that nothing was measured.
    const reachable = source.startsWith(MATTER_PREFIX) || reading.value !== undefined;
    this.watch.update({ reachable, on: isSwitchedOn(home, source), power: numberOf(reading) });
  }

  reason(): string {
    return `The appliance should always run, but ${this.why || 'it has stopped'}`;
  }

  stop(): void {
    this.watch.stop();
  }
}

class BatteryRule implements Rule {
  /** Keys and names of the devices whose battery is low. */
  readonly memory: { weak: Record<string, string> };
  known = false;
  private readonly since = new Map<string, number>();
  private readonly seen = new Map<string, number>();
  private readonly levels = new Map<string, number | undefined>();
  private offUntil = 0;
  private now = 0;

  constructor(private readonly settings: RuleSettings & { kind: 'battery' }, stored: unknown) {
    const weak = Object.entries(record(record(stored)['weak'])).filter((item): item is [string, string] => typeof item[1] === 'string' && !settings.exclude.includes(item[0]));
    this.memory = { weak: Object.fromEntries(weak) };
  }

  get on(): boolean {
    return Object.keys(this.memory.weak).length > 0 && this.now >= this.offUntil;
  }

  update(home: Home, now: number): void {
    const wasOn = this.on;
    this.now = now;
    const batteries = batteriesOf(home.batteries()).filter(({ key }) => !this.settings.exclude.includes(key));
    this.known = batteries.length > 0;
    for (const battery of batteries) {
      this.seen.set(battery.key, now);
      this.check(battery, now, wasOn);
    }
    for (const key of Object.keys(this.memory.weak)) {
      const last = this.seen.get(key) ?? now;
      this.seen.set(key, last);
      if (this.known && now - last > FORGET_MS) {
        this.drop(key);
      }
    }
  }

  reason(): string {
    return Object.entries(this.memory.weak).map(([key, name]) => {
      const percent = this.levels.get(key);
      return percent === undefined ? name : `${name} ${percent}%`;
    }).join(', ');
  }

  stop(): void {
    // No timers.
  }

  private check({ key, name, percent, low }: Battery, now: number, wasOn: boolean): void {
    // 0 % without a warning means that the plugin of the device has no value yet.
    const level = percent === 0 && low !== true ? undefined : percent;
    if (level === undefined && (low === undefined || percent === 0)) {
      return;
    }
    this.levels.set(key, level);
    const isWeak = Object.hasOwn(this.memory.weak, key);
    if (low !== true && (level === undefined || level > this.settings.limit + (isWeak ? BATTERY_MARGIN : 0))) {
      this.drop(key);
      return;
    }
    const since = this.since.get(key) ?? now;
    this.since.set(key, since);
    if (isWeak || now - since < BATTERY_MS) {
      return;
    }
    this.memory.weak[key] = name;
    if (wasOn) {
      this.offUntil = now + AGAIN_MS;
    }
  }

  private drop(key: string): void {
    this.since.delete(key);
    this.memory.weak = Object.fromEntries(Object.entries(this.memory.weak).filter(([item]) => item !== key));
  }
}

class VentilationRule implements Rule {
  readonly memory: HoldMemory;
  known = false;
  private text = '';

  constructor(private readonly settings: RuleSettings & { kind: 'ventilation' }, stored: unknown) {
    this.memory = readHold(stored);
  }

  get on(): boolean {
    return this.memory.on;
  }

  update(home: Home, now: number): void {
    const { insideTemperature, insideHumidity, outsideTemperature, outsideHumidity, humidity, difference, minutes } = this.settings;
    const [inTemperature, inHumidity, outTemperature, outHumidity] = [insideTemperature, insideHumidity, outsideTemperature, outsideHumidity]
      .map(ref => numberOf(home.get(ref.source)));
    if (inTemperature === undefined || inHumidity === undefined || outTemperature === undefined || outHumidity === undefined) {
      this.known = false;
      return;
    }
    this.known = true;
    const inside = waterInAir(inTemperature, inHumidity);
    const outside = waterInAir(outTemperature, outHumidity);
    const { on } = this.memory;
    const met = inHumidity >= humidity - (on ? HUMIDITY_MARGIN : 0) && inside - outside >= difference * (on ? 0.5 : 1);
    this.text = `Inside ${inHumidity.toFixed(0)}% and ${inside.toFixed(1)} g/m³ of water, outside ${outside.toFixed(1)} g/m³`;
    hold(this.memory, met, now, minutes * MINUTE_MS);
  }

  reason(): string {
    return this.text;
  }

  stop(): void {
    // No timers.
  }
}

/** @param stored The memory of this rule from the last time. */
export function createRule(settings: RuleSettings, context: RuleContext, stored: unknown): Rule {
  switch (settings.kind) {
    case 'rule': return new ConditionRule(settings, context, stored);
    case 'finished': return new FinishedRule(settings, context, stored);
    case 'stopped': return new StoppedRule(settings, context, stored);
    case 'battery': return new BatteryRule(settings, stored);
    case 'ventilation': return new VentilationRule(settings, stored);
  }
}

/** The values that a rule reads, with a name for the log. The switch of an outlet has no name, because not every outlet has one. */
export function valuesOf(settings: RuleSettings): { source: string; title: string | undefined }[] {
  switch (settings.kind) {
    case 'rule': return settings.conditions;
    case 'finished':
    case 'stopped': return [settings.power, { source: switchOf(settings.power.source), title: undefined }];
    case 'battery': return [];
    case 'ventilation': return [settings.insideTemperature, settings.insideHumidity, settings.outsideTemperature, settings.outsideHumidity];
  }
}
