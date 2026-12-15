#!/usr/bin/env node
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { DEV, WIN, VERSION, DATA_DIR, file } from './paths.js';

const command = process.argv[2] ?? 'help';
/** Windows, started by hand: the launcher asks for the panel to be opened in the browser. */
const openBrowser = process.argv.includes('--open');

// Plain HTTP unless the admin puts a certificate in data/tls (cert.pem and key.pem).
const certPath = file('tls', 'cert.pem');
const keyPath = file('tls', 'key.pem');
const hasCert = () => !DEV && fs.existsSync(certPath) && fs.existsSync(keyPath);

if (command === 'new-code') {
  // Run on the machine (as root or the panel user) when the master password is lost.
  const { newSetupCode } = await import('./auth.js');
  const code = newSetupCode();
  fs.writeFileSync(file('setup-code.txt'), code + '\n', { mode: 0o600 });
  fixOwner(file('setup-code.json'));
  fixOwner(file('setup-code.txt'));
  console.log(`\n  New setup code: ${code}\n  Open the panel and choose "I have a setup code" to set the master account again.\n`);
  process.exit(0);
} else if (command === 'stop-panel') {
  // Clean stop of a running panel (servers get "quit" first), from another terminal.
  await stopRunningPanel();
  process.exit(0);
} else if (command === 'version') {
  console.log(VERSION);
  process.exit(0);
} else if (command !== 'serve') {
  console.log(`sbox-admin ${VERSION}

Usage: sbox-admin <command>
  new-code     print a setup code, to create the master account again (lost password)
  stop-panel   stop the running panel cleanly (servers get "quit" first)
  version      print the version
  serve        run the panel (the service on Linux, sboxAdmin.cmd on Windows)`);
  process.exit(command === 'help' || command === '--help' ? 0 : 1);
}

/** When `new-code` runs as root, give the file back to the owner of the data folder. */
function fixOwner(p) {
  try {
    const st = fs.statSync(DATA_DIR);
    if (process.getuid?.() === 0) fs.chownSync(p, st.uid, st.gid);
  } catch {
    // not on Linux
  }
}

async function panelAddress() {
  const { settings } = await import('./settings.js');
  return { port: Number(process.env.SBOXADMIN_PORT || settings.port), scheme: hasCert() ? 'https' : 'http' };
}

/** A request to the panel of this data folder, on this machine: its status code, or null when nothing answers. */
async function askPanel(method, urlPath, headers, timeout) {
  const { port, scheme } = await panelAddress();
  return new Promise((resolve) => {
    const req = (scheme === 'https' ? https : http).request({ host: '127.0.0.1', port, method, path: urlPath, headers, rejectUnauthorized: false, timeout }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => resolve(null));
    req.end();
  });
}

async function stopRunningPanel() {
  let token;
  try {
    token = fs.readFileSync(file('control-token'), 'utf8').trim();
  } catch {
    console.log('No running panel found.');
    return;
  }
  const status = await askPanel('POST', '/internal/shutdown', { 'x-sboxadmin-control': token }, 150_000);
  console.log(status === 200 ? 'Panel stopped.' : 'The panel is not running.');
}

function openInBrowser(url) {
  spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', windowsHide: true, detached: true }).unref();
}

