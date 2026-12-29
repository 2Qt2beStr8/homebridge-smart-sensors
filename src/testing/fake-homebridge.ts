import { EventEmitter } from 'node:events';
import * as hap from '@homebridge/hap-nodejs';
import type { API, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';
import { SmartSensorsPlatform } from '../platform.js';
import type { Client } from '../values.js';
import type { FakeHome } from './fake-home.js';

/** The part of PlatformAccessory that the plugin uses, on top of the real HomeKit classes. */
class FakeAccessory {
  context: Record<string, unknown> = {};
  private readonly hapAccessory: hap.Accessory;

  constructor(public displayName: string, public readonly UUID: string, public readonly category?: number) {
    this.hapAccessory = new hap.Accessory(displayName, UUID);
  }

  getService(type: Parameters<hap.Accessory['getService']>[0]): hap.Service | undefined {
    return this.hapAccessory.getService(type);
  }

  addService(type: typeof hap.Service.Switch, name: string): hap.Service {
    return this.hapAccessory.addService(type, name);
  }

  removeService(service: hap.Service): void {
    this.hapAccessory.removeService(service);
  }

  updateDisplayName(name: string): void {
    this.displayName = name;
  }
}

/** Homebridge as the plugin sees it. The accessories survive a restart, as in the cache of Homebridge. */
export class FakeHomebridge {
  readonly accessories = new Map<string, PlatformAccessory>();
  readonly lines: string[] = [];
  private events = new EventEmitter();

  /** @param home The devices of other plugins. */
  constructor(private readonly home: FakeHome) {}

  start(config: Record<string, unknown>): void {
    this.events = new EventEmitter();
    const { events, home } = this;
    const api = {
      hap,
      platformAccessory: FakeAccessory,
      user: { configPath: () => '/does/not/exist' },
      on: (name: string, listener: () => void) => events.on(name, listener),
      registerPlatformAccessories: (_plugin: string, _platform: string, items: PlatformAccessory[]) => {
        items.forEach(item => this.accessories.set(item.UUID, item));
      },
      unregisterPlatformAccessories: (_plugin: string, _platform: string, items: PlatformAccessory[]) => {
        items.forEach(item => this.accessories.delete(item.UUID));
      },
      // Homebridge writes the accessories to a file, so only plain data survives.
      updatePlatformAccessories: (items: PlatformAccessory[]) => {
        items.forEach(item => {
          item.context = JSON.parse(JSON.stringify(item.context)) as typeof item.context;
        });
      },
    } as unknown as API;
    const write = (level: string) => (text: string): void => {
      this.lines.push(`${level}: ${text}`);
    };
    const log = { info: write('info'), warn: write('warn'), error: write('error'), debug: () => undefined } as unknown as Logging;
    class TestPlatform extends SmartSensorsPlatform {
      protected override homeClient(): Client {
        return home.client;
      }
    }
    const platform = new TestPlatform(log, { platform: 'SmartSensors', ...config } as PlatformConfig, api);
    this.accessories.forEach(accessory => platform.configureAccessory(accessory));
    events.emit('didFinishLaunching');
  }

  stop(): void {
    this.events.emit('shutdown');
  }

  names(): string[] {
    return [...this.accessories.values()].map(accessory => accessory.displayName).sort();
  }

  services(name: string): hap.Service[] {
    const accessory = [...this.accessories.values()].find(item => item.displayName === name);
    if (!accessory) {
      throw new Error(`There is no accessory called ${name}.`);
    }
    return [hap.Service.ContactSensor, hap.Service.LeakSensor, hap.Service.OccupancySensor, hap.Service.MotionSensor]
      .map(type => accessory.getService(type as never) as unknown as hap.Service | undefined)
      .filter(service => service !== undefined);
  }

  /** The value that the Home app sees. */
  value(name: string, characteristic: 'ContactSensorState' | 'LeakDetected' | 'OccupancyDetected' | 'MotionDetected' | 'StatusActive' | 'ConfiguredName'): unknown {
    const [service] = this.services(name);
    return service?.getCharacteristic(hap.Characteristic[characteristic] as never).value;
  }

  rename(name: string, shown: string): void {
    this.services(name)[0]?.updateCharacteristic(hap.Characteristic.ConfiguredName, shown);
  }
}
