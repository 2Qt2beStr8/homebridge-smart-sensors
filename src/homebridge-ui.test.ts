import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { MatterHome, searchMatter, uiAccess } from './homebridge-ui.js';
import type { UiAccess } from './homebridge-ui.js';
import { until } from './testing/until.js';
import { FakeUi, matterDevice } from './testing/fake-ui.js';

const login = { username: 'clock', password: 'pass word' };
const plug = (watts: number, id = 'plug'): object => matterDevice(id, 'Washer', 'OnOffPlugInUnit', { electricalPowerMeasurement: { activePower: watts * 1_000 } });
const power = 'matter:plug/electricalPowerMeasurement/activePower';

async function setup(t: TestContext): Promise<{ ui: FakeUi; access: UiAccess }> {
  const ui = await FakeUi.start();
  t.after(() => ui.stop());
  return { ui, access: { url: ui.url, open: false, secure: false, matter: true } };
}

function watch(t: TestContext, access: UiAccess, wanted: string[], user: typeof login | undefined = login): { home: MatterHome; lines: string[] } {
  const lines: string[] = [];
  const home = new MatterHome(access, user, new Map(wanted.map(source => [source, source])), { debug: () => undefined, info: () => undefined, warn: line => lines.push(line) });
  t.after(() => home.stop());
  home.start(0);
  return { home, lines };
}

test('reads from the settings of Homebridge how to reach its web interface', () => {
  const ui = (extra: object, bridge: object = {}): UiAccess | undefined => uiAccess({ bridge, platforms: [null, { platform: 'config', ...extra }] });
  assert.deepEqual(ui({}), { url: 'http://127.0.0.1:8581', open: false, secure: false, matter: false });
  assert.deepEqual(ui({ port: 8080, auth: 'none', host: '0.0.0.0' }, { matter: { port: 5530 } }), { url: 'http://127.0.0.1:8080', open: true, secure: false, matter: true });
  assert.equal(ui({ host: '192.168.1.5', ssl: { selfSigned: true } })?.url, 'https://192.168.1.5:8581');
  assert.equal(ui({}, { matter: { enabled: false } })?.matter, false);
  assert.equal(uiAccess({ platforms: [{ platform: 'config' }, { platform: 'Tuya', _bridge: { matter: {} } }] })?.matter, true);
  assert.equal(uiAccess({ platforms: [] }), undefined);
});

test('finds all Matter devices for the settings page', async t => {
  const { ui, access } = await setup(t);
  ui.devices = [plug(5), matterDevice('lamp', 'Lamp', 'OnOffLight', { onOff: { onOff: true } })];
  assert.deepEqual((await searchMatter(access, login)).map(item => item.serviceName), ['Washer', 'Lamp']);
  assert.deepEqual(ui.logins, [['/api/auth/login', login]]);
  assert.equal(ui.received[0], '40/accessories,{"token":"secret-token"}');
  await until(() => ui.connections === 0, 'the connection is closed');
  await searchMatter({ ...access, open: true }, undefined);
  assert.deepEqual(ui.logins[1], ['/api/auth/noauth', {}]);
});

test('explains why the login does not work, and does not try again', async t => {
  const { ui, access } = await setup(t);
  await assert.rejects(searchMatter(access, undefined), /Enter the login of a Homebridge user/);
  await assert.rejects(searchMatter({ ...access, secure: true }, login), /HTTPS/);
  for (const [status, message] of [[403, /refused the user name or password/], [412, /two-factor/], [429, /too many attempts/]] as const) {
    ui.refuse = status;
    await assert.rejects(searchMatter(access, login), message);
  }
  ui.refuse = 403;
  ui.logins = [];
  const { lines } = watch(t, access, [power]);
  await until(() => lines.length === 1, 'the reason is reported');
  assert.match(lines[0] ?? '', /Matter devices cannot be read\. Homebridge refused/);
  assert.doesNotMatch(lines[0] ?? '', /pass word/);
  assert.equal(ui.logins.length, 1);
});

test('keeps the values of Matter devices up to date', async t => {
  const { ui, access } = await setup(t);
  ui.devices = [plug(5), plug(7, 'other')];
  const { home } = watch(t, access, [power]);
  await until(() => home.get(power)?.value === 5, 'the first value');
  assert.equal(home.get('matter:other/electricalPowerMeasurement/activePower'), undefined);
  ui.emit('accessories-data', [plug(1_500)]);
  await until(() => home.get(power)?.value === 1_500, 'the change');
  ui.ping();
  await until(() => ui.received.includes('3'), 'the ping is answered');

  // Homebridge has restarted behind the web interface.
  ui.devices = [plug(9)];
  ui.emit('matter-accessories-reload-required');
  await until(() => home.get(power)?.value === 9, 'the devices are read again');
  ui.drop();
  await until(() => home.get(power) === undefined, 'old values are forgotten');
});

test('forgets the values of devices that are not in a new list', async t => {
  const { ui, access } = await setup(t);
  const other = 'matter:other/electricalPowerMeasurement/activePower';
  ui.devices = [plug(5), plug(7, 'other')];
  const { home } = watch(t, access, [power, other]);
  await until(() => home.get(power) !== undefined && home.get(other) !== undefined, 'both values');

  // One device was removed.
  ui.devices = [plug(6)];
  ui.emit('matter-accessories-reload-required');
  await until(() => home.get(other) === undefined, 'the removed device is forgotten');
  assert.equal(home.get(power)?.value, 6);

  // The last one was removed: the web interface sends no list then.
  ui.devices = [];
  ui.emit('matter-accessories-reload-required');
  await until(() => home.get(power) === undefined, 'no device is left');
});

test('connects again after a while', async t => {
  const { ui, access } = await setup(t);
  ui.devices = [plug(5)];
  const { home } = watch(t, access, [power]);
  await until(() => home.get(power) !== undefined, 'the first value');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  ui.drop();
  const wait = async (condition: () => boolean): Promise<void> => {
    for (let round = 0; round < 500 && !condition(); round += 1) {
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.ok(condition());
  };
  await wait(() => home.get(power) === undefined);
  t.mock.timers.tick(60_000);
  t.mock.timers.reset();
  await until(() => home.get(power)?.value === 5, 'the value is back');
});
