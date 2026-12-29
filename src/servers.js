import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { DEV, APP_DIR, SERVERS_ROOT, SERVER_BIN, file } from './paths.js';
import { readJson, writeJson } from './store.js';
import { splitArgs, showArg } from './args.js';
import { updateServer, installedBuild, latestBuild, refreshBuilds } from './steamcmd.js';
import { events, Hub } from './events.js';
import { audit } from './audit.js';
import { Players } from './players.js';
import { getTemplate, templateOf } from './templates.js';
import { keepingConfig, writeConfigFile } from './files.js';

const SERVERS_FILE = file('servers.json');
const CONSOLE_KEEP = 3000;
const LOG_DAYS = 14;
const STOP_QUIT_MS = 30_000; // after "quit": SIGTERM
const STOP_TERM_MS = 15_000; // after SIGTERM: SIGKILL
/** What a server owns in its install folder: its configuration and the data of its games. Steam provides the rest. */
const OWN_FOLDERS = ['config', 'data'];
const CRASH_WINDOW_MS = 10 * 60_000;
const CRASH_LIMIT = 5; // crashes in the window before auto-restart pauses

export const DEFAULT_SCHEDULE = { enabled: false, times: ['04:00'], warnMinutes: [15, 5, 1], message: 'Server restart in {minutes} min' };

function defaults(n) {
  return {
    name: `Server ${n}`,
    installDir: '',
    game: 'facepunch.sandbox',
    map: 'facepunch.flatgrass',
    hostname: `My s&box server ${n}`,
    port: 27015 + (n - 1) * 10,
    queryPort: 27016 + (n - 1) * 10,
    gslt: '',
    workshopCollection: '',
    /** Launch arguments added after the settings above, in this order: { id, name, value }. */
    args: [],
    steamBranch: '',
    autostart: true,
    autoRestart: true,
    updateOnStart: true,
    schedule: structuredClone(DEFAULT_SCHEDULE),
  };
}

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

class ServerInstance {
  /** @param {object} cfg stored definition */
  constructor(cfg) {
    this.cfg = cfg;
    this.state = 'stopped'; // stopped | updating | starting | running | stopping | crashed
    this.proc = null;
    this.startedAt = null;
    this.readyAt = null;
    this.lastExit = null;
    this.crashes = [];
    this.autoRestartPaused = false;
    this.update = null; // { step, percent, done, total, attempt, attempts, since } while steamcmd runs
    this.build = installedBuild(cfg.installDir); // what steamcmd installed there, null when nothing
    this.lines = [];
    this.seq = 0;
    this.console = new Hub();
    this.log = null;
    this.logDay = null;
    this.restartAfterStop = false;
    this.stopTimers = [];
    this.pendingRestart = null; // timer of an auto-restart after a crash
    this.nextScheduled = null; // set by the scheduler, for display
    this.skipScheduled = null; // timestamp of a scheduled restart to skip
    this.players = new Players(cfg.id);
  }

  get id() {
    return this.cfg.id;
  }

  get dir() {
    return this.cfg.installDir;
  }

  installed() {
    return fs.existsSync(path.join(this.dir, SERVER_BIN));
  }

  /** The command line, as an array. `masked` hides the token and the values of the launch arguments, which may be keys. */
  launchArgs(masked = false) {
    const c = this.cfg;
    const args = ['+game', c.game];
    if (c.map) args.push(c.map);
    if (c.hostname) args.push('+hostname', c.hostname);
    args.push('+port', String(c.port), '+net_query_port', String(c.queryPort));
    if (c.gslt) args.push('+net_game_server_token', masked ? '••••••' : c.gslt);
    if (c.workshopCollection) args.push('+host_workshop_collection', c.workshopCollection);
    for (const a of c.args) {
      if (masked && a.value) args.push(a.name, '••••••');
      else args.push(a.name, ...splitArgs(a.value));
    }
    return args;
  }

