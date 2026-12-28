import fs from 'node:fs';
import { file } from './paths.js';
import { writeText } from './store.js';

/**
 * Who plays on a server, read from what the server prints: the engine writes a line when a player is in, when one
 * leaves and when it refuses one at connection. A session ends as "left" unless the panel knows better: the server
 * was being stopped or restarted, or it crashed.
 * Kept 30 days as JSON lines, one file per server.
 */
const KEEP_MS = 30 * 86_400_000;
const COMPACT_AFTER = 2000; // lines written since the file was last cleaned

/** A console line of the engine: the time, the logger's name on 8 characters, the message. */
const LINE = /^\d\d:\d\d:\d\d .{8} (.*)$/;
// The name is whatever the player chose: the Steam ID taken is always the last one before the fixed words.
const JOINED = /^(.*) \[(\d+)\] is connected$/;
// Engines from December 2026 on add why: "disconnected: closed by them, Disconnect (1000)".
const LEFT = /^(.*) \[(\d+)\] disconnected(?:: .*)?$/;
const REFUSED = /^(?:Kicked|Kicking) (.*) \[(\d+)\] (?:- )?(.+)$/;

const pathOf = (serverId) => file('players', `${serverId}.jsonl`);
/** When an entry stops mattering: the end of a session, the time of a refusal. */
const endOf = (entry) => entry.to ?? entry.at;

export class Players {
  constructor(serverId) {
    this.path = pathOf(serverId);
    /** Steam ID -> { name, from } */
    this.online = new Map();
    /** Ended sessions { id, name, from, to, end } and refusals { id, name, at, refused }, oldest first. */
    this.past = [];
    this.written = 0;
    const oldest = Date.now() - KEEP_MS;
    let lines = [];
    try {
      lines = fs.readFileSync(this.path, 'utf8').split('\n').filter(Boolean);
    } catch {
      // nobody came yet
    }
    for (const line of lines) {
      try {
        const entry = JSON.parse(line);
        if (endOf(entry) >= oldest) this.past.push(entry);
      } catch {
        // a line cut short by a power loss
      }
    }
    if (this.past.length !== lines.length) this.rewrite();
  }

  rewrite() {
    try {
      writeText(this.path, this.past.map((e) => JSON.stringify(e)).join('\n') + (this.past.length ? '\n' : ''));
      this.written = 0;
    } catch (e) {
      console.error('players history:', e.message);
    }
  }

  keep(entry) {
    this.past.push(entry);
    if (this.written >= COMPACT_AFTER) {
      const oldest = Date.now() - KEEP_MS;
      this.past = this.past.filter((e) => endOf(e) >= oldest);
      return this.rewrite();
    }
    try {
      fs.mkdirSync(file('players'), { recursive: true });
      fs.appendFileSync(this.path, JSON.stringify(entry) + '\n', { mode: 0o600 });
      this.written++;
    } catch (e) {
      console.error('players history:', e.message);
    }
  }

  /**
   * Reads one line of the server's output. `closing` says why players are leaving when the panel knows
   * ('stop' or 'restart'). True when the number of players online changed.
   */
  read(text, t, closing) {
    const message = LINE.exec(text)?.[1];
    if (!message) return false;
    let m;
    if ((m = JOINED.exec(message))) {
      this.online.set(m[2], { name: m[1], from: t });
      return true;
    }
    if ((m = LEFT.exec(message))) {
      // A player refused at connection is announced as leaving too: they never had a session.
      const session = this.online.get(m[2]);
      if (!session) return false;
      this.online.delete(m[2]);
      this.keep({ id: m[2], name: session.name, from: session.from, to: t, end: closing ?? 'left' });
      return true;
    }
    if ((m = REFUSED.exec(message))) this.keep({ id: m[2], name: m[1], at: t, refused: m[3].trim().slice(0, 120) });
    return false;
  }

  /** The server's process is gone: whoever was online leaves with it. */
  end(reason, t = Date.now()) {
    for (const [id, session] of this.online) this.keep({ id, name: session.name, from: session.from, to: t, end: reason });
    this.online.clear();
  }

  /** What the Players page shows for the period from `since` to now. */
  report(since) {
    const now = Date.now();
    const sessions = this.past.filter((e) => e.end && e.to >= since);
    const refusals = this.past.filter((e) => e.refused && e.at >= since);
    const online = [...this.online].map(([id, s]) => ({ id, name: s.name, from: s.from }));

    const ends = { left: 0, stop: 0, restart: 0, crash: 0 };
    for (const s of sessions) ends[s.end]++;

    // The most players online at the same time: walk through every arrival and departure in order.
    const steps = [];
    for (const s of [...sessions, ...online]) {
      steps.push([Math.max(s.from, since), 1]);
      if (s.to) steps.push([s.to, -1]);
    }
    steps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let count = 0;
    let peak = 0;
    for (const [, change] of steps) peak = Math.max(peak, (count += change));

    const reasons = new Map();
    for (const r of refusals) reasons.set(r.refused, (reasons.get(r.refused) ?? 0) + 1);

    const lengths = [...sessions.map((s) => s.to - s.from), ...online.map((s) => now - s.from)];
    return {
      online: online.sort((a, b) => a.from - b.from),
      stats: {
        sessions: sessions.length + online.length,
        unique: new Set([...sessions, ...online].map((s) => s.id)).size,
        peak,
        averageMs: lengths.length ? Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length) : null,
        ends,
        refusals: [...reasons].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count).slice(0, 8),
        refused: refusals.length,
      },
      sessions: sessions.slice(-100).reverse(),
    };
  }

  /** The server was deleted from the panel. */
  forget() {
    fs.rmSync(this.path, { force: true });
  }
}
