const dayMs = 86_400_000;
const localTime = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Mazatlan',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});

export function loanTiming(loanDate, dueDate, now = new Date()) {
  const start = Date.parse(loanDate + 'T00:00:00Z');
  const dueDay = Date.parse(dueDate + 'T00:00:00Z');
  const durationDays = (dueDay - start) / dayMs;
  const [localDay, localClock] = localTime.format(now).split(' ');
  const localNow = Date.parse(localDay + 'T' + localClock + 'Z');
  const days = (dueDay - Date.parse(localDay + 'T00:00:00Z')) / dayMs;
  // Las devoluciones se registran con fecha civil y vencen al terminar ese día.
  const remainingMs = dueDay + dayMs - localNow - now.getUTCMilliseconds();
  const reminderMs = dayMs * (durationDays > 7 ? 5 : Math.max(1, durationDays) * 0.1);

  return {
    days,
    overdue: days < 0,
    upcoming: durationDays >= 0 && remainingMs > 0 && remainingMs <= reminderMs,
  };
}
