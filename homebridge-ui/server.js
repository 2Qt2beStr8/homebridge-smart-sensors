import { HomebridgePluginUiServer, RequestError } from '@homebridge/plugin-ui-utils';
import { batteriesOf } from '../dist/battery.js';
import { allStateNames, stateNames } from '../dist/condition.js';
import { readLogin } from '../dist/config.js';
import { valueText } from '../dist/format.js';
import { LOGIN_HELP, readUiAccess, searchMatter } from '../dist/homebridge-ui.js';
import { matterValues } from '../dist/matter.js';
import { INSECURE_MODE_HELP, createClient, listValues, readBridgeAccess, searchServices } from '../dist/values.js';

const quietLog = { debug() {}, info() {}, warn() {} };

class SmartSensorsUiServer extends HomebridgePluginUiServer {
  constructor() {
    super();
    this.onRequest('/values', this.values.bind(this));
    this.onRequest('/states', payload => allStateNames(payload?.language === 'de' ? 'de' : 'en'));
    this.ready();
  }

  /** All values of all plugins, with their text as it is now. */
  async values(payload) {
    const access = readBridgeAccess(this.homebridgeConfigPath);
    if (!access) {
      throw new RequestError('The settings of the Homebridge bridge were not found.', { status: 500 });
    }
    const [{ found, services }, matter] = await Promise.all([
      searchServices(createClient(access, quietLog), access.usernames.length),
      this.matter(readLogin(payload?.homebridgeLogin)),
    ]);
    if (found === 0) {
      throw new RequestError(`Homebridge did not allow the plugin to read the devices. ${INSECURE_MODE_HELP}`, { status: 502 });
    }
    const language = payload?.language === 'de' ? 'de' : 'en';
    const format = { language, fahrenheit: payload?.temperatureUnit === 'fahrenheit' };
    const values = [...listValues(services), ...matter.values]
      .sort((a, b) => a.device.localeCompare(b.device) || a.value.localeCompare(b.value));
    return {
      note: matter.note,
      batteries: batteriesOf(values),
      values: values.map(({ source, device, value, reading, numeric }) => ({
        source,
        device,
        value,
        numeric,
        type: reading.type,
        unit: reading.unit ?? '',
        text: valueText(reading, format) ?? '',
        states: numeric ? [] : stateNames(reading.type, language),
      })),
    };
  }

  /** The values of devices that are only available over Matter, or a note why they are missing. */
  async matter(login) {
    const access = readUiAccess(this.homebridgeConfigPath);
    if (!access?.matter) {
      return { values: [] };
    }
    if (!access.open && !login) {
      return { values: [], note: `Devices that a plugin offers over Matter are not in the list. ${LOGIN_HELP}` };
    }
    try {
      return { values: (await searchMatter(access, login)).flatMap(matterValues) };
    } catch (error) {
      return { values: [], note: `The Matter devices could not be read. ${error instanceof Error ? error.message : String(error)}` };
    }
  }
}

new SmartSensorsUiServer();
