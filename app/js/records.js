// What the app stores, and how two copies of it are joined.
//
// Every measurement is a record of its own: { id, value, edited, device }.
// A weight typed on the phone and calories typed on the computer for the same
// day are two records, so joining the two devices keeps both. A cleared field
// keeps its record with the value null, so that clearing it travels too.

import { isDay } from './dates.js';

const number = (min, max, decimals, more = {}) => ({ type: 'number', min, max, decimals, ...more });
const text = (max) => ({ type: 'text', max });

export const DAY = {
  weight: number(25, 350, 1),
  kcal: number(0, 15000, 0, { thousands: true }),
  protein: number(0, 700, 0, { thousands: true }),
  waist: number(40, 250, 1),
  note: text(2000),
  incomplete: { type: 'flag' },
};

export const PROFILE = {
  sex: { type: 'choice', options: ['male', 'female'] },
  birthYear: number(1900, 2100, 0),
  height: number(100, 250, 0),
  startWeight: number(25, 350, 1),
  trainingDays: number(0, 7, 0),
  bodyFat: number(3, 60, 1),
  targetLow: number(3, 60, 1),
  targetHigh: number(3, 60, 1),
};

/** The rule for a record's value, or null when the id is not one of ours. */
export function ruleOf(id) {
  if (typeof id !== 'string') return null;
  const parts = id.split('/');
  if (parts.length === 3 && parts[0] === 'day' && isDay(parts[1])) {
    return Object.hasOwn(DAY, parts[2]) ? DAY[parts[2]] : null;
  }
  if (parts.length === 2 && parts[0] === 'profile') {
    return Object.hasOwn(PROFILE, parts[1]) ? PROFILE[parts[1]] : null;
  }
  return null;
}

export function validValue(rule, value) {
  if (value === null) return true;
  if (rule.type === 'number') {
    return typeof value === 'number' && value >= rule.min && value <= rule.max;
  }
  if (rule.type === 'text') return typeof value === 'string' && value.length <= rule.max;
  if (rule.type === 'flag') return value === true;
  return rule.options.includes(value);
}

export function validRecord(r) {
  const rule = r && typeof r === 'object' ? ruleOf(r.id) : null;
  return Boolean(rule) && validValue(rule, r.value)
    && Number.isSafeInteger(r.edited) && r.edited > 0
    && typeof r.device === 'string' && /^[\w-]{1,64}$/.test(r.device);
}

/** Only the four fields we know, so a file cannot carry anything else in. */
export const clean = ({ id, value, edited, device }) => ({ id, value, edited, device });

/** Orders two versions of one record the same way on every device. */
export function compare(a, b) {
  if (a.edited !== b.edited) return a.edited - b.edited;
  const x = `${a.device} ${JSON.stringify(a.value)}`;
  const y = `${b.device} ${JSON.stringify(b.value)}`;
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * The next version of a record. Its time is always later than the version it
 * replaces, so an edit made after seeing a value wins over that value even if
 * one device's clock was ahead.
 */
export function edit(old, id, value, device, now) {
  return { id, value, edited: old ? Math.max(now, old.edited + 1) : now, device };
}
