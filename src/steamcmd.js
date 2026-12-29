import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DEV, WIN, STEAMCMD_DIR, SBOX_APP_ID, SERVER_BIN } from './paths.js';
import { readValue, writeValue } from './registry.js';
import { unzip } from './unzip.js';

const STEAMCMD = path.join(STEAMCMD_DIR, WIN ? 'steamcmd.exe' : 'steamcmd.sh');

// steamcmd keeps one lock per Steam folder: runs go one after the other.
let queue = Promise.resolve();
let installs = 0;

const ATTEMPTS = 3;

/** Linux: the installer unpacks steamcmd. Windows: the panel gets it itself, so it is never missing. */
export const steamcmdReady = () => DEV || WIN || fs.existsSync(STEAMCMD);

/**
 * Installs or updates the s&box server into `dir` (app 1892930, anonymous login).
 * onLine(text) gets every output line, onStep({ step, percent, done, total, attempt, attempts }) what is being done:
 * percent, done and total (bytes) are null when steamcmd does not tell. Resolves when Steam reports
 * success, rejects otherwise. Retries twice: steamcmd often fails its first run right after updating itself.
 */
export function updateServer(dir, { branch, validate = false, signal, onLine, onStep }) {
  const report = (attempt) => (step) => onStep?.({ percent: null, done: null, total: null, ...step, attempt, attempts: ATTEMPTS });
  report(1)({ step: installs ? 'Waiting for another update to finish' : 'Starting steamcmd' });
  installs++;
  const run = queue
    .then(() =>
      withRetries((attempt) => {
        const opts = { dir, branch, validate, signal, onLine, onStep: report(attempt) };
        return DEV ? fakeUpdate(opts) : runOnce(opts);
      }, { signal, onLine }),
    )
    .finally(() => installs--);
  queue = run.catch(() => {});
  return run;
}

async function withRetries(fn, { signal, onLine }) {
  let lastError;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    if (signal?.aborted) throw new Error('update cancelled');
    try {
      await fn(attempt);
      return;
    } catch (err) {
      lastError = err;
      onLine?.(`[sbox-admin] steamcmd attempt ${attempt} failed: ${err.message}`);
    }
  }
  throw lastError;
}

// steamcmd prints progress every few seconds; this long without a line means it hangs.
const SILENCE_MS = 15 * 60_000;

/** Windows: Valve's steamcmd is one small zip. */
async function fetchSteamcmd({ signal, onLine, onStep }) {
  onLine?.('[sbox-admin] getting steamcmd from Valve');
  onStep({ step: 'Downloading steamcmd' });
  const res = await fetch('https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip', { signal });
  if (!res.ok) throw new Error(`steamcmd download failed (HTTP ${res.status})`);
  const total = Number(res.headers.get('content-length')) || null;
  const chunks = [];
  let done = 0;
  for await (const chunk of res.body) {
    chunks.push(chunk);
    done += chunk.length;
    onStep({ step: 'Downloading steamcmd', percent: total && Math.min(100, (done / total) * 100), done, total });
  }
  fs.mkdirSync(STEAMCMD_DIR, { recursive: true });
  const zip = path.join(STEAMCMD_DIR, 'steamcmd.zip');
  fs.writeFileSync(zip, Buffer.concat(chunks));
  onStep({ step: 'Unpacking steamcmd' });
  try {
    await unzip(zip, STEAMCMD_DIR);
  } finally {
    fs.rmSync(zip, { force: true });
  }
  if (!fs.existsSync(STEAMCMD)) throw new Error('steamcmd.exe is missing from the download');
}

/** What steamcmd's own phases mean, in the words shown to the user. */
const PHASES = {
  reconfiguring: 'Preparing the download',
  preallocating: 'Making room on the disk',
  downloading: 'Downloading the s&box server',
  'verifying install': 'Checking the installed files',
  'verifying update': 'Checking the downloaded files',
  committing: 'Installing the files',
  validating: 'Checking every file',
};

