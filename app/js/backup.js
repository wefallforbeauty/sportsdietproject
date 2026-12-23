// The backup file: plain JSON that can be read without this app.

import { validRecord } from './records.js';

const FORMAT = 'sportsdietproject-backup';
const FORMAT_VERSION = 1;

export function makeBackup({ records, history }, now = new Date()) {
  return JSON.stringify({
    format: FORMAT, version: FORMAT_VERSION, made: now.toISOString(), records, history,
  }, null, 1);
}

/** Throws 'not-backup', 'newer' or 'damaged'; a file is taken whole or not at all. */
export function readBackup(text) {
  let file;
  try { file = JSON.parse(text); } catch { throw new Error('not-backup'); }
  if (file?.format !== FORMAT) throw new Error('not-backup');
  if (!Number.isInteger(file.version) || file.version > FORMAT_VERSION) throw new Error('newer');
  const { records, history } = file;
  if (!Array.isArray(records) || !Array.isArray(history)
    || !records.every(validRecord) || !history.every(validRecord)) throw new Error('damaged');
  return { records, history };
}
