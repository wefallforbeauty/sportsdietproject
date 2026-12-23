import tr from '../locales/tr.js';
import en from '../locales/en.js';

const TEXTS = { tr, en };
export const LANGUAGES = { tr: 'Türkçe', en: 'English' };
let current = (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en';

export const language = () => current;
export function setLanguage(code) {
  if (TEXTS[code]) current = code;
  document.documentElement.lang = current;
}

export function t(key, values = {}) {
  const text = TEXTS[current][key] ?? key;
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

export const number = (value, decimals = 0) => new Intl.NumberFormat(current, {
  minimumFractionDigits: 0, maximumFractionDigits: decimals,
}).format(value);

/** For an input field: no thousands mark, so it reads back as it was. */
export const plain = (value, decimals = 0) => new Intl.NumberFormat(current, {
  maximumFractionDigits: decimals, useGrouping: false,
}).format(value);

export const date = (d, options) => new Intl.DateTimeFormat(current, options).format(d);
