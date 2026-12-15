import fs from 'node:fs';
import { file } from './paths.js';
import { events } from './events.js';

const LOG = file('activity.log');
const KEEP = 500;

/** Who did what, newest last. Kept as JSON lines on disk, the last 500 in memory. */
const recent = [];

/** What the performance charts mark on their timeline, kept as long as their longest period. */
const MARKED = new Set(['server.start', 'server.stop', 'server.restart', 'server.kill', 'server.crash']);
const MARKS_MS = 30 * 86_400_000;
let marks = [];

try {
  const lines = fs.readFileSync(LOG, 'utf8').trim().split('\n');
  for (const l of lines.slice(-KEEP)) if (l) recent.push(JSON.parse(l));
  const oldest = Date.now() - MARKS_MS;
  for (const l of lines) {
    // Cheap test first: most lines are not marks.
    if (!l.includes('"server.')) continue;
    const entry = JSON.parse(l);
    if (MARKED.has(entry.action) && Date.parse(entry.at) >= oldest) marks.push(entry);
  }
} catch {
  // no log yet
}

export function audit(actor, action, detail = '') {
  const entry = { at: new Date().toISOString(), actor: actor ?? 'system', action, detail };
  recent.push(entry);
  if (recent.length > KEEP) recent.shift();
  if (MARKED.has(action)) {
    const oldest = Date.now() - MARKS_MS;
    marks = marks.filter((m) => Date.parse(m.at) >= oldest);
    marks.push(entry);
  }
  try {
    fs.mkdirSync(file(), { recursive: true });
    fs.appendFileSync(LOG, JSON.stringify(entry) + '\n', { mode: 0o600 });
  } catch (e) {
    console.error('activity log:', e.message);
  }
  events.broadcast('activity', entry, (c) => visible(entry, c.meta.can));
}

/** Console commands are console content: only users who may see the console see them in the activity. */
const visible = (entry, can) => entry.action !== 'server.command' || !!can?.('console.view');

export const recentActivity = (can) => recent.filter((e) => visible(e, can)).reverse();

/** Server starts, stops and crashes from `since` on, oldest first. */
export const marksSince = (since) => marks.filter((m) => Date.parse(m.at) >= since);
