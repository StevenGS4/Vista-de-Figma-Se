import test from 'node:test';
import assert from 'node:assert/strict';
import { loanTiming } from '../src/loan-timing.js';

test('préstamo de siete días entra al 10 % final en la hora de Nayarit', () => {
  const timing = utc => loanTiming('2026-12-01', '2026-12-08', new Date(utc));
  assert.equal(timing('2026-12-08T14:11:59Z').upcoming, false);
  assert.deepEqual(timing('2026-12-08T14:12:00Z'), { days: 0, overdue: false, upcoming: true });
  assert.equal(timing('2026-12-09T06:59:59Z').upcoming, true);
  assert.deepEqual(timing('2026-12-09T07:00:00Z'), { days: -1, overdue: true, upcoming: false });
});

test('préstamo de más de siete días entra cuando faltan cinco días completos', () => {
  const timing = utc => loanTiming('2026-12-01', '2026-12-09', new Date(utc));
  assert.equal(timing('2026-12-05T06:59:59Z').upcoming, false);
  assert.equal(timing('2026-12-05T07:00:00Z').upcoming, true);
});
