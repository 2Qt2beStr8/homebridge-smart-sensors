/*
 * Starts a real Homebridge with this plugin and a second plugin that offers a few devices.
 * Checks what the settings page finds, and whether the sensors turn on and off.
 * With "main", the plugin runs in the main bridge instead of its own child bridge.
 */
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { writeTestHome } from './test-home.mjs';
import { createClient, listValues, readBridgeAccess, searchServices } from '../dist/values.js';

const PIN = '031-45-154';
const MAIN = '0E:51:A2:7B:33:01';
const CHILD = '0E:51:A2:7B:33:02';
const MAIN_PORT = 52_871;
const CHILD_PORT = 52_872;
const inMain = process.argv[2] === 'main';
const bridges = inMain ? 1 : 2;
const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'smart-sensors-'));
const plugins = join(work, 'plugins');
const storage = join(work, 'storage');
const temperatureFile = join(work, 'temperature');

mkdirSync(join(plugins, '@2qt2bestr8'), { recursive: true });
mkdirSync(storage);
symlinkSync(root, join(plugins, '@2qt2bestr8', 'homebridge-smart-sensors'));
writeFileSync(temperatureFile, '9');
writeTestHome(join(plugins, 'homebridge-test-home'), temperatureFile);

// The numbers of the accessories are only known when Homebridge runs. So it runs twice.
const config = sensors => ({
  bridge: { name: 'Test', username: MAIN, port: MAIN_PORT, pin: PIN },
  platforms: [{ platform: 'TestHome' }, { platform: 'SmartSensors', name: 'Smart Sensors', debug: true, sensors, ...(inMain ? {} : { _bridge: { username: CHILD, port: CHILD_PORT, name: 'Smart Sensors' } }) }],
});
const configFile = join(storage, 'config.json');
let output = '';
let child;

function start(sensors) {
  writeFileSync(configFile, JSON.stringify(config(sensors)));
  output = '';
  const folder = join(root, 'node_modules', 'homebridge');
  const { bin } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
  const homebridge = join(folder, typeof bin === 'string' ? bin : bin.homebridge);
  child = spawn(process.execPath, [homebridge, '-U', storage, '-P', plugins, '--strict-plugin-resolution', '-I'], { stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', chunk => {
      output += chunk;
      // Without the code for pairing, which fills the whole log.
      process.stdout.write(String(chunk).split('\n').filter(line => !line.includes('\u001b[4')).join('\n'));
    });
  }
}

async function stop() {
  if (!child || child.exitCode !== null) {
    return;
  }
  const ended = new Promise(done => child.once('exit', done));
  child.kill('SIGTERM');
  await ended;
}

const wait = ms => new Promise(done => setTimeout(done, ms));

async function until(check, what, seconds) {
  for (const end = Date.now() + seconds * 1_000; Date.now() < end; await wait(500)) {
    const result = await check();
    if (result) {
      return result;
    }
  }
  throw new Error(`Timeout: ${what}`);
}

/** The sensors as the Home app sees them. */
async function sensors() {
  const response = await fetch(`http://127.0.0.1:${inMain ? MAIN_PORT : CHILD_PORT}/accessories`, { headers: { Authorization: PIN } });
  const { accessories } = await response.json();
  const own = ({ services }) => services[0].characteristics.some(({ value }) => typeof value === 'string' && value.startsWith('sensor-'));
  return Object.fromEntries(accessories.filter(own).map(({ services }) => {
    const [info, sensor] = [services[0], services.find(service => /^(80|83|86|85)$/.test(service.type.replace(/^0+|-.*$/g, '')))];
    const name = info.characteristics.find(({ type }) => type.replace(/^0+|-.*$/g, '') === '23').value;
    return [name, sensor.characteristics.find(({ type }) => /^(6A|70|71|22)$/.test(type.replace(/^0+|-.*$/g, '')))?.value];
  }));
}

/**
 * Listens to a sensor like a home hub does. A hub only sends a notification if the bridge tells it about the change by itself.
 */
async function listen(name) {
  const port = inMain ? MAIN_PORT : CHILD_PORT;
  const response = await fetch(`http://127.0.0.1:${port}/accessories`, { headers: { Authorization: PIN } });
  const { accessories } = await response.json();
  const accessory = accessories.find(({ services }) => services[0].characteristics.some(({ value }) => value === name));
  const { iid } = accessory.services.flatMap(({ characteristics }) => characteristics).find(({ type }) => /^(6A|70|71|22)$/.test(type.replace(/^0+|-.*$/g, '')));
  const events = [];
  const socket = connect(port, '127.0.0.1');
  let received = '';
  socket.on('data', chunk => {
    received += chunk;
    events.length = 0;
    for (const [, body] of received.matchAll(/EVENT\/1\.0 200[^{]*({.*?]})/gs)) {
      events.push(...JSON.parse(body).characteristics.filter(item => item.aid === accessory.aid && item.iid === iid).map(({ value }) => Number(value)));
    }
  });
  const body = JSON.stringify({ characteristics: [{ aid: accessory.aid, iid, ev: true }] });
  socket.write(`PUT /characteristics HTTP/1.1\r\nHost: 127.0.0.1:${port}\r\nAuthorization: ${PIN}\r\nContent-Type: application/hap+json\r\nContent-Length: ${body.length}\r\n\r\n${body}`);
  await until(() => received.includes(' 204 '), 'the bridge accepts the listener', 10);
  return { events, close: () => socket.destroy() };
}

