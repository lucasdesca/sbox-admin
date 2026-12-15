import { spawn } from 'node:child_process';
import { DEV, WIN } from './paths.js';
import { servers, stopAll, allowStarts } from './servers.js';
import { settings, saveSettings } from './settings.js';
import { audit } from './audit.js';
import { events } from './events.js';

/**
 * Rebooting the machine is offered where the panel comes back by itself: on Linux, as a service.
 * On Windows it runs in a user's session, and nothing would start it again before someone logs in.
 */
export const MACHINE_REBOOT = !WIN || DEV;

const TICK_MS = 10_000;
const fired = new Set(); // "what@timestamp" already done, so a tick never repeats an action

/** Next occurrence, local time, of one of `times` ("HH:MM"), on one of `days` (0-6) when given. */
export function nextOccurrence(times, days = null, from = new Date()) {
  let best = null;
  for (let add = 0; add <= 7; add++) {
    for (const t of times) {
      const [h, m] = t.split(':').map(Number);
      const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + add, h, m, 0, 0);
      if (d <= from) continue;
      if (days && !days.includes(d.getDay())) continue;
      if (!best || d < best) best = d;
    }
    if (best) break;
  }
  return best?.getTime() ?? null;
}

const fill = (msg, minutes) => msg.replaceAll('{minutes}', String(minutes));

function say(server, text) {
  try {
    // No ";" : a console line may hold several commands, the message must stay one "say".
    server.command(`say ${text.replaceAll(';', ',')}`, null);
  } catch {
    // not running
  }
}

function warnAndAct(key, at, warnMinutes, onWarn, onAct) {
  const now = Date.now();
  for (const m of warnMinutes) {
    const k = `${key}@${at}@w${m}`;
    // Only within a minute of the warning time: a panel started late skips stale warnings.
    if (!fired.has(k) && now >= at - m * 60_000 && now < Math.min(at, at - m * 60_000 + 60_000)) {
      fired.add(k);
      onWarn(m);
    }
  }
  const k = `${key}@${at}`;
  if (!fired.has(k) && now >= at) {
    fired.add(k);
    onAct();
  }
}

/** Runs what is due now. Also called right after a schedule is edited, so the change shows at once. */
export function tick() {
  try {
    tickOnce();
  } catch (e) {
    console.error('scheduler:', e);
  }
}

function tickServer(s) {
  const sc = s.cfg.schedule;
  // Keep the target until it has fired, even once the clock is past it.
  if (!sc.enabled || !sc.times.length) {
    s.nextScheduled = null;
    return;
  }
  // Recomputed when the times change too, so an edited schedule applies at once.
  const key = sc.times.join(',');
  if (!s.nextScheduled || fired.has(`${s.id}@${s.nextScheduled}`) || s.scheduleKey !== key) {
    s.nextScheduled = nextOccurrence(sc.times);
    s.scheduleKey = key;
  }
  const at = s.nextScheduled;
  if (s.skipScheduled === at) {
    if (Date.now() >= at) {
      fired.add(`${s.id}@${at}`);
      s.skipScheduled = null;
      s.nextScheduled = null;
      audit('scheduler', 'restart.skipped', s.cfg.name);
    }
    return;
  }
  warnAndAct(
    s.id,
    at,
    sc.warnMinutes,
    (m) => s.state === 'running' && say(s, fill(sc.message, m)),
    () => {
      s.nextScheduled = null;
      if (!['running', 'starting'].includes(s.state)) return;
      audit('scheduler', 'server.restart', `${s.cfg.name} (scheduled)`);
      Promise.resolve()
        .then(() => s.stop('scheduler', { restart: true }))
        .catch((e) => s.ctl(`scheduled restart failed: ${e.message}`));
    },
  );
}

function tickOnce() {
  if (fired.size > 5000) fired.clear();

  // Server restarts. Panels on screen show the next one: they are told whenever it changes.
  for (const s of servers.values()) {
    const before = s.nextScheduled;
    tickServer(s);
    if (s.nextScheduled !== before) events.broadcast('server', s.summary());
  }

  // Machine reboot.
  const mr = settings.machineReboot;
  if (MACHINE_REBOOT && mr.enabled && mr.days.length) {
    const at = nextOccurrence([mr.time], mr.days, new Date(Date.now() - 60_000));
    // Persisted: a machine that boots back within the minute must not reboot again.
    if (at && at <= (mr.lastFiredAt ?? 0)) return;
    warnAndAct(
      'machine',
      at,
      mr.warnMinutes,
      (m) => {
        for (const s of servers.values()) if (s.state === 'running') say(s, fill(mr.message, m));
      },
      () => {
        mr.lastFiredAt = at;
        try {
          saveSettings();
        } catch (e) {
          console.error('settings:', e.message);
        }
        rebootMachine('scheduler').catch((e) => console.error('reboot:', e));
      },
    );
  }
}

export async function rebootMachine(actor) {
  audit(actor, 'machine.reboot');
  const wereRunning = await stopAll(45_000);
  if (DEV) {
    console.log('[dev] would reboot the machine now');
    allowStarts();
    for (const s of wereRunning) s.startInBackground('reboot (dev)');
    return;
  }
  // The installer allows exactly this command for the panel user (sudoers).
  const error = await new Promise((resolve) => {
    const child = spawn('sudo', ['-n', '/usr/sbin/reboot'], { stdio: 'ignore' });
    child.on('error', (e) => resolve(e.message));
    child.on('exit', (code) => resolve(code === 0 ? null : `reboot exited with code ${code}`));
  });
  if (!error) return;
  // The machine is not going down: bring the servers back instead of leaving them all off.
  audit('system', 'machine.reboot.failed', error);
  console.error('machine reboot failed:', error);
  allowStarts();
  for (const s of wereRunning) s.startInBackground('reboot failed');
}

export const nextMachineReboot = () => {
  const mr = settings.machineReboot;
  return MACHINE_REBOOT && mr.enabled && mr.days.length ? nextOccurrence([mr.time], mr.days) : null;
};

export function startScheduler() {
  tick();
  setInterval(tick, TICK_MS).unref();
}
