import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import type { RuleSettings } from './config.js';
import type { Reading } from './format.js';
import { AGAIN_MS, BATTERY_MS, FINISHED_MS, FORGET_MS, createRule, switchOf, valuesOf } from './rules.js';
import type { Home, Rule } from './rules.js';
import type { ValueInfo } from './values.js';

const MINUTE = 60_000;

class TestHome implements Home {
  readonly values = new Map<string, Reading>();
  cells: ValueInfo[] = [];

  get(source: string): Reading | undefined {
    return this.values.get(source);
  }

  batteries(): ValueInfo[] {
    return this.cells;
  }

  set(source: string, value: Reading['value'], type = 'CurrentTemperature', unit?: string): void {
    this.values.set(source, { type, service: '', value, unit });
  }

  battery(name: string, percent: number | undefined, low?: number): void {
    this.cells = this.cells.filter(item => item.device !== name);
    const add = (type: string, value: Reading['value']): void => {
      this.cells.push({ source: `b/${name}/1/${type}`, device: name, value: type, numeric: true, reading: { type, service: 'Battery', value, unit: type === 'BatteryLevel' ? 'percentage' : undefined } });
    };
    add('BatteryLevel', percent);
    if (low !== undefined) {
      add('StatusLowBattery', low);
    }
  }
}

function setup(t: TestContext, settings: RuleSettings) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  const home = new TestHome();
  const lines: string[] = [];
  const write = (message: string): void => {
    lines.push(message);
  };
  const create = (stored?: unknown): Rule => createRule(settings, { name: 'Test', fahrenheit: false, log: { debug: () => undefined, info: write, warn: write } }, stored);
  const box = { rule: create() };
  t.after(() => box.rule.stop());
  return {
    home,
    lines,
    get rule() {
      return box.rule;
    },
    /** Lets time pass, with a check every second. Returns the state at the end. */
    pass(ms: number): boolean {
      for (let left = ms; left > 0; left -= 1_000) {
        box.rule.update(home, Date.now());
        t.mock.timers.tick(1_000);
      }
      box.rule.update(home, Date.now());
      return box.rule.on;
    },
    /** Homebridge restarts. Only plain data survives. */
    restart(): void {
      box.rule.stop();
      box.rule = create(JSON.parse(JSON.stringify(box.rule.memory)));
    },
  };
}

const ref = (source: string) => ({ source, title: source });
const fridge: RuleSettings = { kind: 'rule', match: 'all', minutes: 10, conditions: [{ ...ref('fridge'), when: { kind: 'above', limit: 8 } }] };

test('a sensor waits until its condition is met long enough, and ends at once', t => {
  const s = setup(t, fridge);
  assert.equal(s.pass(MINUTE), false);
  assert.equal(s.rule.known, false);
  s.home.set('fridge', 9.14, 'CurrentTemperature', 'celsius');
  assert.equal(s.pass(9 * MINUTE + 59_000), false);
  assert.equal(s.pass(2_000), true);
  assert.equal(s.rule.known, true);
  assert.equal(s.rule.reason(), 'fridge 9.1°C');
  s.home.set('fridge', 7.8, 'CurrentTemperature', 'celsius');
  assert.equal(s.pass(MINUTE), true, 'inside the margin');
  s.home.set('fridge', 7.4, 'CurrentTemperature', 'celsius');
  assert.equal(s.pass(0), false);
  s.home.set('fridge', 9);
  assert.equal(s.pass(9 * MINUTE), false, 'the time starts again');
});

test('an unknown value changes nothing, and the time goes on', t => {
  const s = setup(t, fridge);
  s.home.set('fridge', 9);
  s.pass(5 * MINUTE);
  s.home.values.clear();
  assert.equal(s.pass(10 * MINUTE), false);
  s.home.set('fridge', 9);
  assert.equal(s.pass(0), true);
  s.home.values.clear();
  assert.equal(s.pass(60 * MINUTE), true);
  assert.equal(s.rule.known, false);
});

