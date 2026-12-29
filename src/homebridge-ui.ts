import { readFileSync } from 'node:fs';
import type { Reading } from './format.js';
import { isMatterService, matterValues } from './matter.js';
import type { MatterService } from './matter.js';
import { isBattery, missingText } from './values.js';
import type { Log, ValueInfo } from './values.js';

/** Homebridge hands out the values of Matter devices only through its web interface. */
export interface UiAccess {
  /** For example http://127.0.0.1:8581 */
  url: string;
  /** No login is needed when the web interface has none. */
  open: boolean;
  secure: boolean;
  /** Whether Matter is turned on for one of the bridges. */
  matter: boolean;
}

export interface Login {
  username: string;
  password: string;
}

/** The login was refused. It must not be tried again, because the web interface locks after a few attempts. */
export class LoginError extends Error {}

export const LOGIN_HELP = 'Enter the login of a Homebridge user under "Matter devices" in the plugin settings.';

const DEFAULT_PORT = 8581;
const TIMEOUT_MS = 10_000;
/** Homebridge needs a moment after the start until its Matter devices are ready. */
const START_MS = 10_000;
const RETRY_MS = 60_000;
/**
 * How often the devices are read again. A device can disappear without any message, for example when its bridge
 * restarts. After the second try, missing devices are requested this rarely, too.
 */
const SEARCH_MS = 300_000;
/** The list of all devices follows right after the message that it is ready. */
const SETTLE_MS = 2_000;
/** Without any message for this long, the connection is dead. The web interface sends a ping every 25 seconds. */
const SILENCE_MS = 90_000;
const NAMESPACE = '/accessories,';

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

/** Reads how to reach the web interface, from the config.json of Homebridge. */
export function uiAccess(config: unknown): UiAccess | undefined {
  const root = record(config);
  const platforms = (Array.isArray(root['platforms']) ? root['platforms'] : []).map(record);
  const ui = platforms.find(item => item['platform'] === 'config');
  if (!ui) {
    return undefined;
  }
  const isOn = (matter: unknown): boolean => typeof matter === 'object' && matter !== null && record(matter)['enabled'] !== false;
  const host = typeof ui['host'] === 'string' && !['', '::', '0.0.0.0'].includes(ui['host']) ? ui['host'] : '127.0.0.1';
  const secure = Object.keys(record(ui['ssl'])).length > 0;
  return {
    url: `${secure ? 'https' : 'http'}://${host.includes(':') ? `[${host}]` : host}:${Number(ui['port']) || DEFAULT_PORT}`,
    open: ui['auth'] === 'none',
    secure,
    matter: isOn(record(root['bridge'])['matter']) || platforms.some(item => isOn(record(item['_bridge'])['matter'])),
  };
}

export function readUiAccess(configPath: string): UiAccess | undefined {
  try {
    return uiAccess(JSON.parse(readFileSync(configPath, 'utf8')));
  } catch {
    return undefined;
  }
}