/** The step a line of steamcmd output reveals, or null when it says nothing new. */
export function stepOf(line) {
  // steamcmd updating itself: "[ 42%] Downloading update (1,024 of 2,048 KB)..." or "[----] Verifying installation..."
  const self = line.match(/^\[\s*(\d+)%\]|^\[----\]/);
  if (self) return { step: 'Updating steamcmd', percent: self[1] ? Number(self[1]) : null };
  if (/^(Logging in|Connecting anonymously|Waiting for (user info|client config))/i.test(line)) return { step: 'Signing in to Steam' };
  const app = line.match(/Update state \(0x[0-9a-f]+\) ([a-z ]+), progress: ([\d.]+)(?: \((\d+) \/ (\d+)\))?/i);
  if (app) {
    const phase = app[1].trim().toLowerCase();
    const total = app[4] ? Number(app[4]) : null;
    return {
      step: PHASES[phase] ?? phase[0].toUpperCase() + phase.slice(1),
      percent: Number(app[2]),
      done: total ? Number(app[3]) : null,
      total: total || null,
    };
  }
  return null;
}

async function runOnce({ dir, branch, validate, signal, onLine, onStep }) {
  if (!fs.existsSync(STEAMCMD)) {
    if (!WIN) throw new Error(`steamcmd not found at ${STEAMCMD} (run the installer again)`);
    await fetchSteamcmd({ signal, onLine, onStep });
  }
  onStep({ step: 'Starting steamcmd' });
  fs.mkdirSync(dir, { recursive: true });
  const args = ['+force_install_dir', dir, '+login', 'anonymous', '+app_update', SBOX_APP_ID];
  if (branch) args.push('-beta', branch);
  if (validate) args.push('validate');
  args.push('+quit');

  return new Promise((resolve, reject) => {
    const child = spawn(STEAMCMD, args, { cwd: STEAMCMD_DIR, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let success = false;
    let stale = false;
    let rest = '';
    let why = null;
    const end = (reason) => {
      why = reason;
      child.kill('SIGKILL');
    };
    let silence = setTimeout(() => end('no output for 15 minutes'), SILENCE_MS);
    const onAbort = () => end('cancelled');
    signal?.addEventListener('abort', onAbort, { once: true });
    const onData = (chunk) => {
      clearTimeout(silence);
      silence = setTimeout(() => end('no output for 15 minutes'), SILENCE_MS);
      const parts = (rest + chunk.toString()).split(/\r?\n|\r/);
      rest = parts.pop();
      for (const raw of parts) {
        const line = raw.trim();
        if (!line) continue;
        onLine?.(line);
        const step = stepOf(line);
        if (step) onStep(step);
        if (/Success! App '\d+' fully installed/.test(line)) success = true;
        if (/state is 0x6 after update job/.test(line)) stale = true;
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', reject);
    child.on('close', (code) => {
      signal?.removeEventListener('abort', onAbort);
      if (rest.trim()) onData('\n');
      clearTimeout(silence);
      if (why) reject(new Error(`steamcmd stopped: ${why}`));
      else if (success) {
        finishInstall(dir);
        resolve();
      } else {
        if (stale) forgetInstall(dir, onLine);
        reject(new Error(`steamcmd exited with code ${code} without success`));
      }
    });
  });
}

/**
 * State 0x6: Steam no longer serves the description of the build it recorded here, too old, and gives the update up.
 * Without that record the next attempt compares the files with the current build and gets what differs.
 */
function forgetInstall(dir, onLine) {
  fs.rmSync(path.join(dir, MANIFEST), { force: true });
  onLine?.('[sbox-admin] Steam cannot update from the installed build: every file is checked instead');
}

function finishInstall(dir) {
  // The Linux server is a native executable named `sbox-server`; Steam may drop the exec bit.
  const bin = path.join(dir, SERVER_BIN);
  if (!WIN && fs.existsSync(bin)) fs.chmodSync(bin, 0o755);
  ensureSteamClientLink();
}

const STEAM_KEY = 'HKCU\\SOFTWARE\\Valve\\Steam\\ActiveProcess';

/**
 * Windows: the server finds the Steam client libraries through the registry of the account it runs as.
 * A value that already points to an existing file (a Steam client installed for that account) is left alone.
 */
function registerSteamClient() {
  for (const [name, dll] of [['SteamClientDll64', 'steamclient64.dll'], ['SteamClientDll', 'steamclient.dll']]) {
    const target = path.join(STEAMCMD_DIR, dll);
    if (!fs.existsSync(target)) continue;
    const current = readValue(STEAM_KEY, name);
    if (current && fs.existsSync(current)) continue;
    writeValue(STEAM_KEY, name, target);
  }
}

/**
 * The server does not ship the Steam client libraries: steamcmd's are used.
 * Linux loads them from ~/.steam/sdk64/steamclient.so, Windows from a path in the registry.
 */
export function ensureSteamClientLink() {
  if (DEV) return;
  if (WIN) return registerSteamClient();
  const target = path.join(STEAMCMD_DIR, 'linux64', 'steamclient.so');
  const linkDir = path.join(os.homedir(), '.steam', 'sdk64');
  const link = path.join(linkDir, 'steamclient.so');
  if (!fs.existsSync(target)) return;
  try {
    if (fs.realpathSync(link) === fs.realpathSync(target)) return;
  } catch {
    // missing or broken link
  }
  fs.mkdirSync(linkDir, { recursive: true });
  fs.rmSync(link, { force: true });
  fs.symlinkSync(target, link);
}

async function fakeUpdate({ dir, signal, onLine, onStep }) {
  fs.mkdirSync(dir, { recursive: true });
  onLine?.('[dev] fake steamcmd update');
  const total = Math.round(9.6 * 1024 ** 3);
  const lines = [
    '[  0%] Checking for available updates...',
    '[ 40%] Downloading update (16,384 of 40,960 KB)...',
    '[100%] Download Complete.',
    '[----] Verifying installation...',
    'Connecting anonymously to Steam Public...OK',
    'Waiting for user info...OK',
    ...[0, 20, 40, 60, 80, 100].map((p) => `Update state (0x61) downloading, progress: ${p.toFixed(2)} (${Math.round((total * p) / 100)} / ${total})`),
    'Update state (0x101) committing, progress: 50.00 (100 / 200)',
  ];
  for (const line of lines) {
    if (signal?.aborted) throw new Error('steamcmd stopped: cancelled');
    onLine?.(line);
    const step = stepOf(line);
    if (step) onStep(step);
    await new Promise((r) => setTimeout(r, 400));
  }
  fs.writeFileSync(path.join(dir, SERVER_BIN), '# dev placeholder\n');
  fs.mkdirSync(path.join(dir, 'steamapps'), { recursive: true });
  fs.writeFileSync(path.join(dir, MANIFEST), `"AppState"\n{\n\t"appid"\t\t"${SBOX_APP_ID}"\n\t"buildid"\t\t"${devBuild()}"\n}\n`);
  onLine?.("Success! App '1892930' fully installed.");
}

// ---- builds ----

/** Where steamcmd records what it installed in a folder. */
const MANIFEST = path.join('steamapps', `appmanifest_${SBOX_APP_ID}.acf`);

/** The build id of the server installed in a folder, or null when there is none. */
export function installedBuild(dir) {
  try {
    return fs.readFileSync(path.join(dir, MANIFEST), 'utf8').match(/"buildid"\s+"(\d+)"/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Build ids Steam offers for the s&box server, by branch. Empty until Steam has answered once. */
let builds = {};

/** The build an install on `branch` should have ('' is Steam's default branch), or null when not known. */
export const latestBuild = (branch) => builds[branch || 'public'] ?? null;

/** Asks Steam which builds are out. Queued with the installs: steamcmd runs one at a time. */
export function refreshBuilds() {
  const run = queue.then(async () => {
    if (DEV) builds = { public: devBuild() };
    else if (fs.existsSync(STEAMCMD)) builds = readBranches(await appInfo());
  });
  queue = run.catch(() => {});
  return run;
}

/** Dev mode acts Steam out: a new build comes out every ten minutes. */
const devBuild = () => String(27_000_000 + Math.floor(Date.now() / 600_000));

/** steamcmd's description of the s&box server app, as it prints it. */
function appInfo() {
  return new Promise((resolve, reject) => {
    const args = ['+login', 'anonymous', '+app_info_update', '1', '+app_info_print', SBOX_APP_ID, '+quit'];
    const child = spawn(STEAMCMD, args, { cwd: STEAMCMD_DIR, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    let text = '';
    child.stdout.on('data', (chunk) => (text += chunk));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(text);
    });
  });
}

/** The "branches" block of that description: one { "buildid" "…" } block per branch name. */
function readBranches(text) {
  const block = text.match(/"branches"\s*\{((?:\s*"[^"]*"\s*\{[^{}]*\})+)\s*\}/)?.[1];
  if (!block) throw new Error('steamcmd did not list the builds');
  const found = {};
  for (const [, name, body] of block.matchAll(/"([^"]*)"\s*\{([^{}]*)\}/g)) {
    const id = body.match(/"buildid"\s+"(\d+)"/)?.[1];
    if (id) found[name] = id;
  }
  return found;
}