function check(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
  console.log(`✓ ${message}`);
}

try {
  start([]);
  await until(() => output.includes('There is no sensor yet'), 'the plugin starts', 60);
  const access = readBridgeAccess(configFile);
  const quiet = { debug() {}, info() {}, warn() {} };
  const { found, services } = await searchServices(createClient(access, quiet), access.usernames.length);
  const values = listValues(services);
  console.log(values.map(({ source, device, value, numeric, reading }) => `${source} | ${device} | ${value} | ${numeric} | ${JSON.stringify(reading)}`).join('\n'));
  check(found === bridges, 'all bridges are found');
  const source = (device, type) => values.find(item => item.device.includes(device) && type.test(item.reading.type))?.source;
  const temperature = source('Fridge', /^CurrentTemperature$/);
  const power = source('Washer', /^(Current)?Consumption$/);
  check(temperature, 'the temperature is in the list');
  check(source('Window', /^ContactSensorState$/), 'the contact is in the list');
  check(source('Window', /^BatteryLevel$/), 'the battery is in the list');
  check(power, 'the power is in the list');
  await stop();

  start([
    { id: 'a', name: 'Fridge too warm', kind: 'rule', show: 'contact', minutes: 0, conditions: [{ source: temperature, title: 'Fridge: Temperature', when: 'above', limit: 8 }] },
    { id: 'b', name: 'Fridge and window', kind: 'rule', show: 'leak', match: 'all', minutes: 0.1, conditions: [
      { source: temperature, title: 'Fridge: Temperature', when: 'above', limit: 8 }, { source: source('Window', /^ContactSensorState$/), title: 'Window', when: 'active' }] },
    { id: 'c', name: 'Washer runs', kind: 'rule', show: 'motion', minutes: 0, conditions: [{ source: power, title: 'Washer: Power', when: 'above', limit: 5 }] },
    { id: 'd', name: 'Battery low', kind: 'battery', show: 'occupancy', limit: 15 },
    { id: 'e', name: 'Laundry is done', kind: 'finished', show: 'contact', power: { source: power, title: 'Washer' } },
  ]);
  await until(() => output.includes('5 sensors ready'), 'the sensors are ready', 60);
  check(Object.values(await sensors()).every(value => !value), 'all sensors are off at first');
  await until(async () => (await sensors())['Fridge and window'] === 1, 'the sensors turn on', 100);
  const on = await sensors();
  console.log(on);
  check(on['Fridge too warm'] === 1 && Boolean(on['Washer runs']), 'limits turn sensors on, also of a value in watts');
  check(!on['Battery low'] && !on['Laundry is done'], 'the other sensors wait');
  check(!output.includes('was not found in Homebridge'), 'no value is missing');
  check(/chosen values and [23] battery values read/.test(output), 'the batteries are read');
  const again = await searchServices(createClient(access, quiet), access.usernames.length);
  check(again.found === bridges && listValues(again.services).length === values.length, 'the own sensors are not in the list');
  await until(() => output.includes('Laundry is done: the appliance is running'), 'the washer is recognised', 30);
  const hub = await listen('Fridge and window');
  writeFileSync(temperatureFile, '4');
  await until(async () => (await sensors())['Fridge and window'] === 0, 'the sensors turn off', 20);
  check((await sensors())['Fridge too warm'] === 0, 'the sensors turn off again');
  writeFileSync(temperatureFile, '9');
  await until(async () => (await sensors())['Fridge too warm'] === 1, 'the sensor turns on again', 20);
  await until(async () => (await sensors())['Fridge and window'] === 1, 'the leak sensor turns on again', 30);
  await wait(1_000);
  hub.close();
  console.log('A home hub was told:', hub.events);
  check(hub.events.join() === '0,1', 'a home hub is told about every change at once');
  await stop();

  start([{ id: 'a', name: 'Fridge too warm', kind: 'rule', show: 'contact', minutes: 0, conditions: [{ source: temperature, title: 'Fridge: Temperature', when: 'above', limit: 8 }] }]);
  await until(() => output.includes('1 sensor ready'), 'the restart', 60);
  // The line above comes before the bridge listens on its port, so ask until it answers.
  const after = await until(() => sensors().catch(() => undefined), 'the bridge answers after the restart', 30);
  check(after['Fridge too warm'] === 1, 'a restart keeps the state');
  check(Object.keys(after).length === 1, 'deleted sensors are gone');
  check(!/error|generated a warning/i.test(output.replaceAll(/\[debug\].*/g, '')), 'no errors in the log');
  console.log('All checks with a real Homebridge passed.');
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exitCode = 1;
} finally {
  await stop().catch(() => undefined);
  rmSync(work, { recursive: true, force: true });
}
process.exit();
