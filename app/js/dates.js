// Calendar days as "YYYY-MM-DD", always in the device's own time zone.

const two = (n) => String(n).padStart(2, '0');

export function dayOf(date = new Date()) {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function toDate(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // noon: a clock change cannot move the day
}

export function shiftDay(day, by) {
  const date = toDate(day);
  date.setDate(date.getDate() + by);
  return dayOf(date);
}

export function isDay(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && dayOf(toDate(text)) === text;
}
