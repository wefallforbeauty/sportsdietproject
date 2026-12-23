// The starting ranges for losing fat while building muscle. docs/METHOD.md has
// the source of every number here. They only have to serve until four weeks of
// records allow the real maintenance calories to be measured.

import { round } from './numbers.js';
import { shiftDay } from './dates.js';

const HEALTHY_FAT_FLOOR = { male: 8, female: 21 };
const GUESS_ERROR = 3; // percentage points by which a body-fat guess is easily off

/** Resting energy, Mifflin-St Jeor 1990. */
export function restingKcal({ sex, weight, height, age }) {
  return 10 * weight + 6.25 * height - 5 * age + (sex === 'male' ? 5 : -161);
}

/** Our own assumption: how much a day costs over rest, by training days a week. */
export function activity(days) {
  if (days <= 1) return [1.35, 1.55];
  if (days <= 3) return [1.45, 1.65];
  if (days <= 5) return [1.55, 1.75];
  return [1.65, 1.85];
}

/** The weight at a body-fat share if the fat-free mass stays the same. */
export function weightAt(weight, fat, target) {
  return (weight * (1 - fat / 100)) / (1 - target / 100);
}

const ten = (x) => Math.round(x / 10) * 10;

/** Mean of a field over the seven days that end on `day`; days marked incomplete are left out. */
export function weekMean(get, field, day) {
  const values = [];
  for (let i = 0; i < 7; i += 1) {
    const d = shiftDay(day, -i);
    const v = get(`day/${d}/${field}`);
    const skip = field !== 'weight' && get(`day/${d}/incomplete`);
    if (typeof v === 'number' && !skip) values.push(v);
  }
  return values.length
    ? { mean: values.reduce((a, b) => a + b, 0) / values.length, days: values.length } : null;
}

/**
 * Ranges from the answers, or { reason } when there are none to give:
 * 'missing' answers or 'minor' (the formulas are for adults).
 */
export function startRanges(profile, weight, year) {
  const { sex, birthYear, height, trainingDays, bodyFat } = profile;
  if (!sex || !birthYear || !height || !weight || typeof trainingDays !== 'number') return { reason: 'missing' };
  const age = year - birthYear;
  if (age < 19) return { reason: 'minor' }; // only the year is known, so 18 may still be 17

  const rest = restingKcal({ sex, weight, height, age });
  const maintenance = activity(trainingDays).map((f) => rest * f);

  // No deficit for somebody who is already lean or light.
  const { targetLow, targetHigh } = profile;
  const hold = weight / (height / 100) ** 2 < 18.5
    || (bodyFat && targetHigh && bodyFat <= targetHigh)
    || (bodyFat && bodyFat <= HEALTHY_FAT_FLOOR[sex]);

  let kcal = hold ? [...maintenance] : [maintenance[0] - 400, maintenance[1] - 300];
  let caution = null;
  if (bodyFat) {
    caution = 30 * weight * (1 - bodyFat / 100) + 250;
    kcal = kcal.map((k) => Math.max(k, caution));
  }

  // Protein by the weight at the goal would need a sure body fat; for somebody
  // well above a healthy weight the plain g/kg would ask for far too much.
  const proteinWeight = Math.min(weight, 27 * (height / 100) ** 2);

  let target = null;
  if (bodyFat && targetLow && targetHigh && targetLow <= targetHigh && !hold) {
    const at = (fat, goal) => Math.min(weight, weightAt(weight, fat, goal));
    target = {
      weight: [at(bodyFat, targetLow), at(bodyFat, targetHigh)].map((w) => round(w, 1)),
      ifGuessOff: [at(bodyFat + GUESS_ERROR, targetLow), at(bodyFat - GUESS_ERROR, targetHigh)].map((w) => round(w, 1)),
    };
  }

  return {
    hold: Boolean(hold),
    maintenance: maintenance.map(ten),
    kcal: kcal.map(ten),
    caution: caution && ten(caution),
    protein: [1.8, 2.4].map((g) => Math.round(g * proteinWeight)),
    proteinFloor: Math.round(1.6 * proteinWeight),
    pace: hold ? null : [0.0025, 0.005].map((p) => round(p * weight, 2)),
    target,
    lowTarget: Boolean(targetLow && targetLow < HEALTHY_FAT_FLOOR[sex]),
  };
}
