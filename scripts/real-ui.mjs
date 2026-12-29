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
  console.log((await card.innerHTML()).replaceAll(/<!--.*?-->/gs, ''));
  await card.locator('button, a, [role=button]').first().click();
  await wait(2_000);
  await picture('2-menu');
  console.log(await page.locator('body').innerText());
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
