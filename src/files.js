import fs from 'node:fs';
import path from 'node:path';
import { writeText } from './store.js';

/**
 * The server's own config files the panel edits. s&box reads them from `config/` in the install folder:
 * - workshop.json: Workshop item ids loaded by the dedicated server (numbers or strings; comments allowed)
 * - users.json: server admins, [{ "SteamId": "7656...", "Claims": ["kick"], "Name": "..." }] (comments allowed:
 *   the file the server ships has one)
 */
export const CONFIG_FILES = {
  'workshop.json': { empty: '[]\n', validate: validateWorkshop },
  'users.json': { empty: '[]\n', validate: validateUsers },
};

const filePath = (server, name) => path.join(server.dir, 'config', name);

export function readConfigFile(server, name) {
  const def = CONFIG_FILES[name];
  if (!def) return null;
  try {
    return { text: fs.readFileSync(filePath(server, name), 'utf8'), exists: true };
  } catch {
    return { text: def.empty, exists: false };
  }
}

export function writeConfigFile(server, name, text) {
  const def = CONFIG_FILES[name];
  if (!def) return { error: 'Unknown file' };
  if (typeof text !== 'string' || text.length > 200_000) return { error: 'Invalid content' };
  const error = def.validate(text);
  if (error) return { error };
  writeText(filePath(server, name), text.endsWith('\n') ? text : text + '\n', 0o644);
  return { ok: true };
}

/**
 * Runs `work`, then puts back the config files it changed: steamcmd, asked to check every file, replaces users.json
 * with the example the server ships.
 */
export async function keepingConfig(server, work) {
  const kept = Object.keys(CONFIG_FILES)
    .map((name) => ({ name, ...readConfigFile(server, name) }))
    .filter((f) => f.exists);
  try {
    return await work();
  } finally {
    for (const { name, text } of kept) if (readConfigFile(server, name).text !== text) writeText(filePath(server, name), text, 0o644);
  }
}

/** The text without its // and /* comments, which the engine skips in both files. */
function withoutComments(text) {
  let out = '';
  let inStr = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === '"') inStr = false;
    } else if (c === '"') {
      inStr = true;
      out += c;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
      out += '\n';
    } else if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2);
      if (i < 0) throw new Error('Unclosed comment');
      i++;
    } else out += c;
  }
  return out;
}

/** True when a file that parses holds comments: the list editors write the file again, without them. */
export const hasComments = (text) => withoutComments(text) !== text;

/** workshop.json as the engine reads it: comments and trailing commas are fine. */
export const parseLenient = (text) => JSON.parse(withoutComments(text).replace(/,(\s*[\]}])/g, '$1'));

/**
 * users.json as the engine reads it: comments are skipped, a trailing comma is an error.
 * A SteamId may be written as a number, too long for a JavaScript number: it is read as text, digit for digit.
 */
export const parseUsers = (text) => JSON.parse(withoutComments(text).replace(/("SteamId"\s*:\s*)(\d+)/g, '$1"$2"'));

function validateWorkshop(text) {
  let data;
  try {
    data = parseLenient(text);
  } catch (e) {
    return `Not valid JSON: ${e.message}`;
  }
  if (!Array.isArray(data)) return 'workshop.json must be a list: [ 3312345678, "3398765432" ]';
  const bad = data.find((x) => !/^\d{1,20}$/.test(String(x)));
  return bad === undefined ? null : `Not a Workshop id: ${JSON.stringify(bad)}`;
}

function validateUsers(text) {
  let data;
  try {
    data = parseUsers(text);
  } catch (e) {
    return `Not valid JSON: ${e.message}`;
  }
  if (!Array.isArray(data)) return 'users.json must be a list of { SteamId, Claims, Name }';
  for (const u of data) {
    if (!u || typeof u !== 'object') return 'Each entry must be an object';
    if (!/^\d{17}$/.test(String(u.SteamId ?? ''))) return `SteamId must be a 17-digit SteamID64 (${JSON.stringify(u.SteamId)})`;
    if (u.Claims !== undefined && (!Array.isArray(u.Claims) || u.Claims.some((c) => typeof c !== 'string'))) return 'Claims must be a list of strings';
  }
  return null;
}

// ---- Workshop item titles (public Steam Web API, no key needed) ----

const titles = new Map(); // id -> { title, preview, ok, at }

export async function workshopDetails(ids) {
  const clean = [...new Set(ids.map(String).filter((x) => /^\d{1,20}$/.test(x)))].slice(0, 100);
  const missing = clean.filter((id) => !titles.has(id) || Date.now() - titles.get(id).at > 3_600_000);
  if (missing.length) {
    const body = new URLSearchParams({ itemcount: String(missing.length) });
    missing.forEach((id, i) => body.set(`publishedfileids[${i}]`, id));
    try {
      const res = await fetch('https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/', {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(8000),
      });
      const json = await res.json();
      for (const d of json?.response?.publishedfiledetails ?? []) {
        titles.set(String(d.publishedfileid), { title: d.title ?? null, preview: d.preview_url ?? null, ok: d.result === 1, at: Date.now() });
      }
    } catch {
      // offline or Steam down: ids are shown without titles
    }
  }
  return Object.fromEntries(clean.map((id) => [id, titles.get(id) ?? null]));
}
