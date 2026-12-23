import { NAME, REPO, VERSION } from './config.js';
import { DAY, PROFILE, validValue } from './records.js';
import { dayOf, isDay, shiftDay, toDate } from './dates.js';
import { parseNumber, round } from './numbers.js';
import { startRanges, weekMean } from './ranges.js';
import { makeBackup, readBackup } from './backup.js';
import * as db from './db.js';
import { LANGUAGES, date, language, number, plain, setLanguage, t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const view = $('view');
const WEEK_MS = 7 * 24 * 3600 * 1000;

const state = {
  records: new Map(), // id → record
  day: dayOf(),
  today: dayOf(), // the day it was when the screen was drawn
  skipSetup: false,
  lastBackup: null,
  device: null,
  installPrompt: null,
  waiting: null, // a new version, ready to take over
};

const get = (id) => state.records.get(id)?.value ?? null;
const profile = () => Object.fromEntries(Object.keys(PROFILE).map((k) => [k, get(`profile/${k}`)]));

/** Children may be nested lists and may hold nothing (null, undefined, false). */
const present = (children) => children.flat(Infinity)
  .filter((c) => c !== null && c !== undefined && c !== false);

/** Builds an element. Text always goes in as text, never as HTML. */
function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value') el.value = value;
    else if (key === 'checked') el.checked = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...present(children));
  return el;
}

const show = (...children) => view.replaceChildren(...present(children));

let toastTimer;
function toast(text, ms = 1600) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
}

// ---------------------------------------------------------------- data

async function load() {
  const { records } = await db.readAll();
  state.records = new Map(records.map((r) => [r.id, r]));
}

let saving = Promise.resolve();
/** Saves in order; resolves to whether it worked. */
function save(entries) {
  const work = saving.then(async () => {
    try {
      await db.save(entries, state.device);
      await load();
      return true;
    } catch (error) {
      console.error(error);
      toast(t('save.failed'), 8000);
      return false;
    }
  });
  saving = work;
  return work;
}

// ---------------------------------------------------------------- fields

const fmt = (rule, value) => (value === null ? '' : plain(value, rule.decimals));

/** Reads a number field: { value } or { error }. */
function readField(rule, text, example) {
  const value = parseNumber(text, rule);
  if (Number.isNaN(value)) return { error: t('err.number', { example: number(example, rule.decimals) }) };
  const rounded = value === null ? null : round(value, rule.decimals);
  if (!validValue(rule, rounded)) {
    return { error: t('err.range', { low: number(rule.min), high: number(rule.max) }) };
  }
  return { value: rounded };
}