/** Ends a start that failed. In the launcher's window the message must stay readable: the window closes with the process. */
async function stopWith(message) {
  console.error(message);
  if (openBrowser && process.stdin.isTTY) {
    console.error('\nPress Enter to close this window.');
    await new Promise((resolve) => process.stdin.once('data', resolve));
  }
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

// One panel per data folder: a second one would fight the first over the same servers.
// The recorded process must be alive and answer: a pid file left by a hard stop may name another program by now.
const pidFile = file('panel.pid');
let running = false;
try {
  const other = Number(fs.readFileSync(pidFile, 'utf8'));
  if (other && other !== process.pid) {
    process.kill(other, 0); // throws when no such process
    running = (await askPanel('GET', '/api/session', {}, 2000)) !== null;
  }
} catch {
  // no pid file, or a stale one
}
if (running) {
  if (!openBrowser) await stopWith('A panel is already running on this data folder.');
  const { port, scheme } = await panelAddress();
  console.log('sboxAdmin is already running: opening the panel.');
  openInBrowser(`${scheme}://localhost:${port}`);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  process.exit(0);
}
fs.writeFileSync(pidFile, String(process.pid), { mode: 0o600 });

// Windows: no journal, so the panel keeps its own log next to its data (one file per run, the previous one kept).
if (WIN && !DEV) {
  const logFile = file('panel.log');
  try {
    fs.renameSync(logFile, file('panel.previous.log'));
  } catch {
    // first run
  }
  const out = fs.createWriteStream(logFile, { flags: 'a' });
  for (const level of ['log', 'warn', 'error']) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      orig(...args);
      out.write(`${new Date().toISOString()} ${args.map((a) => (a instanceof Error ? a.stack : String(a))).join(' ')}\n`);
    };
  }
}

// Local control: the command line proves it runs on this machine by reading this file (admins / panel user only).
// Written once listening, so a panel that fails to start never replaces the token of the running one.
const controlToken = crypto.randomBytes(24).toString('hex');

// The panel's modules read their files when loaded: a broken one is reported like any failed start.
const load = (name) => import(name).catch((e) => stopWith(`Cannot start: ${e.message}`));
const auth = await load('./auth.js');
const { handleApi } = await load('./api.js');
const { serveStatic, securityHeaders } = await load('./http.js');
const { settings } = await load('./settings.js');
const { autostartAll, stopAll, killAll, pruneLogs, startBuildCheck } = await load('./servers.js');
const { startMetrics, stopMetrics } = await load('./metrics.js');
const { startScheduler } = await load('./scheduler.js');
const { ensureSteamClientLink } = await load('./steamcmd.js');
const { startUpdates } = await load('./update.js');

function isLocalControl(req) {
  const ip = req.socket.remoteAddress ?? '';
  const given = Buffer.from(String(req.headers['x-sboxadmin-control'] ?? ''));
  const want = Buffer.from(controlToken);
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip) && given.length === want.length && crypto.timingSafeEqual(given, want);
}

function onRequest(req, res) {
  // A request must never take the panel down: every game server would go with it.
  const failed = (e) => {
    console.error('request', req.method, req.url, e);
    if (!res.headersSent) res.writeHead(500).end();
  };
  try {
    securityHeaders(res);
    if (req.url === '/internal/shutdown' && req.method === 'POST') {
      if (!isLocalControl(req)) return void res.writeHead(403).end();
      shutdown('stop-panel').then(() => res.end('ok'));
      return;
    }
    if (req.url.startsWith('/api/')) handleApi(req, res).catch(failed);
    else if (req.method === 'GET') serveStatic(req, res);
    else res.writeHead(405).end();
  } catch (e) {
    failed(e);
  }
}

const server = hasCert() ? https.createServer({ cert: fs.readFileSync(certPath), key: fs.readFileSync(keyPath) }, onRequest) : http.createServer(onRequest);
const scheme = server instanceof https.Server ? 'https' : 'http';
const port = Number(process.env.SBOXADMIN_PORT || settings.port);

server.on('error', (e) => {
  fs.rmSync(pidFile, { force: true });
  stopWith(e.code === 'EADDRINUSE' ? `Port ${port} is already used by another program. Change "port" in ${file('settings.json')}.` : String(e));
});

/** The code that creates the master account, as long as there is none. The installer and the launcher show it. */
function pendingSetupCode() {
  const codeFile = file('setup-code.txt');
  if (!auth.setupRequired()) {
    fs.rmSync(codeFile, { force: true });
    return null;
  }
  if (!auth.setupCodePending()) fs.writeFileSync(codeFile, auth.newSetupCode() + '\n', { mode: 0o600 });
  try {
    return fs.readFileSync(codeFile, 'utf8').trim();
  } catch {
    return null;
  }
}

