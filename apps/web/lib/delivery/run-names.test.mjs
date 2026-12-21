import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryRunName, runQualifier } from './run-names.ts';

test('run titles follow the scheduled date while preserving an optional qualifier', () => {
  assert.equal(deliveryRunName('2026-12-21', 'Afternoon'), 'Monday, Dec 21, 2026 · Afternoon');
  assert.equal(deliveryRunName('2026-12-22', 'Afternoon'), 'Tuesday, Dec 22, 2026 · Afternoon');
  assert.equal(deliveryRunName('2026-12-21'), 'Monday, Dec 21, 2026');
  assert.equal(runQualifier('Monday, Dec 21, 2026 · Afternoon'), 'Afternoon');
  assert.equal(runQualifier('Monday, Dec 21, 2026'), '');
  assert.equal(runQualifier('Daily Run 12/18/26'), '');
  assert.equal(runQualifier('Morning run'), 'Morning run');
});
