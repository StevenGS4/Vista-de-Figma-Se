import test from 'node:test';
import assert from 'node:assert/strict';
import { isLoanOfficeOpen, isLoanOverdue, isLoanWorkday, loanGracePeriod, loanTiming } from '../src/loan-timing.js';

test('un día tiene 33 minutos de aviso y vence al cierre en Nayarit', () => {
  const timing = utc => loanTiming('2026-12-03', '2026-12-04', new Date(utc));
  assert.equal(timing('2026-12-04T19:56:59Z').upcoming, false);
  assert.deepEqual(timing('2026-12-04T19:57:00Z'), { days: 0, overdue: false, upcoming: true });
  assert.equal(timing('2026-12-04T20:29:59Z').upcoming, true);
  assert.deepEqual(timing('2026-12-04T20:30:00Z'), { days: 0, overdue: true, upcoming: false });
  assert.equal(isLoanOverdue('2026-12-04', new Date('2026-12-07T15:00:00Z')), true);
});

test('siete días naturales contienen cinco jornadas para el aviso del 10 %', () => {
  const timing = utc => loanTiming('2026-12-01', '2026-12-08', new Date(utc));
  assert.equal(timing('2026-12-08T17:44:59Z').upcoming, false);
  assert.equal(timing('2026-12-08T17:45:00Z').upcoming, true);
});

test('más de siete días conserva el aviso a cinco días del cierre', () => {
  const timing = utc => loanTiming('2026-12-01', '2026-12-09', new Date(utc));
  assert.equal(timing('2026-12-04T20:29:59Z').upcoming, false);
  assert.equal(timing('2026-12-04T20:30:00Z').upcoming, true);
});

test('las devoluciones se registran desde la apertura hasta antes del cierre, de lunes a viernes', () => {
  assert.equal(isLoanOfficeOpen(new Date('2026-12-04T14:59:59Z')), false);
  assert.equal(isLoanOfficeOpen(new Date('2026-12-04T15:00:00Z')), true);
  assert.equal(isLoanOfficeOpen(new Date('2026-12-04T20:29:59Z')), true);
  assert.equal(isLoanOfficeOpen(new Date('2026-12-04T20:30:00Z')), false);
  assert.equal(isLoanOfficeOpen(new Date('2026-12-05T15:00:00Z')), false);
  assert.equal(isLoanWorkday('2026-12-05'), false);
});

test('los 15 días naturales terminan a las 13:30 de Tepic incluso al cambiar de año', () => {
  const grace = utc => loanGracePeriod('2026-12-23', new Date(utc));
  assert.deepEqual(grace('2026-12-23T20:30:00Z'), { deadline: '2027-01-07', daysLeft: 15, expired: false });
  assert.deepEqual(grace('2027-01-07T20:29:59Z'), { deadline: '2027-01-07', daysLeft: 1, expired: false });
  assert.deepEqual(grace('2027-01-07T20:30:00Z'), { deadline: '2027-01-07', daysLeft: 0, expired: true });
});
