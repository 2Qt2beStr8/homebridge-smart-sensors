import type { API, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';
import { readSettings } from './config.js';
import type { SensorSettings, Settings } from './config.js';
import { MatterHome, readUiAccess } from './homebridge-ui.js';
import { MATTER_PREFIX } from './matter.js';
import { createRule, valuesOf } from './rules.js';
import type { Home, Rule } from './rules.js';
import { SensorAccessory } from './sensor.js';
import { PLATFORM_NAME, PLUGIN_NAME } from './settings.js';
import { HomeValues, createClient, readBridgeAccess } from './values.js';
import type { Client, Log } from './values.js';

/**
 * After the start, the other plugins need a moment until they know their devices. Until then they report values such as 0 °C.
 * So the sensors keep their last state for this long.
 */
export const WARM_UP_MS = 60_000;
const TICK_MS = 1_000;

interface Sensor {
  settings: SensorSettings;
  rule: Rule;
  accessory: SensorAccessory;
  /** The memory as it was saved the last time. */
  saved: string;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class SmartSensorsPlatform implements DynamicPlatformPlugin {
  private readonly cached = new Map<string, PlatformAccessory>();
  private readonly settings: Settings;
  private readonly sensors: Sensor[] = [];
  private readonly log: Log;
  private values: HomeValues | undefined;
  private matter: MatterHome | undefined;
  private timer: NodeJS.Timeout | undefined;
  private readonly failures = new Set<string>();
  private readonly home: Home = {
    get: source => this.values?.get(source) ?? this.matter?.get(source),
    batteries: () => [...this.values?.batteryValues() ?? [], ...this.matter?.batteryValues() ?? []],
  };

  constructor(
    private readonly homebridgeLog: Logging,
    config: PlatformConfig,
    private readonly api: API,
  ) {
    this.settings = readSettings(config);
    this.log = {
      info: message => homebridgeLog.info(message),
      warn: message => homebridgeLog.warn(message),
      // Without the setting, the lines still appear in the debug mode of Homebridge.
      debug: message => this.settings.debug ? homebridgeLog.info(`[debug] ${message}`) : homebridgeLog.debug(message),
    };
    api.on('didFinishLaunching', () => this.start());
    api.on('shutdown', () => this.stop());
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.cached.set(accessory.UUID, accessory);
  }

  private start(): void {
    const { problems, sensors, complete } = this.settings;
    problems.forEach(problem => this.log.warn(problem));
    sensors.forEach(settings => this.add(settings));
    if (complete) {
      this.removeUnused();
    }
    if (sensors.length === 0) {
      this.log.info('There is no sensor yet. Open the plugin settings and create the first one.');
      return;
    }
    this.log.info(`${sensors.length} ${sensors.length === 1 ? 'sensor' : 'sensors'} ready. The first check follows in a minute, when the other plugins have started.`);
    this.watch();
    this.timer = setTimeout(() => {
      this.tick();
      this.timer = setInterval(() => this.tick(), TICK_MS);
    }, WARM_UP_MS);
  }

  private stop(): void {
    clearTimeout(this.timer);
    this.values?.stop();
    this.matter?.stop();
    for (const sensor of this.sensors) {
      sensor.rule.stop();
      this.save(sensor);
    }
  }

  private add(settings: SensorSettings): void {
    const accessory = this.accessoryFor(settings);
    // With other settings, the old state means nothing any more.
    const signature = JSON.stringify(settings.rule);
    const stored: unknown = accessory.context['signature'] === signature ? accessory.context['memory'] : undefined;
    const rule = createRule(settings.rule, { name: settings.name, log: this.log, fahrenheit: this.settings.fahrenheit }, stored);
    accessory.context['signature'] = signature;
    const sensor: Sensor = { settings, rule, accessory: new SensorAccessory(this.api, accessory, settings, rule.on), saved: '' };
    this.sensors.push(sensor);
    this.save(sensor);
  }

  /** Reads the values of all other plugins that a sensor needs. */
  private watch(): void {
    const rules = this.settings.sensors.map(({ rule }) => rule);
    const allBatteries = rules.some(({ kind }) => kind === 'battery');
    const wanted = new Map<string, string | undefined>();
    for (const { source, title } of rules.flatMap(valuesOf)) {
      wanted.set(source, title ?? wanted.get(source));
    }
    const part = (matter: boolean): Map<string, string | undefined> => new Map([...wanted].filter(([source]) => source.startsWith(MATTER_PREFIX) === matter));
    this.watchMatter(part(true), allBatteries);
    const client = part(false).size > 0 || allBatteries ? this.homeClient() : undefined;
    if (client) {
      this.values = new HomeValues(client, part(false), this.log, allBatteries);
      this.values.start();
    }
  }

  private watchMatter(wanted: Map<string, string | undefined>, allBatteries: boolean): void {
    const access = readUiAccess(this.api.user.configPath());
    const { homebridgeLogin } = this.settings;
    // Batteries of Matter devices are an extra. Without a login, they are left out.
    const canRead = access?.matter === true && (access.open || homebridgeLogin !== undefined);
    if (wanted.size === 0 && !(allBatteries && canRead)) {
      return;
    }
    if (!access) {
      this.log.warn('The values of Matter devices cannot be read: the settings of the Homebridge UI were not found.');
      return;
    }
    this.matter = new MatterHome(access, homebridgeLogin, wanted, this.log, allBatteries);
    this.matter.start();
  }

  /** The connection to the bridges of this Homebridge. */
  protected homeClient(): Client | undefined {
    const access = readBridgeAccess(this.api.user.configPath());
    if (!access) {
      this.log.warn('The values cannot be read: the settings of the Homebridge bridge were not found.');
      return undefined;
    }
    return createClient(access, { info: () => undefined, warn: () => undefined, debug: message => this.homebridgeLog.debug(message) });
  }

  private tick(): void {
    const now = Date.now();
    for (const sensor of this.sensors) {
      try {
        this.check(sensor, now);
      } catch (error) {
        // An unexpected error in one sensor must not stop the others.
        const problem = `${sensor.settings.name}: ${describe(error)}.`;
        if (!this.failures.has(problem)) {
          this.failures.add(problem);
          this.log.warn(problem);
        }
      }
    }
  }

  private check(sensor: Sensor, now: number): void {
    const { rule, accessory, settings } = sensor;
    const before = rule.on;
    rule.update(this.home, now);
    if (rule.on !== before) {
      this.log.info(rule.on ? `${settings.name}: on. ${rule.reason()}.` : `${settings.name}: off.`);
    }
    accessory.set(rule.on, rule.known);
    this.save(sensor);
  }

  /** The state survives a restart of Homebridge, so nothing is reported twice. */
  private save(sensor: Sensor): void {
    const memory = JSON.stringify(sensor.rule.memory);
    if (memory !== sensor.saved) {
      sensor.saved = memory;
      const { accessory } = sensor.accessory;
      accessory.context['memory'] = JSON.parse(memory);
      this.api.updatePlatformAccessories([accessory]);
    }
  }

  /** The accessory from the cache, or a new one. */
  private accessoryFor({ id, name }: SensorSettings): PlatformAccessory {
    const uuid = this.api.hap.uuid.generate(`${PLUGIN_NAME}:${id}`);
    const existing = this.cached.get(uuid);
    if (existing) {
      // Homebridge 1.8 does not have updateDisplayName().
      if (existing.displayName !== name && typeof existing.updateDisplayName === 'function') {
        existing.updateDisplayName(name);
      }
      return existing;
    }
    const accessory = new this.api.platformAccessory(name, uuid, this.api.hap.Categories.SENSOR);
    this.cached.set(uuid, accessory);
    this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
    return accessory;
  }

  private removeUnused(): void {
    const used = new Set(this.sensors.map(({ accessory }) => accessory.accessory.UUID));
    const unused = [...this.cached.values()].filter(({ UUID }) => !used.has(UUID));
    if (unused.length > 0) {
      unused.forEach(({ UUID }) => this.cached.delete(UUID));
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, unused);
      this.log.info(`Removed from HomeKit: ${unused.map(({ displayName }) => displayName).join(', ')}.`);
    }
  }
}
