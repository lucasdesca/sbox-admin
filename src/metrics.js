import fs from 'node:fs';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { SERVERS_ROOT, DATA_DIR } from './paths.js';
import { servers } from './servers.js';
import { events } from './events.js';
import { record } from './history.js';

const EVERY_MS = 5000;
const KEEP = 720; // 1 hour
const CLK_TCK = 100; // Linux USER_HZ, 100 on every mainstream distro

const linux = process.platform === 'linux';
const windows = process.platform === 'win32';
export const history = []; // { t, host: { cpu, memUsed, memTotal }, servers: { id: { cpu, rss, players } } }

let lastHostCpu = null;
const lastProcCpu = new Map(); // pid -> { ticks, t }

function hostCpuTimes() {
  if (linux) {
    const f = fs.readFileSync('/proc/stat', 'utf8').split('\n')[0].trim().split(/\s+/).slice(1).map(Number);
    const idle = f[3] + (f[4] || 0);
    const total = f.reduce((a, b) => a + b, 0);
    return { idle, total };
  }
  let idle = 0;
  let total = 0;
  for (const c of os.cpus()) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
}

function hostMemory() {
  const total = os.totalmem();
  if (linux) {
    // MemAvailable counts reclaimable cache as free, like `free -h` "available".
    const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/);
    if (m) return { used: total - Number(m[1]) * 1024, total };
  }
  return { used: total - os.freemem(), total };
}

/** CPU % of one core from two readings of the process's total CPU time (ms). */
function cpuPercent(pid, cpuMs, now) {
  const prev = lastProcCpu.get(pid);
  lastProcCpu.set(pid, { ticks: cpuMs, t: now });
  const cpu = prev ? ((cpuMs - prev.ticks) / (now - prev.t)) * 100 : 0;
  return Math.max(0, Math.round(cpu * 10) / 10);
}

// Windows: one long-lived PowerShell answers "pid,pid" lines with "pid cpuMs workingSet" lines, then "END".
let ps = null;
let psQueue = [];
let psBuf = '';
let psLines = [];

function windowsHelper() {
  if (ps) return ps;
  const loop = "while ($true) { $l = [Console]::In.ReadLine(); if ($l -eq $null) { break }; " +
    "if ($l) { Get-Process -Id ($l -split ',') -ErrorAction SilentlyContinue | ForEach-Object { '{0} {1} {2}' -f $_.Id, [long]$_.TotalProcessorTime.TotalMilliseconds, $_.WorkingSet64 } }; 'END' }";
  ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', loop], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  ps.stdout.on('data', (chunk) => {
    const parts = (psBuf + chunk.toString()).split(/\r?\n/);
    psBuf = parts.pop();
    for (const line of parts) {
      if (line.trim() === 'END') {
        psQueue.shift()?.(psLines);
        psLines = [];
      } else if (line.trim()) psLines.push(line.trim());
    }
  });
  ps.on('exit', () => {
    ps = null;
    psQueue.splice(0).forEach((r) => r([]));
  });
  ps.stdin.on('error', () => {});
  return ps;
}

function windowsSamples(pids, now) {
  if (!pids.length) return Promise.resolve(new Map());
  return new Promise((resolve) => {
    const done = (lines) => {
      const out = new Map();
      for (const l of lines) {
        const [pid, cpuMs, ws] = l.split(' ').map(Number);
        out.set(pid, { cpu: cpuPercent(pid, cpuMs, now), rss: ws });
      }
      resolve(out);
    };
    psQueue.push(done);
    windowsHelper().stdin.write(pids.join(',') + '\n');
    setTimeout(() => {
      // helper stuck: drop this answer
      const i = psQueue.indexOf(done);
      if (i >= 0) {
        psQueue.splice(i, 1);
        resolve(new Map());
      }
    }, 4000);
  });
}

function linuxSample(pid, now) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    // Fields after the ")" of the command name: utime is field 14, stime 15 (1-based).
    const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    const ticks = Number(f[11]) + Number(f[12]);
    const rssKb = Number(fs.readFileSync(`/proc/${pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/)?.[1] ?? 0);
    // Percent of one core, like `top` (can go above 100 on several cores).
    return { cpu: cpuPercent(pid, (ticks / CLK_TCK) * 1000, now), rss: rssKb * 1024 };
  } catch {
    return null;
  }
}

function disk() {
  for (const p of [SERVERS_ROOT, DATA_DIR, '/']) {
    try {
      const s = fs.statfsSync(p);
      return { used: (s.blocks - s.bfree) * s.bsize, total: s.blocks * s.bsize };
    } catch {
      // try the next path
    }
  }
  return null;
}

async function procSamples(pids, now) {
  if (windows) return windowsSamples(pids, now);
  const out = new Map();
  if (linux) for (const pid of pids) {
    const s = linuxSample(pid, now);
    if (s) out.set(pid, s);
  }
  return out;
}

async function sample() {
  const now = Date.now();
  const times = hostCpuTimes();
  let cpu = 0;
  if (lastHostCpu) {
    const dt = times.total - lastHostCpu.total;
    cpu = dt > 0 ? Math.round((1 - (times.idle - lastHostCpu.idle) / dt) * 1000) / 10 : 0;
  }
  lastHostCpu = times;
  const mem = hostMemory();
  const point = { t: now, host: { cpu, memUsed: mem.used, memTotal: mem.total }, servers: {} };
  const alive = new Set();
  const byPid = new Map();
  for (const s of servers.values()) {
    const pid = s.proc?.pid;
    if (!pid) continue;
    alive.add(pid);
    byPid.set(pid, s);
  }
  const samples = await procSamples([...byPid.keys()], now);
  for (const [pid, s] of byPid) if (samples.has(pid)) point.servers[s.id] = { ...samples.get(pid), players: s.players.online.size };
  for (const pid of lastProcCpu.keys()) if (!alive.has(pid)) lastProcCpu.delete(pid);
  history.push(point);
  if (history.length > KEEP) history.shift();
  record(point);
  events.broadcast('metrics', point);
}

export function hostInfo() {
  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    cpus: os.cpus().length,
    cpuModel: os.cpus()[0]?.model ?? '',
    uptime: os.uptime(),
    disk: disk(),
    load: os.loadavg(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    now: Date.now(),
  };
}

export function startMetrics() {
  const tick = () => sample().catch((e) => console.error('metrics:', e.message));
  tick();
  setInterval(tick, EVERY_MS).unref();
}

export function stopMetrics() {
  ps?.kill();
}