test('the state and the time survive a restart', t => {
  const s = setup(t, fridge);
  s.home.set('fridge', 9);
  s.pass(8 * MINUTE);
  s.restart();
  assert.equal(s.pass(MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
  s.restart();
  assert.equal(s.rule.on, true, 'before the first value');
  s.home.set('fridge', 7.8);
  assert.equal(s.pass(0), true, 'also inside the margin');
});

test('a clock that jumps back does not block a sensor', t => {
  const s = setup(t, fridge);
  s.home.set('fridge', 9);
  s.rule.update(s.home, Date.now() + 100 * 24 * 60 * MINUTE);
  assert.equal(s.pass(11 * MINUTE), true);
});

test('several conditions: all of them, or any of them', t => {
  const conditions = [{ ...ref('window'), when: { kind: 'active' } }, { ...ref('heating'), when: { kind: 'above', limit: 20 } }] as const;
  const both = setup(t, { kind: 'rule', match: 'all', minutes: 0, conditions: [...conditions] });
  both.home.set('window', 1, 'ContactSensorState');
  assert.equal(both.pass(0), false);
  both.home.set('heating', 21);
  assert.equal(both.pass(0), true);
  assert.equal(both.rule.reason(), 'window open, heating 21');
  t.mock.timers.reset();
  const one = setup(t, { kind: 'rule', match: 'any', minutes: 0, conditions: [...conditions] });
  one.home.set('window', 1, 'ContactSensorState');
  assert.equal(one.pass(0), true);
});

test('an appliance that has finished is reported for ten minutes', t => {
  const s = setup(t, { kind: 'finished', power: ref('u/1/2/CurrentConsumption'), watts: undefined, minutes: 5 });
  const watts = (value: number | undefined): void => s.home.set('u/1/2/CurrentConsumption', value, 'CurrentConsumption', 'W');
  watts(0.5);
  s.pass(MINUTE);
  watts(2_000);
  assert.equal(s.pass(30 * MINUTE), false);
  assert.match(s.lines[0] ?? '', /is running/);
  watts(1.5);
  assert.equal(s.pass(4 * MINUTE), false);
  assert.equal(s.pass(MINUTE + 2_000), true);
  assert.match(s.rule.reason(), /finished \(less than 10.0 W\)/);
  s.restart();
  assert.equal(s.pass(MINUTE), true);
  assert.equal(s.pass(FINISHED_MS), false);
  assert.equal(s.pass(60 * MINUTE), false, 'only once');

  watts(500);
  s.pass(MINUTE);
  s.home.set('u/1/2/On', false, 'On');
  assert.equal(s.pass(0), true, 'switched off: finished at once, although the last power reading stays');
  s.home.set('u/1/2/On', true, 'On');
  assert.equal(s.pass(MINUTE), false, 'it runs again');
});

test('an appliance that runs is not reported as finished when Homebridge or its outlet is away', t => {
  const s = setup(t, { kind: 'finished', power: ref('p/1/2/CurrentConsumption'), watts: 20, minutes: 5 });
  s.home.set('p/1/2/CurrentConsumption', 300);
  s.pass(MINUTE);
  s.home.values.clear();
  assert.equal(s.pass(60 * MINUTE), false);
  assert.equal(s.rule.known, false);
  s.restart();
  s.home.set('p/1/2/CurrentConsumption', 3);
  assert.equal(s.pass(4 * MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
});

test('a freezer that stands still is reported', t => {
  const power = 'matter:x/electricalPowerMeasurement/activePower';
  const s = setup(t, { kind: 'stopped', power: ref(power), watts: undefined, minutes: 180 });
  s.home.set(power, 80);
  s.pass(20 * MINUTE);
  s.home.set(power, 1);
  assert.equal(s.pass(179 * MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
  assert.match(s.rule.reason(), /less than 8.0 W for 180 minutes/);
  s.home.set(power, 80);
  assert.equal(s.pass(0), false);
  s.home.set('matter:x/onOff/onOff', false, 'On');
  assert.equal(s.pass(9 * MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
  assert.match(s.rule.reason(), /outlet is off/);
});

test('a freezer is not reported when only its bridge restarts, but when its outlet does not answer', t => {
  const power = 'u/1/2/CurrentConsumption';
  const s = setup(t, { kind: 'stopped', power: ref(power), watts: undefined, minutes: 60 });
  s.home.set(power, 80);
  s.pass(MINUTE);
  s.home.values.clear();
  assert.equal(s.pass(600 * MINUTE), false);
  assert.equal(s.rule.known, false);
  s.home.set(power, undefined);
  assert.equal(s.pass(9 * MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
  assert.match(s.rule.reason(), /does not answer/);
});

test('one sensor watches the batteries of all devices', t => {
  const s = setup(t, { kind: 'battery', limit: 15, exclude: ['b/Phone/1'] });
  assert.equal(s.pass(MINUTE), false);
  assert.equal(s.rule.known, false);
  s.home.battery('Phone', 3);
  s.home.battery('Door', 80, 0);
  s.home.battery('Bath', 0, 0);
  assert.equal(s.pass(2 * BATTERY_MS), false, 'left out, full, and 0 % without a warning');
  s.home.battery('Door', 15, 0);
  assert.equal(s.pass(BATTERY_MS - 1_000), false);
  assert.equal(s.pass(2_000), true);
  assert.equal(s.rule.reason(), 'Door 15%');

  s.home.battery('Window', undefined, 1);
  s.pass(BATTERY_MS - 1_000);
  assert.equal(s.rule.on, true);
  assert.equal(s.pass(1_000), false, 'off for a moment, so that the second battery is reported, too');
  assert.equal(s.pass(AGAIN_MS), true);
  assert.equal(s.rule.reason(), 'Door 15%, Window');

  s.restart();
  assert.equal(s.pass(MINUTE), true);
  s.home.battery('Window', undefined, 0);
  s.home.battery('Door', 19, 0);
  assert.equal(s.pass(MINUTE), true, 'not charged yet');
  s.home.battery('Door', 100, 0);
  assert.equal(s.pass(0), false);
});

test('a device that is gone does not keep the battery sensor on', t => {
  const s = setup(t, { kind: 'battery', limit: 15, exclude: [] });
  s.home.battery('Door', 5);
  s.home.battery('Bath', 90);
  assert.equal(s.pass(BATTERY_MS + 1_000), true);
  s.home.cells = s.home.cells.filter(item => item.device !== 'Door');
  assert.equal(s.pass(MINUTE), true);
  s.rule.update(s.home, Date.now() + FORGET_MS);
  assert.equal(s.rule.on, false);
});

test('two batteries that get low together are one message', t => {
  const s = setup(t, { kind: 'battery', limit: 15, exclude: [] });
  s.home.battery('Door', 5);
  s.home.battery('Bath', 6);
  s.pass(BATTERY_MS - 1_000);
  assert.equal(s.pass(1_000), true);
});

test('airing helps when it is humid inside and the air outside holds less water', t => {
  const s = setup(t, {
    kind: 'ventilation', insideTemperature: ref('it'), insideHumidity: ref('ih'), outsideTemperature: ref('ot'), outsideHumidity: ref('oh'), humidity: 60, difference: 2, minutes: 5,
  });
  s.home.set('it', 21);
  s.home.set('ih', 65);
  s.home.set('ot', 5);
  assert.equal(s.pass(10 * MINUTE), false);
  assert.equal(s.rule.known, false);
  s.home.set('oh', 90);
  assert.equal(s.pass(4 * MINUTE), false);
  assert.equal(s.pass(2 * MINUTE), true);
  assert.equal(s.rule.reason(), 'Inside 65% and 11.9 g/m³ of water, outside 6.1 g/m³');
  s.home.set('ih', 56);
  assert.equal(s.pass(MINUTE), true);
  s.home.set('ih', 54);
  assert.equal(s.pass(0), false);

  // A humid summer day: open windows would make it worse.
  s.home.set('ih', 65);
  s.home.set('ot', 26);
  s.home.set('oh', 70);
  assert.equal(s.pass(10 * MINUTE), false);
});

test('names the values that a rule needs', () => {
  assert.equal(switchOf('0E:01/5/8/CurrentConsumption'), '0E:01/5/8/On');
  assert.equal(switchOf('matter:a:left/electricalPowerMeasurement/activePower'), 'matter:a:left/onOff/onOff');
  assert.deepEqual(valuesOf({ kind: 'finished', power: ref('a/1/2/W'), watts: undefined, minutes: 5 }), [{ source: 'a/1/2/W', title: 'a/1/2/W' }, { source: 'a/1/2/On', title: undefined }]);
  assert.deepEqual(valuesOf({ kind: 'battery', limit: 1, exclude: [] }), []);
});
