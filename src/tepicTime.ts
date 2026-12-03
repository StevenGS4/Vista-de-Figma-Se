export const TEPIC_ZONE = "America/Mazatlan";
const civilDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TEPIC_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const localClock = new Intl.DateTimeFormat("sv-SE", {
  timeZone: TEPIC_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const isoDay = /^\d{4}-\d{2}-\d{2}$/;
export const todayInTepic = (now = new Date()) => civilDay.format(now);

export function utcInstant(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)
    ? value.replace(" ", "T") + "Z" : value);
}

export function dateInTepic(value: string) {
  if (!value || isoDay.test(value)) return value;
  const date = utcInstant(value);
  return Number.isNaN(date.getTime()) ? "" : civilDay.format(date);
}

export function formatCivilDate(value?: string | null, fallback = "Sin registro", options?: Intl.DateTimeFormatOptions) {
  if (!value || !isoDay.test(value)) return fallback;
  const date = new Date(value + "T00:00:00Z");
  return Number.isNaN(date.getTime()) ? fallback : date.toLocaleDateString("es-MX", { ...options, timeZone: "UTC" });
}

export function formatTepicTimestamp(value?: string | null, timeStyle: "short" | "medium" = "short") {
  if (!value || isoDay.test(value)) return formatCivilDate(value);
  const date = utcInstant(value);
  return Number.isNaN(date.getTime()) ? "Sin registro" :
    date.toLocaleString("es-MX", { timeZone: TEPIC_ZONE, dateStyle: "short", timeStyle });
}

export function tepicHour(now = new Date()) {
  const [hour, minute] = localClock.format(now).split(":").map(Number);
  return hour + minute / 60;
}

export const civilDaysBetween = (from: string, to: string) =>
  (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000;
