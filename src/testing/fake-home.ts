import { EventEmitter } from 'node:events';
import type { CharacteristicType, HapInstance, ServiceType } from '@homebridge/hap-client';
import type { Client } from '../values.js';

/** Plugins also use units of their own, such as W. */
type Value = Pick<CharacteristicType, 'type' | 'value'> & Partial<Omit<CharacteristicType, 'unit'>> & { unit?: string };

/** Stands in for the HomeKit client: bridges with services whose values a test can change. */
export class FakeHome {
  readonly events = new EventEmitter();
  readonly monitor = new EventEmitter();
  services: ServiceType[] = [];
  searches = 0;
  refreshes = 0;
  destroyed = false;

  get client(): Client {
    return {
      on: (name: string, listener: (...args: unknown[]) => void) => this.events.on(name, listener),
      getAllServices: async () => this.services,
      monitorCharacteristics: async () => this.monitor,
      refreshInstances: () => {
        this.searches += 1;
      },
      destroy: () => {
        this.destroyed = true;
      },
    } as unknown as Client;
  }

  add(username: string, aid: number, name: string, type: string, values: Value[], manufacturer = 'Test'): ServiceType {
    const instance = { username, name: 'homebridge' } as HapInstance;
    const service = {
      aid,
      iid: 8,
      type,
      serviceName: name,
      accessoryInformation: { Name: name, Manufacturer: manufacturer },
      instance,
      values: {},
      serviceCharacteristics: values.map((value, index) => ({
        aid, iid: 10 + index, serviceType: type, description: value.type, format: 'float', canRead: true, canWrite: false, ev: true, perms: ['pr', 'ev'], ...value,
      })),
    } as unknown as ServiceType;
    service.refreshCharacteristics = async () => {
      this.refreshes += 1;
      return service;
    };
    this.services.push(service);
    return service;
  }

  /** A bridge is found in the network. */
  discover(username: string): void {
    this.events.emit('instance-discovered', { username });
  }

  change(service: ServiceType, value: CharacteristicType['value'], status = 0): void {
    Object.assign(service.serviceCharacteristics[0] ?? {}, { value, status });
    this.monitor.emit('service-update', [service]);
  }
}
