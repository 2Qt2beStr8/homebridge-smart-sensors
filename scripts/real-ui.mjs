/*
 * Installs this plugin next to a real Homebridge with its web interface, and creates a sensor on the settings page,
 * as a user does on a phone. Pictures are saved in the folder "pictures".
 */
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { readSettings } from '../dist/config.js';
import { writeTestHome } from './test-home.mjs';

const root = resolve(import.meta.dirname, '..');
const work = mkdtempSync(join(tmpdir(), 'smart-sensors-ui-'));
const pictures = join(root, 'pictures');
const storage = join(work, 'storage');
const german = process.argv[2] === 'de';
const tr = (en, de) => german ? de : en;
const run = (command, args, cwd) => execFileSync(command, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

mkdirSync(pictures, { recursive: true });
mkdirSync(storage);
writeFileSync(join(work, 'temperature'), '9');
writeFileSync(join(work, 'package.json'), '{ "private": true }');
const [{ filename }] = JSON.parse(run('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], root));
run('npm', ['install', '--no-audit', '--no-fund', 'homebridge', 'homebridge-config-ui-x', join(work, filename)], work);
const modules = join(work, 'node_modules');
writeTestHome(join(modules, 'homebridge-test-home'), join(work, 'temperature'));
const configFile = join(storage, 'config.json');
writeFileSync(configFile, JSON.stringify({
  bridge: { name: 'Test', username: '0E:51:A2:7B:33:03', port: 52_873, pin: '482-15-937' },
  platforms: [{ platform: 'config', name: 'Config', port: 8581, auth: 'none', lang: german ? 'de' : 'en' }, { platform: 'TestHome' }],
}));

const homebridge = spawn(process.execPath, [join(modules, 'homebridge-config-ui-x', 'dist', 'bin', 'hb-service.js'), 'run', '-U', storage, '-P', modules, '--strict-plugin-resolution', '--stdout', '--allow-root'], {
  cwd: work, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, PATH: `${join(modules, '.bin')}:${process.env.PATH}` },
});
const wait = ms => new Promise(done => setTimeout(done, ms));
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const problems = [];
page.on('pageerror', error => problems.push(String(error)));
const picture = name => page.screenshot({ path: join(pictures, `${german ? 'de' : 'en'}-${name}.png`) });

try {
  const api = 'http://127.0.0.1:8581/api';
  const ask = async (path, options = {}) => (await fetch(`${api}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } })).json();
  for (let tries = 0; ; tries += 1) {
    try {
      await ask('/auth/settings');
      break;
    } catch (error) {
      if (tries > 60) throw error;
      await wait(1_000);
    }
  }
  // The web interface wants a first user. It only lives as long as this test.
  const setup = await ask('/setup-wizard/get-setup-wizard-token');
  await ask('/setup-wizard/create-first-user', {
    method: 'POST', headers: { Authorization: `Bearer ${setup.access_token}` }, body: JSON.stringify({ name: 'Test', username: 'test', password: randomUUID(), admin: true }),
  });
  await wait(15_000);
  await page.goto('http://127.0.0.1:8581/plugins');
  await page.getByText(/smart sensors/i).first().waitFor({ timeout: 60_000 });
  await picture('1-plugins');
  const card = page.locator('app-plugin-card', { hasText: /smart sensors/i }).first();
  await card.locator('.dropdown-toggle').click();
  await page.locator('.dropdown-item').filter({ has: page.locator('.fa-sliders') }).locator('visible=true').first().click();
  const frame = page.frameLocator('iframe');
  const button = (en, de) => frame.getByRole('button', { name: tr(en, de) });
  const save = page.getByRole('button', { name: tr('Save', 'Speichern') });
  /** The names of colors and sizes come from the web interface of Homebridge, so they can only be checked here. */
  const readable = async () => frame.locator('#app').evaluate(app => {
    const wide = [...app.querySelectorAll('*')].filter(item => item.getBoundingClientRect().right > innerWidth + 1).map(item => item.className);
    const small = [...app.querySelectorAll('button, input:not([type=checkbox]), select, summary')].filter(item => item.getBoundingClientRect().height < 40).map(item => `${item.tagName} ${item.textContent}`);
    return [...wide.map(item => `too wide: ${item}`), ...small.map(item => `too small: ${item}`)];
  });
  const check = (condition, message) => {
    if (!condition) throw new Error(message);
    console.log(`✓ ${message}`);
  };

  await button('New sensor', 'Neuer Sensor').click();
  await picture('2-templates');
  check((await readable()).length === 0, 'the templates fit on a phone');
  await button('Stale air', 'Luft verbraucht').click();
  await frame.getByLabel(tr('Search the values', 'Werte durchsuchen')).fill('fridge', { timeout: 45_000 });
  check(await frame.locator('.ss-item', { hasText: 'Fridge' }).first().isVisible(), 'the search also finds values that do not fit the template');
  check(await frame.getByText(tr('None of your devices in Homebridge reports a CO2 value.', 'Keines deiner Geräte in Homebridge meldet einen CO2-Wert.')).isVisible(), 'the search says what is missing');
  await picture('3-search');
  await button('Cancel', 'Abbrechen').click();
  await button('New sensor', 'Neuer Sensor').click();
  await button('Device on or off', 'Gerät an oder aus').click();
  await frame.locator('.ss-item', { hasText: 'Washer' }).click({ timeout: 45_000 });
  check(await frame.locator('#when-0').inputValue() === 'active', 'a device that is on can be chosen');
  await button('Cancel', 'Abbrechen').click();
  await button('New sensor', 'Neuer Sensor').click();
  await button('Too warm or too cold', 'Zu warm oder zu kalt').click();
  await frame.locator('.ss-item', { hasText: 'Fridge' }).click({ timeout: 45_000 });
  await picture('3-editor');
  console.log(await frame.locator('#app').innerText(), await readable());
  check((await readable()).length === 0, 'the editor fits on a phone');
  check(await frame.getByText(tr('Now: 9°C', 'Gerade: 9°C')).isVisible(), 'the value of the other plugin is shown');
  console.log('Save while editing:', await save.isDisabled());
  await frame.getByLabel(tr('Limit', 'Grenzwert')).fill('7,5');
  await button('Apply', 'Übernehmen').click();
  await button('New sensor', 'Neuer Sensor').click();
  await button('Battery low', 'Batterie schwach').click();
  await frame.getByText('Window (8 %)').waitFor({ timeout: 45_000 });
  await picture('4-battery');
  await button('Apply', 'Übernehmen').click();
  await frame.getByText(tr('Matter devices', 'Matter-Geräte'), { exact: true }).click();
  await picture('5-list');
  console.log(await frame.locator('#app').innerText(), await readable());
  check((await readable()).length === 0, 'the list fits on a phone');
  check(!await save.isDisabled(), 'the settings can be saved');
  await save.click();
  await wait(3_000);
  await picture('6-saved');
  const saved = JSON.parse(readFileSync(configFile, 'utf8')).platforms.find(item => item.platform === 'SmartSensors');
  check(saved?.sensors.length === 2, 'both sensors are saved');
  check(saved.sensors[0].conditions[0].limit === 7.5 && saved.sensors[0].name === tr('Fridge too warm', 'Kühlschrank zu warm'), 'the settings are complete');
  check(readSettings(saved).problems.length === 0, 'the plugin can read them');
  check(problems.length === 0, 'no errors on the page');

  // Open it again: change one sensor and delete the other one.
  await page.goto('http://127.0.0.1:8581/plugins');
  await card.locator('.dropdown-toggle').click();
  await page.locator('.dropdown-item').filter({ has: page.locator('.fa-sliders') }).locator('visible=true').first().click();
  await button('Edit', 'Bearbeiten').first().click();
  await frame.locator('#name').fill('Cold');
  await button('Apply', 'Übernehmen').click();
  await button('Delete', 'Löschen').nth(1).click();
  await button('Yes, delete', 'Ja, löschen').click();
  await save.click();
  await wait(3_000);
  const changed = JSON.parse(readFileSync(configFile, 'utf8')).platforms.filter(item => item.platform === 'SmartSensors');
  check(changed.length === 1 && changed[0].sensors.length === 1, 'the deleted sensor is gone');
  check(changed[0].sensors[0].name === 'Cold' && changed[0].sensors[0].id === saved.sensors[0].id, 'a new name keeps the ID');
} catch (error) {
  console.error(`✗ ${error.message}`);
  await picture('error').catch(() => undefined);
  console.log(page.url(), await page.locator('body').innerText().catch(() => ''));
  process.exitCode = 1;
} finally {
  console.log('Errors on the page:', problems);
  console.log(readFileSync(configFile, 'utf8'));
  await browser.close();
  homebridge.kill('SIGTERM');
  await wait(6_000);
}
process.exit();
