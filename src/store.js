import fs from 'node:fs';
import path from 'node:path';

/** Reads a JSON file; a missing file gives a copy of the fallback. A broken file throws (never silently reset). */
export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return structuredClone(fallback);
    throw new Error(`Cannot read ${file}: ${err.message}`);
  }
}

/** Writes through a temp file then renames it, so a crash mid-write never leaves a truncated file. */
export function writeJson(file, data, mode = 0o600) {
  writeText(file, JSON.stringify(data, null, 2) + '\n', mode);
}

export function writeText(file, text, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmp, text, { mode });
  fs.renameSync(tmp, file);
}