/** Windows: what the panel's own window shows once it runs. Written to the window only, not to the log. */
function showWelcome(code) {
  const lines = [
    '',
    `  \x1b[1;97;44m s& \x1b[0m\x1b[1m boxAdmin\x1b[0m \x1b[2m${VERSION}\x1b[0m`,
    '',
    `  Panel        \x1b[1;4;36m${scheme}://localhost:${port}\x1b[0m`,
    ...(code ? [`  Setup code   \x1b[1m${code}\x1b[0m`, '', '  Enter the setup code in your browser to create the master account.'] : []),
    '',
    '  Keep this window open: sboxAdmin and its servers run in it.',
    '  To stop them, press Ctrl+C here (or close the window).',
    '',
    `  \x1b[2mFrom another machine: ${scheme}://<address of this PC>:${port}\x1b[0m`,
    '',
  ];
  process.stdout.write(lines.join('\n') + '\n');
}

server.listen(port, async () => {
  fs.writeFileSync(file('control-token'), controlToken + '\n', { mode: 0o600 });
  console.log(`sbox-admin ${VERSION} listening on ${scheme}://0.0.0.0:${port}${DEV ? ' (dev mode)' : ''}`);
  const code = pendingSetupCode();
  if (WIN && !DEV && process.stdout.isTTY) showWelcome(code);
  else if (code) console.log(`\n  Setup code: ${code}\n  Open the panel and enter it to create the master account.\n`);
  else if (auth.setupRequired()) console.log('Setup pending: get a code with `sbox-admin new-code`.');
  if (openBrowser) openInBrowser(`${scheme}://localhost:${port}`);

  // Background work starts only once this panel owns the port.
  try {
    ensureSteamClientLink();
  } catch (e) {
    console.error('steamclient link:', e.message);
  }
  if (WIN && !DEV) await killOrphans();
  startMetrics();
  startScheduler();
  pruneLogs();
  setInterval(pruneLogs, 6 * 3600_000).unref();
  autostartAll();
  startBuildCheck();
  startUpdates((last) => shutdown('update', 45_000, last));
});

/**
 * Windows does not end child processes with their parent: after a hard stop of the panel, its servers keep running,
 * without a console the panel can reach. Kill those (servers whose exe is in a known install folder) before autostart.
 */
async function killOrphans() {
  const { servers } = await import('./servers.js');
  const { execFileSync } = await import('node:child_process');
  const dirs = [...servers.values()].map((s) => s.dir.toLowerCase().replace(/[\\/]+$/, '') + '\\');
  if (!dirs.length) return;
  let list = [];
  try {
    const outText = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='sbox-server.exe'\" | ForEach-Object { '{0}|{1}' -f $_.ProcessId, $_.ExecutablePath }"], { windowsHide: true, encoding: 'utf8' });
    list = outText.split(/\r?\n/).filter(Boolean).map((l) => l.split('|'));
  } catch {
    return;
  }
  for (const [pid, exe] of list) {
    if (exe && dirs.some((d) => exe.toLowerCase().startsWith(d))) {
      console.warn(`Killing orphan server ${exe} (pid ${pid}) left by a previous panel run`);
      try {
        process.kill(Number(pid));
      } catch {
        // already gone
      }
    }
  }
}

let shuttingDown = null;
/** Stops the servers, then the panel. `last` runs right before the process ends: an update puts the new version in place there. */
function shutdown(signal, waitMs = 45_000, last = null) {
  if (shuttingDown) return shuttingDown;
  shuttingDown = (async () => {
    console.log(`${signal}: stopping servers...`);
    server.close();
    await stopAll(waitMs);
    killAll();
    stopMetrics();
    fs.rmSync(file('control-token'), { force: true });
    fs.rmSync(pidFile, { force: true });
    if (last) {
      // The panel's files are about to be replaced: no page may still be reading them.
      server.closeAllConnections();
      last();
    }
    // Let the answer to stop-panel go out first.
    setTimeout(() => process.exit(0), 300);
  })();
  return shuttingDown;
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
// A closed console window: Windows ends the process a few seconds later, too soon for the usual wait.
if (WIN) process.on('SIGHUP', () => shutdown('window closed', 3000));
