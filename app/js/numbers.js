// Reads numbers as people type them, with a comma or a point as the decimal mark.

const THOUSANDS = /^\d{1,3}([.,]\d{3})+$/;

/** A number, null for an empty field, or NaN when it cannot be read. */
export function parseNumber(text, { thousands = false } = {}) {
  const t = String(text).replace(/\s/g, '');
  if (t === '') return null;
  // "2.350" is 2350 for calories, but "82.400" is 82.4 for a body weight.
  if (thousands && THOUSANDS.test(t)) return Number(t.replace(/[.,]/g, ''));
  if (!/^\d+([.,]\d*)?$/.test(t)) return NaN;
  return Number(t.replace(',', '.'));
}

export function round(value, decimals = 0) {
  const f = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * f) / f;
}