async function signIn({ url, open }: UiAccess, login: Login | undefined): Promise<string> {
  if (!open && !login) {
    throw new LoginError(LOGIN_HELP);
  }
  const response = await fetch(`${url}/api/auth/${open ? 'noauth' : 'login'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(open ? {} : login),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 412) {
    throw new LoginError('This Homebridge user has two-factor authentication. Create a user without it for the plugin.');
  }
  if (response.status === 429) {
    throw new LoginError('Homebridge has locked the login after too many attempts. Wait a few minutes, check the login in the plugin settings and restart Homebridge.');
  }
  if (response.status === 401 || response.status === 403) {
    throw new LoginError('Homebridge refused the user name or password under "Matter devices" in the plugin settings.');
  }
  const token = response.ok ? record(await response.json())['access_token'] : undefined;
  if (typeof token !== 'string') {
    throw new Error(`the web interface of Homebridge answered with status ${response.status}`);
  }
  return token;
}

export interface Listener {
  /** New or changed devices. */
  devices(services: MatterService[]): void;
  /** All devices have been requested, and the web interface is done with it. */
  ready(): void;
  closed(): void;
}

/** The live connection that the Accessories page of the web interface uses, too. It speaks the protocol of Socket.IO 4. */
export class UiConnection {
  private silence: NodeJS.Timeout | undefined;

  private constructor(private readonly socket: WebSocket, token: string, private readonly listener: Listener) {
    socket.addEventListener('message', ({ data }) => {
      if (typeof data === 'string') {
        this.receive(data, token);
      }
    });
    socket.addEventListener('close', () => {
      clearTimeout(this.silence);
      listener.closed();
    });
    // A "close" event always follows.
    socket.addEventListener('error', () => undefined);
    this.watch();
  }

  static async open(access: UiAccess, login: Login | undefined, listener: Listener): Promise<UiConnection> {
    if (access.secure) {
      throw new LoginError('Matter devices cannot be read while the web interface of Homebridge uses HTTPS.');
    }
    const token = await signIn(access, login);
    return new UiConnection(new WebSocket(`${access.url.replace(/^http/, 'ws')}/socket.io/?EIO=4&transport=websocket`), token, listener);
  }

  /** Asks for all devices again. */
  request(): void {
    this.send(`42${NAMESPACE}["get-accessories",{}]`);
  }

  close(): void {
    clearTimeout(this.silence);
    this.socket.close();
  }

  private send(text: string): void {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(text);
    }
  }

  private watch(): void {
    clearTimeout(this.silence);
    this.silence = setTimeout(() => this.socket.close(), SILENCE_MS);
  }

  private receive(text: string, token: string): void {
    this.watch();
    if (text.startsWith('0')) {
      this.send(`40${NAMESPACE}${JSON.stringify({ token })}`);
    } else if (text === '2') {
      this.send('3');
    } else if (text.startsWith(`40${NAMESPACE}`)) {
      this.request();
    } else if (text.startsWith(`41${NAMESPACE}`) || text.startsWith(`44${NAMESPACE}`)) {
      this.socket.close();
    } else if (text.startsWith(`42${NAMESPACE}`)) {
      this.event(text.slice(2 + NAMESPACE.length));
    }
  }

  private event(json: string): void {
    let message: unknown;
    try {
      message = JSON.parse(json);
    } catch {
      return;
    }
    const [name, data] = Array.isArray(message) ? message as unknown[] : [];
    switch (name) {
      case 'accessories-data': {
        const services = (Array.isArray(data) ? data : []).filter(isMatterService);
        if (services.length > 0) {
          this.listener.devices(services);
        }
        break;
      }
      case 'matter-accessories-ready-for-control':
        this.listener.ready();
        break;
      case 'matter-accessories-reload-required':
        this.request();
        break;
      default:
    }
  }
}

/** For the settings page: all Matter devices, once. */
export async function searchMatter(access: UiAccess, login: Login | undefined, waitMs = 25_000, settleMs = 500): Promise<MatterService[]> {
  const found = new Map<string, MatterService>();
  let connection: UiConnection | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, waitMs);
      const finish = (action: () => void) => (): void => {
        clearTimeout(timer);
        action();
      };
      UiConnection.open(access, login, {
        devices: services => services.forEach(service => found.set(service.uniqueId, service)),
        // The devices follow right after this message.
        ready: finish(() => setTimeout(resolve, settleMs)),
        closed: finish(() => reject(new Error('the web interface of Homebridge closed the connection'))),
      }).then(opened => {
        connection = opened;
      }, (error: unknown) => finish(() => reject(error instanceof Error ? error : new Error(String(error))))());
    });
  } finally {
    connection?.close();
  }
  return [...found.values()];
}

/** Keeps the chosen values of Matter devices up to date. */
export class MatterHome {
  private readonly readings = new Map<string, Reading>();
  private readonly batteries = new Map<string, ValueInfo>();
  private readonly reported = new Set<string>();
  private connection: UiConnection | undefined;
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private searches = 0;
  private settle: NodeJS.Timeout | undefined;
  /** The values in the list that is arriving. Undefined while no complete list is expected. */
  private seen: Set<string> | undefined;

  /**
   * @param wanted Source of every value and the name for the log. A value without a name may be missing.
   * @param allBatteries Also read the batteries of all devices.
   */
  constructor(
    private readonly access: UiAccess,
    private readonly login: Login | undefined,
    private readonly wanted: ReadonlyMap<string, string | undefined>,
    private readonly log: Log,
    private readonly allBatteries = false,
  ) {}

  start(delayMs = START_MS): void {
    this.timer = setTimeout(() => void this.connect(), delayMs);
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    clearTimeout(this.settle);
    this.connection?.close();
  }

  get(source: string): Reading | undefined {
    return this.readings.get(source);
  }

  batteryValues(): ValueInfo[] {
    return [...this.batteries.values()];
  }

  private async connect(): Promise<void> {
    try {
      const connection = await UiConnection.open(this.access, this.login, {
        devices: services => this.store(services),
        ready: () => this.collect(),
        closed: () => this.lost(),
      });
      if (this.stopped) {
        connection.close();
        return;
      }
      this.connection = connection;
      this.log.debug('Matter devices: signed in to the web interface of Homebridge.');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof LoginError) {
        this.say(`The values of Matter devices cannot be read. ${message}`);
        return;
      }
      this.log.debug(`The web interface of Homebridge does not answer: ${message}`);
      this.retry();
    }
  }

  private retry(): void {
    if (!this.stopped) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.connect(), RETRY_MS);
    }
  }

  /** The values are not current any more. */
  private lost(): void {
    this.connection = undefined;
    clearTimeout(this.settle);
    this.seen = undefined;
    this.readings.clear();
    this.batteries.clear();
    if (!this.stopped) {
      this.log.debug('Matter devices: the connection to the web interface of Homebridge was closed. Trying again in a minute.');
    }
    this.retry();
  }

  private store(services: MatterService[]): void {
    const before = this.readings.size;
    for (const info of services.flatMap(matterValues)) {
      const { source, reading } = info;
      if (this.wanted.has(source)) {
        this.readings.set(source, reading);
        this.seen?.add(source);
      }
      if (this.allBatteries && isBattery(reading.type)) {
        this.batteries.set(source, info);
        this.seen?.add(source);
      }
    }
    if (this.readings.size !== before) {
      this.count();
    }
  }

  private missing(): string[] {
    return [...this.wanted].filter(([source]) => !this.readings.has(source)).map(([, name]) => name).filter(name => name !== undefined);
  }

  private count(): void {
    const missing = this.missing();
    this.log.debug(`Matter devices: ${this.readings.size} of ${this.wanted.size} chosen values read.${missingText(missing)}`);
  }

  /**
   * All devices follow now. Values that are not among them belong to a device that is gone. The web interface sends
   * no list at all when there is no Matter device any more, so the end of the list is a short pause.
   */
  private collect(): void {
    clearTimeout(this.settle);
    this.seen = new Set();
    this.settle = setTimeout(() => {
      const isGone = (source: string): boolean => !this.seen?.has(source);
      const gone = [...this.readings.keys()].filter(isGone);
      const goneBatteries = [...this.batteries.keys()].filter(isGone);
      this.seen = undefined;
      gone.forEach(source => this.readings.delete(source));
      goneBatteries.forEach(source => this.batteries.delete(source));
      if (gone.length > 0) {
        this.count();
      }
      this.check();
    }, SETTLE_MS);
  }

  /** The devices are requested again, sooner while values are missing. A bridge can be slow to start. */
  private check(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const missing = this.missing();
      if (this.stopped) {
        return;
      }
      if (missing.length > 0) {
        this.searches += 1;
      }
      if (this.searches > 1) {
        missing.forEach(name => this.say(`Value "${name}" was not found among the Matter devices of Homebridge. If the device was set up again, choose the value again in the plugin settings.`));
      }
      this.connection?.request();
    }, this.searches < 2 && this.missing().length > 0 ? RETRY_MS : SEARCH_MS);
  }

  private say(message: string): void {
    if (!this.reported.has(message)) {
      this.reported.add(message);
      this.log.warn(message);
    }
  }
}
