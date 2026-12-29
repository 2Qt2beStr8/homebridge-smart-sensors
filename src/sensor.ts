import type { API, PlatformAccessory, Service } from 'homebridge';
import type { RuleSettings, SensorSettings, ShowAs } from './config.js';
import { MANUFACTURER } from './settings.js';

const MODELS: Record<RuleSettings['kind'], string> = {
  rule: 'Rule',
  finished: 'Appliance finished',
  stopped: 'Appliance stopped',
  battery: 'Low battery',
  ventilation: 'Ventilation',
};

/** One sensor in the Home app. */
export class SensorAccessory {
  private readonly service: Service;
  private on: boolean;
  private active = true;

  constructor(private readonly api: API, readonly accessory: PlatformAccessory, private readonly settings: SensorSettings, on: boolean) {
    const { Service: S, Characteristic: C } = api.hap;
    this.on = on;
    const info = accessory.getService(S.AccessoryInformation) ?? accessory.addService(S.AccessoryInformation);
    info
      .setCharacteristic(C.Manufacturer, MANUFACTURER)
      .setCharacteristic(C.Model, MODELS[settings.rule.kind])
      // HomeKit needs more than one character. An ID that was written by hand can be shorter.
      .setCharacteristic(C.SerialNumber, `sensor-${settings.id}`);
    // The kind of sensor can be changed in the settings.
    const types = { contact: S.ContactSensor, leak: S.LeakSensor, occupancy: S.OccupancySensor, motion: S.MotionSensor } satisfies Record<ShowAs, unknown>;
    for (const [show, type] of Object.entries(types)) {
      const old = show === settings.show ? undefined : accessory.getService(type);
      if (old) {
        accessory.removeService(old);
      }
    }
    const type = types[settings.show];
    this.service = accessory.getService(type) ?? accessory.addService(type, settings.name);
    this.label();
    this.state().onGet(() => this.value());
    this.service.getCharacteristic(C.StatusActive).onGet(() => this.active);
    this.push();
  }

  /** @param active False while a value is missing. The sensor keeps its state then. */
  set(on: boolean, active: boolean): void {
    if (on === this.on && active === this.active) {
      return;
    }
    this.on = on;
    this.active = active;
    this.push();
  }

  private push(): void {
    this.state().updateValue(this.value());
    this.service.updateCharacteristic(this.api.hap.Characteristic.StatusActive, this.active);
  }

  private state() {
    const { Characteristic: C } = this.api.hap;
    switch (this.settings.show) {
      case 'contact': return this.service.getCharacteristic(C.ContactSensorState);
      case 'leak': return this.service.getCharacteristic(C.LeakDetected);
      case 'occupancy': return this.service.getCharacteristic(C.OccupancyDetected);
      case 'motion': return this.service.getCharacteristic(C.MotionDetected);
    }
  }

  /** In HomeKit, 1 stands for an open contact, for water and for an occupied room. */
  private value(): boolean | number {
    return this.settings.show === 'motion' ? this.on : Number(this.on);
  }

  /** A name that the user has given in the Home app stays. */
  private label(): void {
    const C = this.api.hap.Characteristic;
    const { name } = this.settings;
    const before: unknown = this.service.getCharacteristic(C.Name).value;
    this.service.addOptionalCharacteristic(C.ConfiguredName);
    const shown: unknown = this.service.getCharacteristic(C.ConfiguredName).value;
    this.service.updateCharacteristic(C.Name, name);
    if (!shown || shown === before) {
      this.service.updateCharacteristic(C.ConfiguredName, name);
    }
  }
}