  /** The arguments its game's template describes. `missing`: the game cannot start without it, and it has no value yet. */
  templateArgs() {
    const set = (name) => this.cfg.args.some((a) => (a.name === name ? a.value : splitArgs(a.value).includes(name)));
    return (templateOf(this.cfg.game)?.args ?? []).map((t) => ({ ...t, missing: t.required === true && !set(t.name) }));
  }

  missingArgs() {
    return this.templateArgs().filter((t) => t.missing).map((t) => t.label);
  }

  checkArgs() {
    const missing = this.missingArgs();
    if (missing.length) throw new Error(`Missing: ${missing.join(', ')}. Add it in this server's Settings, under Launch arguments`);
  }

  summary() {
    const c = this.cfg;
    return {
      id: c.id,
      name: c.name,
      state: this.state,
      installed: this.installed(),
      pid: this.proc?.pid ?? null,
      startedAt: this.startedAt,
      readyAt: this.readyAt,
      lastExit: this.lastExit,
      crashCount: this.crashes.length,
      autoRestartPaused: this.autoRestartPaused,
      update: this.update,
      players: this.players.online.size,
      build: this.build,
      latestBuild: latestBuild(c.steamBranch),
      updateOnStart: c.updateOnStart,
      port: c.port,
      queryPort: c.queryPort,
      game: c.game,
      map: c.map,
      missingArgs: this.missingArgs(),
      autostart: c.autostart,
      nextScheduled: this.nextScheduled,
      skipScheduled: this.skipScheduled,
    };
  }

  /** The definition for the settings form. Secrets stay here: the token and the launch arguments only say whether they have a value. */
  publicConfig() {
    const { gslt, args, ...rest } = this.cfg;
    return {
      ...rest,
      gsltSet: !!gslt,
      args: args.map((a) => ({ id: a.id, name: a.name, hasValue: a.value !== '' })),
      templateArgs: this.templateArgs(),
      commandPreview: [SERVER_BIN, ...this.launchArgs(true)].map(showArg).join(' '),
    };
  }

  setState(state) {
    this.state = state;
    events.broadcast('server', this.summary());
  }

  // ---- console ----

  push(stream, text) {
    for (const raw of String(text).split(/\r?\n/)) {
      const line = stripAnsi(raw).replace(/\s+$/, '');
      if (!line) continue;
      const entry = { n: ++this.seq, t: Date.now(), s: stream, text: line };
      this.lines.push(entry);
      if (this.lines.length > CONSOLE_KEEP) this.lines.shift();
      this.writeLog(entry);
      for (const c of this.console.clients) this.console.send(c, 'line', entry);
      if (this.state === 'starting' && stream === 'out' && /Server started!/.test(line)) {
        this.readyAt = Date.now();
        this.setState('running');
      }
      if (stream === 'out' && this.players.read(line, entry.t, this.state === 'stopping' ? this.closing() : null)) events.broadcast('server', this.summary());
    }
  }

  /** Why the players online are about to leave, while the server is being stopped. */
  closing() {
    return this.restartAfterStop ? 'restart' : 'stop';
  }

  ctl(text) {
    this.push('ctl', `[sbox-admin] ${text}`);
  }

  writeLog(entry) {
    const day = dayKey(new Date(entry.t));
    if (day !== this.logDay) {
      this.log?.end();
      const dir = file('logs', this.id);
      try {
        fs.mkdirSync(dir, { recursive: true });
      } catch {
        return;
      }
      this.log = fs.createWriteStream(path.join(dir, `${day}.log`), { flags: 'a', mode: 0o600 });
      // A full disk must not take the panel (and every server) down: the console keeps working without its file.
      this.log.on('error', (e) => console.error(`log of ${this.id}:`, e.message));
      this.logDay = day;
    }
    this.log.write(`${new Date(entry.t).toISOString()} ${entry.s.padEnd(3)} ${entry.text}\n`);
  }

  logDays() {
    try {
      return fs.readdirSync(file('logs', this.id)).filter((f) => f.endsWith('.log')).map((f) => f.slice(0, -4)).sort().reverse();
    } catch {
      return [];
    }
  }

  // ---- lifecycle ----

