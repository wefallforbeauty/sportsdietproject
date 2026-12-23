// The browser's database. Nothing in this file or elsewhere sends data out.

import { clean, compare, edit } from './records.js';

// Every GitHub Pages site of one account shares one origin, hence the full name.
const DB_NAME = 'sportsdietproject';
let opening;

const done = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('aborted'));
});
const result = (request) => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('history', { keyPath: ['id', 'edited', 'device'] });
      db.createObjectStore('meta', { keyPath: 'key' }); // this device only, never in a backup
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => { request.result.close(); opening = undefined; };
      resolve(request.result);
    };
    request.onerror = () => { opening = undefined; reject(request.error); };
  });
  return opening;
}

export async function getMeta(key) {
  const db = await open();
  return (await result(db.transaction('meta').objectStore('meta').get(key)))?.value;
}

export async function setMeta(key, value) {
  const tx = (await open()).transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ key, value });
  await done(tx);
}

export async function deviceId() {
  let id = await getMeta('device');
  if (!id) {
    id = crypto.randomUUID().slice(0, 8);
    await setMeta('device', id);
  }
  return id;
}

export async function readAll() {
  const tx = (await open()).transaction(['records', 'history']);
  const [records, history] = await Promise.all([
    result(tx.objectStore('records').getAll()),
    result(tx.objectStore('history').getAll()),
  ]);
  return { records, history };
}

/** Saves values given as [[id, value], …] in one step: all of them or none. */
export async function save(entries, device, now = Date.now()) {
  const tx = (await open()).transaction(['records', 'history'], 'readwrite');
  const finished = done(tx);
  const records = tx.objectStore('records');
  for (const [id, value] of entries) {
    records.get(id).onsuccess = (event) => {
      const old = event.target.result;
      if (old ? old.value === value : value === null) return;
      if (old) tx.objectStore('history').put(old);
      records.put(edit(old, id, value, device, now));
    };
  }
  await finished;
}

/** Joins another copy into this one. The later edit wins; the other goes to history. */
export async function join(copy) {
  const count = { added: 0, updated: 0, kept: 0 };
  const tx = (await open()).transaction(['records', 'history'], 'readwrite');
  const finished = done(tx);
  const records = tx.objectStore('records');
  const history = tx.objectStore('history');
  for (const theirs of copy.records.map(clean)) {
    records.get(theirs.id).onsuccess = (event) => {
      const ours = event.target.result;
      const order = ours ? compare(theirs, ours) : 1;
      if (order > 0) {
        if (ours) history.put(ours);
        records.put(theirs);
        count[ours ? 'updated' : 'added'] += 1;
      } else {
        if (order < 0) history.put(theirs);
        count.kept += 1;
      }
    };
  }
  for (const old of copy.history.map(clean)) history.put(old);
  await finished;
  return count;
}
