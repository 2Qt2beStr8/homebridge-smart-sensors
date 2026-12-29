import { readFileSync } from 'node:fs';
import { HapClient } from '@homebridge/hap-client';
import type { CharacteristicType, HapClientLogger, HapEvInstance, ServiceType } from '@homebridge/hap-client';
import { isWord } from './format.js';
import type { Reading } from './format.js';
import { MANUFACTURER } from './settings.js';

/** The bridges of this Homebridge and their PINs, from its config.json. */
export interface BridgeAccess {
  pin: string;
  pins: Record<string, string>;
  usernames: string[];
}

/** A value that can be chosen in the settings. */
export interface ValueInfo {
  source: string;
  device: string;
  value: string;
  reading: Reading;
  /** A number that can be compared with a limit, not a state such as open or closed. */
  numeric: boolean;
}

/** The part of HapClient that is used here. */
export type Client = Pick<HapClient, 'getAllServices' | 'monitorCharacteristics' | 'refreshInstances' | 'destroy' | 'on'>;

export interface Log {
  debug(message: string): void;
  info(message: string): void;
  warn(message: string): void;
}

/** Several bridges are found within a short time. They are read together. */
const SETTLE_MS = 2_000;
/** Missing values are searched again this often. */
const SEARCH_MS = 300_000;
/** Changes arrive by themselves. This is only a safety net, because reading can make other plugins ask their devices. */
const REFRESH_MS = 900_000;
const READABLE_FORMATS = new Set(['bool', 'int', 'float', 'string', 'uint8', 'uint16', 'uint32', 'uint64']);
/** Names, settings and technical data that make no sense in a sensor. */
const HIDDEN_SERVICES = new Set(['ProtocolInformation', 'AccessoryRuntimeInformation', 'CameraRTPStreamManagement', 'ServiceLabel']);
const BATTERY_TYPES = new Set(['BatteryLevel', 'StatusLowBattery']);
const HIDDEN_TYPES = new Set([
  'ConfiguredName', 'Name', 'Version', 'ServiceLabelIndex', 'ServiceLabelNamespace', 'Identifier', 'IsConfigured', 'StatusActive', 'StatusFault',
  'TemperatureDisplayUnits', 'LockPhysicalControls', 'ValveType', 'ProgrammableSwitchEvent', 'ActiveIdentifier', 'SleepDiscoveryMode', 'InputSourceType',
  'CurrentVisibilityState', 'TargetVisibilityState', 'VolumeControlType', 'ConfigurationState', 'CharacteristicValueActiveTransitionCount',
  'ResetTotal', 'HistoryStatus', 'HistoryEntries', 'HistoryRequest', 'ConfigCommand', 'Char11E', 'SetTime', 'LastActivation', 'OpenDuration', 'ClosedDuration', 'Sensitivity',
]);

export const INSECURE_MODE_HELP = 'Turn on "Enable UI Accessory Control" in the Homebridge UI (Settings > Startup & Environment) and restart Homebridge.';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

/** Reads what is needed to talk to the bridges. Undefined if the main bridge has no PIN. */
export function bridgeAccess(config: unknown): BridgeAccess | undefined {
  const root = record(config);
  const main = record(root['bridge']);
  if (typeof main['pin'] !== 'string' || typeof main['username'] !== 'string') {
    return undefined;
  }
  const access: BridgeAccess = { pin: main['pin'], pins: {}, usernames: [main['username'].toUpperCase()] };
  for (const list of [root['platforms'], root['accessories']]) {
    for (const block of Array.isArray(list) ? list : []) {
      const child = record(record(block)['_bridge']);
      if (typeof child['username'] === 'string') {
        const username = child['username'].toUpperCase();
        access.usernames.push(username);
        if (typeof child['pin'] === 'string') {
          access.pins[username] = child['pin'];
        }
      }
    }
  }
  return access;
}

export function readBridgeAccess(configPath: string): BridgeAccess | undefined {
  try {
    return bridgeAccess(JSON.parse(readFileSync(configPath, 'utf8')));
  } catch {
    return undefined;
  }
}