function showError(input, box, text) {
  box.textContent = text ?? '';
  if (text) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

/** Enter goes to the next number, so a day can be typed without leaving the keyboard. */
function enterGoesOn(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const inputs = [...view.querySelectorAll('.field input')];
  const next = inputs[inputs.indexOf(event.target) + 1];
  if (next) next.focus(); else event.target.blur();
}

function row({ id, label, unit, hints = [], control, error }) {
  return h('div', { class: 'row' },
    h('label', { for: id }, label),
    h('div', { class: 'hint', id: `${id}-hint` }, hints.filter(Boolean).map((x) => h('span', {}, x))),
    h('div', { class: 'field' }, control, h('span', { class: 'unit' }, unit ?? '')),
    error);
}

// ---------------------------------------------------------------- today

function dayName(day, long = true) {
  if (day === state.today) return t('today');
  if (day === shiftDay(state.today, -1)) return t('yesterday');
  return date(toDate(day), long ? { weekday: 'long' } : { day: 'numeric', month: 'short' });
}

/** The latest value of a field before a day. */
function lastBefore(field, day) {
  let found = null;
  for (const { id, value } of state.records.values()) {
    const [kind, when, name] = id.split('/');
    if (kind === 'day' && name === field && value !== null && when < day && (!found || when > found.when)) {
      found = { when, value };
    }
  }
  return found;
}

const currentWeight = (day = state.today) => weekMean(get, 'weight', day)?.mean
  ?? lastBefore('weight', day)?.value ?? get('profile/startWeight');
const ranges = () => startRanges(profile(), currentWeight(), toDate(state.today).getFullYear());

const EXAMPLE = { weight: 81.5, kcal: 2400, protein: 150, waist: 90 };

function hintsFor(field, plan) {
  const { day } = state;
  const unit = t(`u.${field}`);
  const hints = [];
  if (plan[field]) {
    const [low, high] = plan[field];
    hints.push(t('h.range', { low: number(low), high: `${number(high)} ${unit}` }));
  }
  if (field !== 'waist') {
    const week = weekMean(get, field, day);
    if (week) hints.push(t('h.mean', { value: number(week.mean, DAY[field].decimals), days: week.days }));
  }
  if (field === 'weight' || field === 'waist') {
    const last = lastBefore(field, day);
    hints.push(last
      ? t('h.last', { value: number(last.value, 1), when: dayName(last.when, false) }) : t(`h.${field}`));
  }
  return hints;
}

function drawToday() {
  const { day, today } = state;
  const plan = ranges();
  const hintBoxes = {};

  const refreshHints = () => {
    const now = ranges();
    for (const [field, box] of Object.entries(hintBoxes)) {
      box.replaceChildren(...hintsFor(field, now).map((x) => h('span', {}, x)));
    }
  };

  const rows = ['weight', 'kcal', 'protein', 'waist'].map((field) => {
    const rule = DAY[field];
    const id = `day/${day}/${field}`; // fixed here: midnight cannot move a half-typed value
    const error = h('div', { class: 'error', role: 'alert' });
    const input = h('input', {
      id: `f-${field}`, type: 'text', autocomplete: 'off', enterkeyhint: 'next',
      inputmode: rule.decimals ? 'decimal' : 'numeric',
      'aria-describedby': `f-${field}-hint`, placeholder: '–', value: fmt(rule, get(id)),
      onkeydown: enterGoesOn,
      onchange: async () => {
        const read = readField(rule, input.value, EXAMPLE[field]);
        showError(input, error, read.error);
        if (read.error) return;
        input.value = fmt(rule, read.value);
        if (await save([[id, read.value]])) { toast(t('saved')); refreshHints(); drawNotices(); }
      },
    });
    const el = row({
      id: `f-${field}`, label: t(`f.${field}`), unit: t(`u.${field}`), hints: hintsFor(field, plan), control: input, error,
    });
    hintBoxes[field] = el.querySelector('.hint');
    return el;
  });

  const noteId = `day/${day}/note`;
  const note = h('textarea', {
    id: 'f-note', maxlength: DAY.note.max, placeholder: t('f.note.hint'), value: get(noteId) ?? '',
    onchange: async () => { if (await save([[noteId, note.value.trim() || null]])) toast(t('saved')); },
  });
  const incompleteId = `day/${day}/incomplete`;
  const incomplete = h('input', {
    id: 'f-incomplete', type: 'checkbox', checked: get(incompleteId) === true,
    onchange: async () => {
      if (await save([[incompleteId, incomplete.checked || null]])) { toast(t('saved')); refreshHints(); }
    },
  });

  const picker = h('input', {
    type: 'date', tabindex: -1, 'aria-hidden': 'true', max: today, value: day,
    onchange: () => { if (isDay(picker.value) && picker.value <= today) goToDay(picker.value); },
  });
  show(
    h('div', { class: 'day' },
      h('button', { class: 'step', 'aria-label': t('day.prev'), onclick: () => goToDay(shiftDay(day, -1)) }, '‹'),
      h('div', { class: 'pick' },
        h('button', { 'aria-label': `${t('day.pick')}: ${dayName(day)}`, onclick: () => { try { picker.showPicker(); } catch { picker.focus(); } } },
          h('strong', {}, dayName(day)),
          h('span', { class: 'quiet' }, date(toDate(day), { day: 'numeric', month: 'long', year: 'numeric' }))),
        picker),
      h('button', { class: 'step', 'aria-label': t('day.next'), disabled: day >= today, onclick: () => goToDay(shiftDay(day, 1)) }, '›')),
    h('div', { class: 'card' }, rows),
    h('div', { class: 'card' },
      h('div', { class: 'check' }, incomplete, h('label', { for: 'f-incomplete' }, t('f.incomplete')),
        h('span', { class: 'quiet' }, t('f.incomplete.hint'))),
      h('label', { for: 'f-note' }, h('strong', {}, t('f.note'))), note),
    day === today ? null : h('button', { onclick: () => goToDay(today) }, t('day.back')),
  );
}

function goToDay(day) {
  state.day = day;
  draw();
}

// ---------------------------------------------------------------- questions

const PROFILE_EXAMPLE = { birthYear: 1990, height: 175, startWeight: 81.5, bodyFat: 22, targetLow: 15, targetHigh: 18 };
const REQUIRED = ['sex', 'birthYear', 'height', 'startWeight', 'trainingDays'];

function profileForm({ button, after }) {
  const answers = profile();
  const errors = {};
  const controls = {};
  const select = (key, options) => h('select', { id: `p-${key}` },
    h('option', { value: '' }, t('choose')),
    options.map(([value, label]) => h('option', { value, selected: String(answers[key]) === String(value) }, label)));

  const line = (key, unit, hint) => {
    errors[key] = h('div', { class: 'error', role: 'alert' });
    if (key === 'sex') controls[key] = select(key, [['male', t('p.male')], ['female', t('p.female')]]);
    else if (key === 'trainingDays') controls[key] = select(key, [0, 1, 2, 3, 4, 5, 6, 7].map((n) => [n, String(n)]));
    else {
      controls[key] = h('input', {
        id: `p-${key}`, type: 'text', autocomplete: 'off', enterkeyhint: 'next',
        inputmode: PROFILE[key].decimals ? 'decimal' : 'numeric', value: fmt(PROFILE[key], answers[key]), onkeydown: enterGoesOn,
      });
    }
    return row({ id: `p-${key}`, label: t(`p.${key}`), unit, hints: [hint], control: controls[key], error: errors[key] });
  };

  const submit = async () => {
    const values = {};
    const problems = {};
    for (const key of Object.keys(PROFILE)) {
      const text = controls[key].value;
      if (PROFILE[key].type === 'choice') values[key] = text || null;
      else {
        const read = readField(PROFILE[key], text, PROFILE_EXAMPLE[key] ?? 4);
        if (read.error) problems[key] = read.error; else values[key] = read.value;
      }
      if (!problems[key] && values[key] === null && REQUIRED.includes(key)) problems[key] = t('err.required');
    }
    const thisYear = toDate(state.today).getFullYear();
    if (values.birthYear > thisYear) problems.birthYear = t('err.range', { low: PROFILE.birthYear.min, high: thisYear });
    if (!problems.targetLow && !problems.targetHigh) {
      if ((values.targetLow === null) !== (values.targetHigh === null)) {
        problems[values.targetLow === null ? 'targetLow' : 'targetHigh'] = t('err.pair');
      } else if (values.targetLow > values.targetHigh) problems.targetLow = t('err.band');
    }
    for (const key of Object.keys(PROFILE)) showError(controls[key], errors[key], problems[key]);
    const first = Object.keys(controls).find((key) => problems[key]);
    if (first) { controls[first].focus(); return; }
    if (await save(Object.entries(values).map(([key, value]) => [`profile/${key}`, value]))) {
      navigator.storage?.persist?.();
      toast(t('saved'));
      after();
    }
  };

  return [
    h('div', { class: 'card' },
      line('sex', '', t('p.sex.hint')), line('birthYear', ''), line('height', 'cm'), line('startWeight', 'kg'), line('trainingDays', '')),
    h('div', { class: 'card' },
      line('bodyFat', '%', t('p.bodyFat.hint')), line('targetLow', '%', t('p.target.hint')), line('targetHigh', '%')),
    h('div', { class: 'buttons' }, h('button', { class: 'main', onclick: submit }, button)),
  ];
}

function drawSetup() {
  show(
    h('p', { class: 'quiet' }, NAME),
    h('h1', {}, t('setup.title')), h('p', {}, t('setup.intro')),
    profileForm({ button: t('setup.save'), after: () => { location.hash = '#goal'; draw(); } }),
    h('div', { class: 'buttons' },
      h('button', { onclick: async () => { state.skipSetup = true; await db.setMeta('skipSetup', true); draw(); } }, t('setup.skip')),
      restoreButton(t('setup.restore'))),
    languageField(),
  );
}

// ---------------------------------------------------------------- goal

const SOURCES = {
  kcal: ['Mifflin 1990', 'https://doi.org/10.1093/ajcn/51.2.241'],
  protein: ['ISSN 2026', 'https://doi.org/10.1080/15502783.2026.2740266'],
  pace: ['Naddafha 2026', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13757920/'],
  sets: ['Naddafha 2026', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13757920/'],
};

function drawGoal() {
  const plan = ranges();
  if (plan.reason) {
    show(h('h1', {}, t('goal.title')), h('div', { class: 'card' },
      h('p', {}, t(`goal.${plan.reason}`)),
      plan.reason === 'missing' && h('button', { class: 'main', onclick: () => { location.hash = '#settings'; } }, t('goal.fill'))));
    return;
  }
  const span = ([low, high], decimals = 0) => (number(low, decimals) === number(high, decimals)
    ? number(low, decimals) : `${number(low, decimals)}–${number(high, decimals)}`);
  const item = (key, figure, unit, ...why) => h('section', { class: 'range' },
    h('h2', {}, t(`g.${key}`)),
    h('p', { class: 'figure' }, figure, ' ', h('small', {}, unit)),
    why.filter(Boolean).map((x) => h('p', { class: 'quiet' }, x)),
    SOURCES[key] && h('p', { class: 'quiet' }, h('a', { href: SOURCES[key][1], target: '_blank', rel: 'noopener noreferrer' }, t('g.source', { name: SOURCES[key][0] }))));

  const [mLow, mHigh] = plan.maintenance.map((x) => number(x));
  show(
    h('h1', {}, t(plan.hold ? 'goal.title.hold' : 'goal.title')),
    h('p', {}, t('goal.intro', { weight: number(currentWeight(), 1) })),
    plan.hold && h('p', {}, t('goal.hold')),
    h('div', { class: 'card' },
      item('kcal', span(plan.kcal), 'kcal',
        plan.hold ? t('g.kcal.why.hold') : t('g.kcal.why', { low: mLow, high: mHigh }),
        plan.caution && t('g.caution', { value: number(plan.caution) })),
      item('protein', span(plan.protein), 'g', t('g.protein.why', { floor: number(plan.proteinFloor) })),
      plan.pace && item('pace', span(plan.pace, 2), t('g.pace.unit'), t('g.pace.why')),
      item('sets', t('g.sets.value'), '', t('g.sets.why')),
      plan.target && item('target', span(plan.target.weight, 1), 'kg',
        t('g.target.why', { low: number(plan.target.ifGuessOff[0], 1), high: number(plan.target.ifGuessOff[1], 1) }),
        plan.lowTarget && t('g.lowTarget'))),
    h('p', { class: 'quiet' }, t('goal.note')),
  );
}

// ---------------------------------------------------------------- settings

async function makeBackupFile() {
  try {
    const now = new Date();
    const name = `sportsdietproject-${dayOf(now)}.json`;
    const url = URL.createObjectURL(new Blob([makeBackup(await db.readAll(), now)], { type: 'application/json' }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    state.lastBackup = now.getTime();
    await db.setMeta('lastBackup', state.lastBackup);
    draw();
    toast(t('set.made', { name }), 4000);
  } catch (error) {
    console.error(error);
    toast(t('save.failed'), 8000);
  }
}

function restoreButton(label) {
  const file = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true, 'data-restore': true,
    onchange: async () => {
      const [chosen] = file.files;
      file.value = '';
      if (!chosen) return;
      let message;
      try {
        const count = await db.join(readBackup(await chosen.text()));
        await load();
        navigator.storage?.persist?.();
        message = t('set.restored', count);
      } catch (error) {
        message = t(['not-backup', 'newer', 'damaged'].includes(error.message) ? `bad.${error.message}` : 'bad.failed');
      }
      draw();
      toast(message, 6000);
    },
  });
  return [h('button', { onclick: () => file.click() }, label), file];
}

function languageField() {
  const select = h('select', {
    id: 's-language',
    onchange: async () => { setLanguage(select.value); await db.setMeta('language', select.value); draw(); },
  }, Object.entries(LANGUAGES).map(([code, name]) => h('option', { value: code, selected: code === language() }, name)));
  return row({ id: 's-language', label: t('set.language'), control: select });
}

function drawSettings() {
  const storage = h('p', { class: 'quiet' });
  const ask = h('button', { hidden: true, onclick: async () => { await navigator.storage.persist(); showStorage(); } }, t('set.storage.ask'));
  async function showStorage() {
    const on = await navigator.storage?.persisted?.();
    storage.textContent = `${t('set.storage')}: ${t(on ? 'set.storage.on' : 'set.storage.off')}`;
    ask.hidden = Boolean(on) || !navigator.storage?.persist;
  }
  showStorage();

  show(
    h('h1', {}, t('nav.settings')),
    h('div', { class: 'card' },
      h('h2', {}, t('set.backup')),
      h('p', {}, t('set.backup.text')),
      h('p', {}, state.lastBackup
        ? t('set.last', { when: date(new Date(state.lastBackup), { dateStyle: 'long', timeStyle: 'short' }) }) : t('set.never')),
      h('div', { class: 'buttons' },
        h('button', { class: 'main', onclick: makeBackupFile }, t('set.make')), restoreButton(t('set.restore'))),
      h('p', { class: 'quiet' }, t('set.backup.plain'), ' ', t('set.restore.text'))),
    h('div', { class: 'card' },
      h('h2', {}, t('set.app')),
      languageField(),
      state.installPrompt && h('button', {
        class: 'main', onclick: async () => { const p = state.installPrompt; state.installPrompt = null; await p.prompt(); draw(); },
      }, t('set.install')),
      storage, ask,
      h('p', { class: 'quiet' }, NAME, ' · ', t('set.version', { version: VERSION }), ' · ',
        h('a', { href: REPO, target: '_blank', rel: 'noopener noreferrer' }, t('set.code')))),
    h('h2', { class: 'part' }, t('profile.title')),
    profileForm({ button: t('profile.save'), after: draw }),
  );
}

// ---------------------------------------------------------------- frame

function backupDue() {
  const since = state.lastBackup ?? 0;
  let oldest = Infinity;
  for (const r of state.records.values()) if (r.edited > since) oldest = Math.min(oldest, r.edited);
  return Date.now() - oldest > WEEK_MS;
}

function drawNotices() {
  const notice = (text, button, onclick) => h('div', { class: 'notice' }, h('span', {}, text), h('button', { onclick }, button));
  $('notices').replaceChildren(...[
    state.waiting && notice(t('update.ready'), t('update.now'), async () => {
      await saving;
      navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
      state.waiting.postMessage('use-new-version');
    }),
    backupDue() && notice(t('backup.due'), t('backup.go'), makeBackupFile),
  ].filter(Boolean));
}

const SCREENS = { today: drawToday, goal: drawGoal, settings: drawSettings };

function draw() {
  finishTyping(); // Android's back button changes the screen without leaving the field
  const name = location.hash.slice(1);
  const screen = Object.hasOwn(SCREENS, name) ? name : 'today';
  const setup = state.records.size === 0 && !state.skipSetup;
  $('nav').hidden = setup;
  $('nav').replaceChildren(...Object.keys(SCREENS).map((key) => h('a', {
    href: `#${key}`, 'aria-current': key === screen ? 'page' : null,
  }, t(`nav.${key}`))));
  drawNotices();
  if (setup) drawSetup(); else SCREENS[screen]();
}

/** A half-typed value is saved when the app goes to the background. */
function finishTyping() {
  const el = document.activeElement;
  if (el?.matches?.('#f-weight, #f-kcal, #f-protein, #f-waist, #f-note')) el.blur();
}

async function comeBack() {
  await saving;
  const wasToday = state.day === state.today;
  state.today = dayOf();
  if (wasToday) state.day = state.today;
  await load();
  // An open form keeps what was typed into it.
  if (location.hash !== '#settings' && !(state.records.size === 0 && !state.skipSetup)) draw();
}

function watchForNewVersion(registration) {
  const ready = (worker) => {
    // Without a controller this is the first visit, not an update.
    if (worker && navigator.serviceWorker.controller) { state.waiting = worker; drawNotices(); }
  };
  ready(registration.waiting);
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    worker.addEventListener('statechange', () => { if (worker.state === 'installed') ready(worker); });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') registration.update().catch(() => {});
  });
}

async function start() {
  document.title = NAME;
  setLanguage(language());
  try {
    state.device = await db.deviceId();
    setLanguage(await db.getMeta('language'));
    state.skipSetup = Boolean(await db.getMeta('skipSetup'));
    state.lastBackup = (await db.getMeta('lastBackup')) ?? null;
    await load();
  } catch (error) {
    console.error(error);
    show(h('h1', {}, NAME), h('p', {}, t('db.failed')));
    return;
  }
  draw();
  window.addEventListener('hashchange', () => { draw(); window.scrollTo(0, 0); });
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    state.installPrompt = event;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') finishTyping(); else comeBack();
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(watchForNewVersion).catch(console.error);
  }
}

start();