  async runUpdate(actor, { validate = false } = {}) {
    this.checkStopped();
    this.ctl(`update requested by ${actor}`);
    await this.withSteam((steam) => keepingConfig(this, () => updateServer(this.dir, { ...steam, validate })));
    this.ctl('update finished');
  }

  checkStopped() {
    if (!['stopped', 'crashed'].includes(this.state)) throw new Error('Stop the server first');
  }

  checkReinstall() {
    this.checkStopped();
    if (!inServersRoot(this.dir)) throw new Error('Only an install folder the panel created can be reinstalled');
    if (!fs.existsSync(this.dir)) throw new Error('The server is not installed yet');
  }

  /**
   * Installs the server again in a new folder, then puts it in place of the old one with the server's own folders.
   * The old install is left as it was when anything fails before that.
   */
  async reinstall(actor) {
    this.checkReinstall();
    this.ctl(`reinstall requested by ${actor}`);
    const fresh = `${this.dir}.new`;
    const old = `${this.dir}.old`;
    await this.withSteam(async (steam) => {
      const step = (text) => steam.onStep({ step: text, percent: null, done: null, total: null, attempt: 1, attempts: 1 });
      step('Preparing the reinstall');
      try {
        await fs.promises.rm(fresh, { recursive: true, force: true });
        await updateServer(fresh, steam);
        step('Keeping the configuration and the data');
        for (const name of OWN_FOLDERS) {
          const from = path.join(this.dir, name);
          if (fs.existsSync(from)) await fs.promises.cp(from, path.join(fresh, name), { recursive: true });
        }
        await fs.promises.rm(old, { recursive: true, force: true });
        if (steam.signal.aborted) throw new Error('reinstall cancelled');
        fs.renameSync(this.dir, old);
        try {
          fs.renameSync(fresh, this.dir);
        } catch (e) {
          fs.renameSync(old, this.dir);
          throw e;
        }
      } catch (e) {
        await fs.promises.rm(fresh, { recursive: true, force: true });
        throw e;
      }
      step('Removing the old files');
      await fs.promises.rm(old, { recursive: true, force: true });
    });
    this.ctl('reinstall finished');
  }

  /** Runs `work` with what updateServer() needs, the server shown as updating meanwhile. */
  async withSteam(work) {
    const since = Date.now();
    this.updateAbort = new AbortController();
    this.cancelled = false;
    try {
      await work({
        branch: this.cfg.steamBranch,
        signal: this.updateAbort.signal,
        onLine: (l) => this.push('upd', l),
        onStep: (step) => {
          this.update = { ...step, since };
          if (this.state === 'updating') events.broadcast('server', this.summary());
          else this.setState('updating');
        },
      });
    } finally {
      this.update = null;
      this.updateAbort = null;
      this.build = installedBuild(this.dir);
      this.setState('stopped');
    }
  }

  async start(actor, { skipUpdate = false } = {}) {
    if (!['stopped', 'crashed'].includes(this.state)) throw new Error(`Server is ${this.state}`);
    if (startsBlocked) throw new Error('The panel is stopping every server');
    this.checkArgs();
    clearTimeout(this.pendingRestart);
    this.pendingRestart = null;
    if (actor !== 'auto-restart') {
      this.crashes = [];
      this.autoRestartPaused = false;
    }
    if (!skipUpdate && (this.cfg.updateOnStart || !this.installed())) {
      try {
        await this.runUpdate(actor);
      } catch (err) {
        this.ctl(`update failed: ${err.message}`);
        if (this.cancelled) {
          this.cancelled = false;
          throw new Error('Start cancelled');
        }
        if (!this.installed()) {
          this.setState('stopped');
          throw new Error('Install failed, see the console');
        }
        this.ctl('starting with the version already installed');
      }
    }
    this.spawnProcess(actor);
  }