/** A client for the bridges of this Homebridge only. Other Homebridge installations in the network are left alone. */
export function createClient(access: BridgeAccess, log: Log, searchMs = 60_000): HapClient {
  // The messages of the client are for developers. The plugin writes its own.
  const quiet = (message: string): void => log.debug(message);
  const logger: HapClientLogger = { debug: quiet, info: quiet, warn: quiet, error: quiet };
  return new HapClient({
    pin: access.pin,
    pins: access.pins,
    ownUsernames: access.usernames,
    logger,
    config: { instanceAllowList: access.usernames, discoveryTimeout: searchMs },
  });
}

/** Identifies a value: bridge, accessory, service and type. These numbers stay the same as long as the accessory exists. */
function sourceOf(service: ServiceType, characteristic: CharacteristicType): string {
  return `${service.instance.username}/${service.aid}/${service.iid}/${characteristic.type}`;
}

function toReading(characteristic: CharacteristicType): Reading {
  const { type, serviceType, value, unit, minStep, status } = characteristic;
  // With a status other than 0, the accessory does not answer. The value is an old one then.
  return { type, service: serviceType, value: status ? undefined : value, unit, minStep };
}

/** The sensors of this plugin are left out. Otherwise a sensor could depend on itself. */
function isUsable(service: ServiceType): boolean {
  return !service.hidden && !HIDDEN_SERVICES.has(service.type) && service.accessoryInformation.Manufacturer !== MANUFACTURER;
}

function deviceOf(service: ServiceType): string {
  const accessory = String(service.accessoryInformation.Name ?? '');
  return accessory && !service.serviceName.includes(accessory) ? `${accessory}: ${service.serviceName}` : service.serviceName;
}

function toInfo(service: ServiceType, item: CharacteristicType): ValueInfo {
  const numeric = item.format !== 'bool' && item.format !== 'string' && !isWord(item.type);
  return { source: sourceOf(service, item), device: deviceOf(service), value: item.description, reading: toReading(item), numeric };
}

export function isBattery(type: string): boolean {
  return BATTERY_TYPES.has(type);
}

/** All values that can be chosen, sorted by device. */
export function listValues(services: ServiceType[]): ValueInfo[] {
  return services
    .filter(isUsable)
    .flatMap(service => service.serviceCharacteristics
      .filter(item => item.canRead && READABLE_FORMATS.has(item.format) && !HIDDEN_TYPES.has(item.type))
      .map(item => toInfo(service, item)))
    .sort((a, b) => a.device.localeCompare(b.device) || a.value.localeCompare(b.value));
}

/** For the settings page: reads all services of the bridges that answer. A bridge can be turned off, so the search does not wait for all of them. */
export async function searchServices(client: Client, bridges: number, waitMs = 10_000, quietMs = 3_000): Promise<{ found: number; services: ServiceType[] }> {
  const found = new Set<string>();
  await new Promise<void>(resolve => {
    let timer = setTimeout(resolve, waitMs);
    client.on('instance-discovered', instance => {
      found.add(instance.username);
      clearTimeout(timer);
      timer = setTimeout(resolve, found.size >= bridges ? 0 : quietMs);
    });
  });
  try {
    return { found: found.size, services: found.size > 0 ? await client.getAllServices() : [] };
  } finally {
    client.destroy();
  }
}

/** For the debug log. */
export function missingText(names: string[]): string {
  return names.length > 0 ? ` Missing: ${names.join(', ')}.` : '';
}

/** Keeps the chosen values up to date. */
export class HomeValues {
  private readonly readings = new Map<string, Reading>();
  private readonly batteries = new Map<string, ValueInfo>();
  private services: ServiceType[] = [];
  private bridges = 0;
  private settle: NodeJS.Timeout | undefined;
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly reported = new Set<string>();
  private loading: Promise<void> = Promise.resolve();
  private stopped = false;

  /**
   * @param wanted Source of every value and the name for the log. A value without a name may be missing.
   * @param allBatteries Also read the batteries of all devices.
   */
  constructor(
    private readonly client: Client,
    private readonly wanted: ReadonlyMap<string, string | undefined>,
    private readonly log: Log,
    private readonly allBatteries = false,
  ) {}

