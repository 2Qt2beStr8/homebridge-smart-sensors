import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Writes a plugin with a few devices: a fridge whose temperature is read from a file, a window with a battery and a washer with its power. */
export function writeTestHome(folder, temperatureFile) {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'package.json'), JSON.stringify({
  name: 'homebridge-test-home', version: '1.0.0', main: 'index.js', keywords: ['homebridge-plugin'], engines: { homebridge: '>=1.8.0', node: '>=22' },
}));
  writeFileSync(join(folder, 'index.js'), `
const { readFileSync } = require('node:fs');
module.exports = api => api.registerPlatform('TestHome', class {
  constructor() {
    this.cached = new Map();
    api.on('didFinishLaunching', () => {
      const { Service: S, Characteristic: C, Formats, Perms, uuid } = api.hap;
      const add = (name, ...parts) => {
        const known = this.cached.get(name);
        const accessory = known ?? new api.platformAccessory(name, uuid.generate(name));
        parts.forEach(part => part(accessory));
        if (!known) api.registerPlatformAccessories('homebridge-test-home', 'TestHome', [accessory]);
      };
      const service = (type, values) => accessory => {
        const item = accessory.getService(type) ?? accessory.addService(type, accessory.displayName);
        Object.entries(values).forEach(([key, value]) => item.updateCharacteristic(C[key], value));
        return item;
      };
      let fridge;
      add('Fridge', accessory => { fridge = service(S.TemperatureSensor, { CurrentTemperature: 9 })(accessory); });
      add('Window', service(S.ContactSensor, { ContactSensorState: 1 }), service(S.Battery, { BatteryLevel: 8, StatusLowBattery: 1 }));
      add('Washer', accessory => {
        // The power as the Eve app reads it. Many plugins offer it.
        class Consumption extends C {
          constructor() {
            super('Consumption', Consumption.UUID, { format: Formats.FLOAT, unit: 'W', perms: [Perms.PAIRED_READ, Perms.NOTIFY], minValue: 0, maxValue: 100000, minStep: 0.1 });
            this.value = 12.5;
          }
        }
        Consumption.UUID = 'E863F10D-079E-48FF-8F27-9C2605A29F52';
        const outlet = service(S.Outlet, { On: true })(accessory);
        if (!outlet.testCharacteristic(Consumption)) outlet.addCharacteristic(Consumption);
        outlet.updateCharacteristic(Consumption, 12.5);
      });
      setInterval(() => fridge.updateCharacteristic(C.CurrentTemperature, Number(readFileSync(${JSON.stringify(temperatureFile)}, 'utf8'))), 500);
    });
  }
  configureAccessory(accessory) { this.cached.set(accessory.displayName, accessory); }
});
`);
}
