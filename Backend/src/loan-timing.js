const dayMs = 86_400_000;
export const loanGraceDays = 15;
export const loanOfficeHours = { opens: '08:00', closes: '13:30' };
const clockMs = clock => Date.parse('1970-01-01T' + clock + ':00Z');
const opensMs = clockMs(loanOfficeHours.opens);
const closesMs = clockMs(loanOfficeHours.closes);
const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Mazatlan',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

const dayStamp = day => Date.parse(day + 'T00:00:00Z');
const weekday = stamp => new Date(stamp).getUTCDay();
const isWorkday = stamp => weekday(stamp) >= 1 && weekday(stamp) <= 5;
export const isLoanWorkday = day => isWorkday(dayStamp(day));

function officeClock(now) {
  const [day, clock] = localTime.format(now).split(' ');
  const date = dayStamp(day);
  return { date, time: Date.parse(day + 'T' + clock + 'Z') - date + now.getUTCMilliseconds() };
}

export function isLoanOfficeOpen(now = new Date()) {
  const { date, time } = officeClock(now);
  return isWorkday(date) && time >= opensMs && time < closesMs;
}

export function loanOverdueBefore(now = new Date()) {
  const { date, time } = officeClock(now);
  return new Date(date + (time >= closesMs ? dayMs : 0)).toISOString().slice(0, 10);
}

export function isLoanOverdue(dueDate, now = new Date()) {
  return Boolean(dueDate && dueDate < loanOverdueBefore(now));
}

export function loanGracePeriod(dueDate, now = new Date()) {
  if (!dueDate) return { deadline: '', daysLeft: 0, remainingMs: 0, expired: false };
  const deadlineDay = dayStamp(dueDate) + loanGraceDays * dayMs;
  const { date, time } = officeClock(now);
  const remaining = deadlineDay + closesMs - date - time;
  return {
    deadline: new Date(deadlineDay).toISOString().slice(0, 10),
    daysLeft: Math.max(0, Math.ceil(remaining / dayMs)),
    remainingMs: Math.max(0, remaining),
    expired: remaining <= 0,
  };
}

// Shared calculation: the dashboard uses the same reminder threshold as the loan rules.
function reminderLeadMs(start, dueDay) {
  const durationDays = (dueDay - start) / dayMs;
  let reminderMs = 5 * dayMs;
  if (durationDays >= 0 && durationDays <= 7) {
    let workdays = 0;
    for (let day = dueDay; day > start; day -= dayMs) {
      if (isWorkday(day)) workdays++;
    }
    reminderMs = Math.max(1, workdays) * (closesMs - opensMs) * 0.1;
  }
  return reminderMs;
}

export function loanReminderStartsAt(loanDate, dueDate) {
  const start = dayStamp(loanDate), dueDay = dayStamp(dueDate);
  if (!Number.isFinite(start) || !Number.isFinite(dueDay)) return '';
  // A reminder cannot exist before the loan's recorded date. This value
  // represents local Tepic civil time, not a UTC instant.
  return new Date(Math.max(start, dueDay + closesMs - reminderLeadMs(start, dueDay)))
    .toISOString().slice(0, 19).replace('T', ' ');
}

export function loanTiming(loanDate, dueDate, now = new Date()) {
  const start = dayStamp(loanDate);
  const dueDay = dayStamp(dueDate);
  const durationDays = (dueDay - start) / dayMs;
  const { date, time } = officeClock(now);
  const days = (dueDay - date) / dayMs;
  const remainingMs = dueDay + closesMs - date - time;
  const reminderMs = reminderLeadMs(start, dueDay);
  return {
    days,
    overdue: remainingMs <= 0,
    upcoming: durationDays >= 0 && remainingMs > 0 && remainingMs <= reminderMs,
  };
}