  start(): void {
    const load = (): void => {
      clearTimeout(this.settle);
      this.settle = setTimeout(() => this.load(), SETTLE_MS);
    };
    this.client.on('instance-discovered', () => {
      this.bridges += 1;
      load();
    });
    this.client.on('instance-configuration-changed', load);
    this.client.on('discovery-ended', () => this.report());
    this.timers.push(
      setInterval(() => {
        if (this.missing().length > 0) {
          this.client.refreshInstances();
        }
      }, SEARCH_MS),
      setInterval(() => void this.refresh(this.services), REFRESH_MS),
    );
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.settle);
    this.timers.forEach(timer => clearInterval(timer));
    this.client.destroy();
  }

  get(source: string): Reading | undefined {
    return this.readings.get(source);
  }

  batteryValues(): ValueInfo[] {
    return [...this.batteries.values()];
  }

  private isWanted(service: ServiceType, item: CharacteristicType): boolean {
    return this.wanted.has(sourceOf(service, item)) || (this.allBatteries && isBattery(item.type) && isUsable(service));
  }

  private missing(): string[] {
    return [...this.wanted].filter(([source, name]) => name !== undefined && !this.readings.has(source)).map(([source]) => source);
  }

  private load(): void {
    this.loading = this.loading.then(() => this.readAll()).catch((error: unknown) => {
      this.log.debug(`The values could not be read: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  private async readAll(): Promise<void> {
    const services = (await this.client.getAllServices())
      .filter(service => service.serviceCharacteristics.some(item => this.isWanted(service, item)));
    if (this.stopped) {
      return;
    }
    this.services = services;
    this.readings.clear();
    this.batteries.clear();
    this.store(services);
    const missing = missingText(this.missing().map(source => this.wanted.get(source) ?? source));
    this.log.debug(`HomeKit devices: ${this.readings.size} of ${this.wanted.size} chosen values and ${this.batteries.size} battery values read.${missing}`);
    if (services.length === 0) {
      return;
    }
    const monitor = await this.client.monitorCharacteristics(services);
    monitor.on('service-update', updated => this.store(updated));
    monitor.on('monitor-close', instance => this.forget(instance));
    monitor.on('monitor-refresh', instance => void this.refresh(this.ofBridge(instance)));
  }

  private ofBridge(instance: HapEvInstance): ServiceType[] {
    return this.services.filter(service => service.instance.username === instance.username);
  }

  /** The bridge is gone, usually because it restarts. Its values are not current any more. */
  private forget(instance: HapEvInstance): void {
    for (const service of this.ofBridge(instance)) {
      for (const item of service.serviceCharacteristics) {
        this.readings.delete(sourceOf(service, item));
        this.batteries.delete(sourceOf(service, item));
      }
    }
  }

  private async refresh(services: ServiceType[]): Promise<void> {
    await Promise.all(services.map(async service => {
      let answered = true;
      try {
        answered = await service.refreshCharacteristics?.() !== undefined;
      } catch {
        // One of the values has no answer. The others are current, and the status says which.
      }
      if (answered && !this.stopped) {
        this.store([service]);
      }
    }));
  }

  private store(services: ServiceType[]): void {
    for (const service of services) {
      for (const item of service.serviceCharacteristics) {
        const source = sourceOf(service, item);
        if (this.wanted.has(source)) {
          this.readings.set(source, toReading(item));
        }
        if (this.allBatteries && isBattery(item.type) && isUsable(service)) {
          this.batteries.set(source, toInfo(service, item));
        }
      }
    }
  }

  /** After the first search: explains why a value is missing. */
  private report(): void {
    const say = (message: string): void => {
      if (!this.reported.has(message)) {
        this.reported.add(message);
        this.log.warn(message);
      }
    };
    if (this.bridges === 0) {
      say(`No values can be read from Homebridge. ${INSECURE_MODE_HELP}`);
      return;
    }
    for (const source of this.missing()) {
      say(`Value "${this.wanted.get(source) ?? source}" was not found in Homebridge. If the device was set up again, choose the value again in the plugin settings.`);
    }
  }
}