  spawnProcess(actor) {
    const args = this.launchArgs();
    const [cmd, argv] = DEV
      ? [process.execPath, [path.join(APP_DIR, 'scripts', 'fake-sbox-server.mjs'), ...args]]
      : [path.join(this.dir, SERVER_BIN), args];
    this.ctl(`starting (${actor}): ${SERVER_BIN} ${this.launchArgs(true).map(showArg).join(' ')}`);
    this.restartAfterStop = false;
    this.readyAt = null;
    this.startedAt = Date.now();
    this.setState('starting');

    let child;
    try {
      child = spawn(cmd, argv, { cwd: this.dir, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, LANG: 'en_US.UTF-8' }, windowsHide: true });
    } catch (err) {
      this.onExit(null, null, err);
      return;
    }
    this.proc = child;
    events.broadcast('server', this.summary()); // with its process id
    const reader = (stream) => {
      let rest = '';
      return (chunk) => {
        const parts = (rest + chunk.toString()).split('\n');
        rest = parts.pop();
        for (const p of parts) this.push(stream, p);
      };
    };
    child.stdout.on('data', reader('out'));
    child.stderr.on('data', reader('err'));
    child.stdin.on('error', () => {}); // EPIPE when the process is gone
    child.on('error', (err) => this.onExit(null, null, err));
    child.on('exit', (code, signal) => this.onExit(code, signal));
  }

  onExit(code, signal, error) {
    if (this.proc === null && this.state !== 'starting') return; // already handled
    this.proc = null;
    this.stopTimers.forEach(clearTimeout);
    this.stopTimers = [];
    this.lastExit = { code, signal, at: Date.now(), error: error?.message ?? null };
    const wanted = this.state === 'stopping';
    this.players.end(wanted ? this.closing() : 'crash');
    this.ctl(error ? `failed to start: ${error.message}` : `process exited (code ${code ?? '-'}${signal ? `, signal ${signal}` : ''})`);
    this.startedAt = null;
    this.readyAt = null;

    if (wanted) {
      this.setState('stopped');
      if (this.restartAfterStop) this.start(this.restartAfterStop).catch((e) => this.ctl(`restart failed: ${e.message}`));
      return;
    }

    this.setState('crashed');
    if (error) return; // could not even launch: retrying would fail the same way
    audit('system', 'server.crash', `${this.cfg.name} (code ${code ?? '-'}${signal ? `, ${signal}` : ''})`);
    const now = Date.now();
    this.crashes = this.crashes.filter((t) => now - t < CRASH_WINDOW_MS);
    this.crashes.push(now);
    if (!this.cfg.autoRestart) return;
    if (this.crashes.length >= CRASH_LIMIT) {
      this.autoRestartPaused = true;
      this.ctl(`${CRASH_LIMIT} crashes in 10 minutes: auto-restart paused, start it by hand`);
      events.broadcast('server', this.summary());
      return;
    }
    const delay = 5000 * this.crashes.length;
    this.ctl(`auto-restart in ${delay / 1000}s`);
    this.pendingRestart = setTimeout(() => {
      this.pendingRestart = null;
      if (this.state === 'crashed') this.start('auto-restart', { skipUpdate: true }).catch((e) => this.ctl(`auto-restart failed: ${e.message}`));
    }, delay);
  }

  /** Graceful: "quit" on the console, then SIGTERM, then SIGKILL. */
  stop(actor, { restart = false } = {}) {
    if (this.state === 'crashed' || (this.state === 'stopped' && this.pendingRestart)) {
      clearTimeout(this.pendingRestart);
      this.pendingRestart = null;
      this.setState('stopped');
      if (restart) this.startInBackground(actor);
      return Promise.resolve();
    }
    if (!['starting', 'running'].includes(this.state) || !this.proc) {
      if (restart && this.state === 'stopped') return void this.startInBackground(actor);
      throw new Error(`Server is ${this.state}`);
    }
    const proc = this.proc;
    this.restartAfterStop = restart ? actor : false;
    this.ctl(`${restart ? 'restart' : 'stop'} requested by ${actor}`);
    this.setState('stopping');
    proc.stdin.write('quit\n');
    this.stopTimers.push(
      setTimeout(() => {
        this.ctl('still running 30s after "quit": SIGTERM');
        proc.kill('SIGTERM');
        this.stopTimers.push(
          setTimeout(() => {
            this.ctl('still running: SIGKILL');
            proc.kill('SIGKILL');
          }, STOP_TERM_MS),
        );
      }, STOP_QUIT_MS),
    );
    return Promise.resolve();
  }

  /** Starts without making the caller wait for an update (an HTTP request must answer at once). */
  startInBackground(actor) {
    this.start(actor).catch((e) => this.ctl(`start failed: ${e.message}`));
  }

  kill(actor) {
    if (this.state === 'updating' && this.updateAbort) {
      this.ctl(`update cancelled by ${actor}`);
      this.cancelled = true;
      this.updateAbort.abort();
      return;
    }
    if (!this.proc) throw new Error('Server is not running');
    this.ctl(`kill requested by ${actor}`);
    this.restartAfterStop = false;
    this.state = 'stopping';
    this.proc.kill('SIGKILL');
  }

  command(line, actor) {
    if (!this.proc || !['starting', 'running'].includes(this.state)) throw new Error('Server is not running');
    const clean = String(line).replace(/[\r\n]+/g, ' ').trim();
    if (!clean) return;
    this.push('cmd', `> ${clean}${actor ? `  (${actor})` : ''}`);
    this.proc.stdin.write(clean + '\n');
  }

  /** Resolves once the process is gone (used on panel shutdown). */
  waitExit(timeoutMs) {
    if (!this.proc) return Promise.resolve();
    return new Promise((resolve) => {
      const t = setTimeout(resolve, timeoutMs);
      this.proc.once('exit', () => {
        clearTimeout(t);
        resolve();
      });
    });
  }
}

