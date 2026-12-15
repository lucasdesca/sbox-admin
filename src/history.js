import fs from 'node:fs';
import { file } from './paths.js';
import { writeText } from './store.js';

/**
 * Performance history that outlives the panel: one point a minute for two days, one every 15 minutes for 30 days.
 * A point is the average of its period, with the CPU peak and the highest player count seen in it.
 * Each step is a file of JSON lines, one point a line.
 */
const MINUTE = 60_000;
const STEPS = {
  minute: { ms: MINUTE, keep: 2 * 24 * 60 },
  quarter: { ms: 15 * MINUTE, keep: 30 * 24 * 4 },
};

const pathOf = (step) => file('metrics', `${step}.jsonl`);
const startOf = (t, ms) => Math.floor(t / ms) * ms;
const average = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const oneDecimal = (v) => Math.round(v * 10) / 10;

/** One point for the period starting at `t`, out of the samples or shorter points it covers. */
function merge(points, t) {
  const host = points.map((p) => p.host);
  const out = {
    t,
    host: {
      cpu: oneDecimal(average(host.map((h) => h.cpu))),
      cpuMax: Math.max(...host.map((h) => h.cpuMax ?? h.cpu)),
      memUsed: Math.round(average(host.map((h) => h.memUsed))),
      memTotal: host.at(-1).memTotal,
    },
    servers: {},
  };
  for (const id of new Set(points.flatMap((p) => Object.keys(p.servers)))) {
    // A server that ran part of the period is averaged over that part.
    const seen = points.map((p) => p.servers[id]).filter(Boolean);
    out.servers[id] = {
      cpu: oneDecimal(average(seen.map((s) => s.cpu))),
      cpuMax: Math.max(...seen.map((s) => s.cpuMax ?? s.cpu)),
      rss: Math.round(average(seen.map((s) => s.rss))),
      players: Math.max(...seen.map((s) => s.players ?? 0)),
    };
  }
  return out;
}

function load(step) {
  const { ms, keep } = STEPS[step];
  let lines;
  try {
    lines = fs.readFileSync(pathOf(step), 'utf8').split('\n');
  } catch {
    return { points: [], lines: 0 };
  }
  const oldest = Date.now() - keep * ms;
  const points = [];
  for (const line of lines) {
    if (!line) continue;
    try {
      const point = JSON.parse(line);
      if (point.t >= oldest) points.push(point);
    } catch {
      // a line cut short by a power loss: the other points are still good
    }
  }
  return { points, lines: lines.length };
}

const kept = Object.fromEntries(Object.keys(STEPS).map((step) => [step, load(step)]));

function add(step, point) {
  const { keep } = STEPS[step];
  const store = kept[step];
  store.points.push(point);
  if (store.points.length > keep) store.points.shift();
  try {
    if (store.lines >= keep * 2) {
      // The file only grows: now and then it is written again with the points still kept.
      writeText(pathOf(step), store.points.map((p) => JSON.stringify(p)).join('\n') + '\n');
      store.lines = store.points.length;
    } else {
      fs.mkdirSync(file('metrics'), { recursive: true });
      fs.appendFileSync(pathOf(step), JSON.stringify(point) + '\n', { mode: 0o600 });
      store.lines++;
    }
  } catch (e) {
    // A full disk must not stop the sampling: the point stays in memory.
    console.error('metrics history:', e.message);
  }
}

/** Samples of the minute being filled. */
let open = [];

function closeMinute() {
  const point = merge(open, startOf(open[0].t, MINUTE));
  open = [];
  const minutes = kept.minute.points;
  const before = minutes.at(-1);
  const quarter = STEPS.quarter.ms;
  // The first minute of a new quarter of an hour closes the previous one, built from the minutes kept:
  // they are on disk, so a quarter is whole even when the panel restarted in the middle of it.
  if (before && startOf(before.t, quarter) !== startOf(point.t, quarter)) {
    const start = startOf(before.t, quarter);
    if (kept.quarter.points.at(-1)?.t !== start) add('quarter', merge(minutes.filter((p) => p.t >= start), start));
  }
  add('minute', point);
}

/** Takes one live sample into the history. */
export function record(sample) {
  if (open.length && startOf(open[0].t, MINUTE) !== startOf(sample.t, MINUTE)) closeMinute();
  open.push(sample);
}

/** The points of a step from `since` on, oldest first; null for an unknown step. */
export function historyPoints(step, since) {
  if (!Object.hasOwn(STEPS, step)) return null;
  return kept[step].points.filter((p) => p.t >= since);
}
