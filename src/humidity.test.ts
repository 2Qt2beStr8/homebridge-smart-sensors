import assert from 'node:assert/strict';
import { test } from 'node:test';
import { waterInAir } from './humidity.js';

test('the water in the air matches the tables', () => {
  // Saturated air: 4.8 g at 0 °C, 9.4 g at 10 °C, 17.3 g at 20 °C, 30.4 g at 30 °C.
  for (const [celsius, grams] of [[0, 4.8], [10, 9.4], [20, 17.3], [30, 30.4]] as const) {
    assert.ok(Math.abs(waterInAir(celsius, 100) - grams) < 0.2, `${celsius} °C: ${waterInAir(celsius, 100)}`);
  }
  assert.ok(waterInAir(2, 90) < waterInAir(21, 50), 'cold humid air is drier than warm dry air');
});