// ---- registry ----

/** True for a folder the panel created itself, false for an install elsewhere it was pointed to. */
const inServersRoot = (dir) => path.resolve(dir).startsWith(path.resolve(SERVERS_ROOT) + path.sep);

/** A stored definition, completed with the defaults and limited to the fields this version knows. */
function knownFields(cfg) {
  const base = defaults(1);
  return { id: cfg.id, ...Object.fromEntries(Object.keys(base).map((k) => [k, cfg[k] ?? base[k]])) };
}

const stored = readJson(SERVERS_FILE, []);
export const servers = new Map(stored.map((cfg) => [cfg.id, new ServerInstance(knownFields(cfg))]));

const save = () => writeJson(SERVERS_FILE, [...servers.values()].map((s) => s.cfg));

export const getServer = (id) => servers.get(id) ?? null;

const intIn = (v, min, max) => Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * The argument list of the settings form, checked: the new list, or an error text.
 * A row that comes without a value keeps the one stored under its id.
 */
function readArgs(rows, stored) {
  if (rows.length > 40) return 'Launch arguments: 40 at most';
  const out = [];
  for (const row of rows) {
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!/^[+-][^\s"']{1,60}$/.test(name)) return `Launch argument "${name}": it starts with + or -, in one word`;
    const before = stored.find((a) => a.id === row.id);
    let value;
    if (typeof row.value === 'string') value = row.value.trim().slice(0, 1000);
    else if (before) value = before.value;
    else return `Launch argument ${name}: type its value`;
    out.push({ id: before?.id ?? crypto.randomBytes(4).toString('hex'), name, value });
  }
  return out;
}

/** Validates and applies a settings form onto a definition; returns an error text or null. */
function applyConfig(cfg, input, isNew) {
  const s = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
  const pick = {
    name: s(input.name, 60),
    game: s(input.game),
    map: s(input.map),
    hostname: s(input.hostname, 120),
    workshopCollection: s(input.workshopCollection, 20),
    steamBranch: s(input.steamBranch, 60),
  };
  for (const [k, v] of Object.entries(pick)) if (v !== undefined) cfg[k] = v;
  if (!cfg.name) return 'Name is required';
  if (!/^[a-z0-9_-]+\.[a-z0-9_.-]+$/i.test(cfg.game) && !cfg.game.endsWith('.sbproj')) return 'Game: a package ident like facepunch.sandbox, or a path to a .sbproj';
  if (cfg.workshopCollection && !/^\d+$/.test(cfg.workshopCollection)) return 'Workshop collection: digits only';
  if (cfg.steamBranch && !/^[a-z0-9_.-]+$/i.test(cfg.steamBranch)) return 'Steam branch: letters, digits, _ . -';
  for (const k of ['port', 'queryPort']) {
    if (input[k] !== undefined) {
      if (!intIn(input[k], 1024, 65535)) return `${k}: 1024 to 65535`;
      cfg[k] = Number(input[k]);
    }
  }
  // The token: undefined keeps the stored value, '' clears it.
  if (typeof input.gslt === 'string') cfg.gslt = input.gslt.trim();
  if (Array.isArray(input.args)) {
    const args = readArgs(input.args, cfg.args);
    if (typeof args === 'string') return args;
    cfg.args = args;
  }
  for (const k of ['autostart', 'autoRestart', 'updateOnStart']) if (typeof input[k] === 'boolean') cfg[k] = input[k];
  if (input.schedule && typeof input.schedule === 'object') {
    const sc = input.schedule;
    const times = Array.isArray(sc.times) ? [...new Set(sc.times.map(String))] : cfg.schedule.times;
    if (times.some((t) => !timeRe.test(t))) return 'Restart times: HH:MM, 24 h';
    const warn = Array.isArray(sc.warnMinutes) ? [...new Set(sc.warnMinutes.map(Number))].sort((a, b) => b - a) : cfg.schedule.warnMinutes;
    if (warn.some((m) => !Number.isInteger(m) || m < 1 || m > 60)) return 'Warnings: minutes from 1 to 60';
    cfg.schedule = {
      enabled: typeof sc.enabled === 'boolean' ? sc.enabled : cfg.schedule.enabled,
      times: times.sort(),
      warnMinutes: warn,
      message: typeof sc.message === 'string' && sc.message.trim() ? sc.message.trim().slice(0, 200) : cfg.schedule.message,
    };
  }
  if (isNew || typeof input.installDir === 'string') {
    const dir = typeof input.installDir === 'string' && input.installDir.trim() ? path.resolve(input.installDir.trim()) : path.join(SERVERS_ROOT, cfg.id);
    cfg.installDir = dir;
  }
  for (const other of servers.values()) {
    if (other.cfg.id === cfg.id) continue;
    const mine = [cfg.port, cfg.queryPort];
    if (mine.includes(other.cfg.port) || mine.includes(other.cfg.queryPort)) return `Ports already used by ${other.cfg.name}`;
    if (path.resolve(other.cfg.installDir) === path.resolve(cfg.installDir)) return `Install folder already used by ${other.cfg.name}`;
  }
  if (cfg.port === cfg.queryPort) return 'Game port and query port must differ';
  return null;
}

/** The settings a template gives a new server, completed with what its form asked for. */
function fromTemplate(template, input) {
  return {
    name: input.name,
    hostname: input.name,
    game: template.game,
    map: template.map,
    // An optional argument left empty is left out: it would reach the game without its value.
    args: template.args
      .map((a) => ({ name: a.name, value: typeof input.args?.[a.name] === 'string' ? input.args[a.name].trim() : '', required: a.required }))
      .filter((a) => a.required || a.value),
  };
}

export function createServer(input, actor) {
  const template = input.template ? getTemplate(input.template) : null;
  if (input.template && !template) return { error: 'Unknown template' };
  const id = crypto.randomBytes(4).toString('hex');
  const cfg = { id, ...defaults(servers.size + 1) };
  // Pick free default ports.
  const used = new Set([...servers.values()].flatMap((s) => [s.cfg.port, s.cfg.queryPort]));
  while (used.has(cfg.port) || used.has(cfg.queryPort)) {
    cfg.port += 10;
    cfg.queryPort += 10;
  }
  const error = applyConfig(cfg, template ? fromTemplate(template, input) : input, true);
  if (error) return { error };
  const inst = new ServerInstance(cfg);
  const items = template?.workshop.filter((w) => input.workshop?.includes(w.id)) ?? [];
  if (items.length) {
    try {
      const written = writeConfigFile(inst, 'workshop.json', JSON.stringify(items.map((w) => Number(w.id)), null, 2));
      if (written.error) return written;
    } catch (e) {
      return { error: `Could not write workshop.json: ${e.message}` };
    }
  }
  servers.set(id, inst);
  save();
  audit(actor, 'server.create', cfg.name);
  events.broadcast('servers', null);
  return { ok: true, id };
}

export function updateServerConfig(inst, input, actor) {
  const draft = structuredClone(inst.cfg);
  const error = applyConfig(draft, input, false);
  if (error) return { error };
  if (draft.installDir !== inst.cfg.installDir && !['stopped', 'crashed'].includes(inst.state))
    return { error: 'Stop the server before changing its install folder' };
  inst.cfg = draft;
  inst.build = installedBuild(draft.installDir);
  save();
  audit(actor, 'server.settings', inst.cfg.name);
  events.broadcast('server', inst.summary());
  return { ok: true };
}

export function deleteServer(inst, actor, deleteFiles) {
  if (inst.proc || !['stopped', 'crashed'].includes(inst.state)) return { error: 'Stop the server first' };
  clearTimeout(inst.pendingRestart);
  servers.delete(inst.id);
  save();
  inst.log?.end();
  inst.players.forget();
  if (deleteFiles) {
    if (inServersRoot(inst.dir)) fs.rmSync(inst.dir, { recursive: true, force: true });
  }
  audit(actor, 'server.delete', `${inst.cfg.name}${deleteFiles ? ' (files deleted)' : ''}`);
  events.broadcast('servers', null);
  return { ok: true };
}

/** Boot: start every server marked autostart, one after the other (steamcmd runs are queued anyway). */
export async function autostartAll() {
  for (const s of servers.values()) {
    if (!s.cfg.autostart) continue;
    s.start('autostart').catch((e) => s.ctl(`autostart failed: ${e.message}`));
  }
}

let startsBlocked = false;

/** After a failed machine reboot: servers may start again. */
export function allowStarts() {
  startsBlocked = false;
}

/**
 * Stops every server and blocks new starts (auto-restarts included) until allowStarts().
 * Resolves with the servers that were running.
 */
export async function stopAll(timeoutMs) {
  startsBlocked = true;
  for (const s of servers.values()) {
    if (s.pendingRestart) {
      clearTimeout(s.pendingRestart);
      s.pendingRestart = null;
    }
    if (s.state === 'updating') s.kill('panel shutdown');
  }
  const running = [...servers.values()].filter((s) => s.proc);
  for (const s of running) {
    try {
      s.stop('panel shutdown');
    } catch {
      // already stopping
    }
  }
  await Promise.all(running.map((s) => s.waitExit(timeoutMs)));
  return running;
}

/** Ends at once whatever still runs. Windows does not end child processes with their parent. */
export function killAll() {
  for (const s of servers.values()) s.proc?.kill('SIGKILL');
}

/** How often Steam is asked which builds of the s&box server are out. */
const BUILD_CHECK_MS = DEV ? 30_000 : 15 * 60_000;

/** Keeps the latest build known, so a server running an older one can say it needs a restart. */
export function startBuildCheck() {
  const known = () => [...servers.values()].map((s) => latestBuild(s.cfg.steamBranch)).join();
  const check = async () => {
    if (![...servers.values()].some((s) => s.build)) return;
    const before = known();
    await refreshBuilds();
    if (known() !== before) events.broadcast('servers', null);
  };
  const run = () => check().catch((e) => console.error('build check:', e.message));
  run();
  setInterval(run, BUILD_CHECK_MS).unref();
}

/** Deletes console logs older than 14 days. */
export function pruneLogs() {
  const limit = dayKey(new Date(Date.now() - LOG_DAYS * 86_400_000));
  for (const s of servers.values()) {
    for (const d of s.logDays()) if (d < limit) fs.rmSync(file('logs', s.id, `${d}.log`), { force: true });
  }
}
