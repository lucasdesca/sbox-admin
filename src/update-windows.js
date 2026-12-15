import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { APP_DIR } from './paths.js';
import { unzip } from './unzip.js';

// Windows: the panel replaces itself from the release zip, in the folder that zip was unpacked in.

/** That folder: app/ and node/ side by side. */
const ROOT = path.dirname(APP_DIR);
const NODE_EXE = path.join(ROOT, 'node', 'node.exe');
const STAGING = path.join(ROOT, 'update');
const OLD_APP = path.join(ROOT, 'app.old');
const OLD_NODE = NODE_EXE + '.old';
const ZIP = 'sbox-admin-windows.zip';

/** True when this panel runs from an unpacked release, not from a copy of the source. */
export const unpackedRelease = () => path.basename(APP_DIR).toLowerCase() === 'app' && process.execPath.toLowerCase() === NODE_EXE.toLowerCase();

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15 * 60_000) });
  if (!res.ok) throw new Error(`${path.basename(new URL(url).pathname)}: the download answered ${res.status}`);
  return res;
}

/**
 * Downloads a release next to the running one, checks it against the release's checksums and unpacks it.
 * onStep('downloading', percent), then onStep('installing'). Resolves to the unpacked folder. The running panel is not touched.
 */
export async function stage(release, onStep) {
  if (!release.assets[ZIP] || !release.assets.SHA256SUMS) throw new Error(`Release ${release.version} has no Windows download`);
  const sums = await (await download(release.assets.SHA256SUMS)).text();
  const want = sums.split('\n').map((line) => line.trim().split(/\s+/)).find(([, name]) => name === ZIP)?.[0];
  if (!want) throw new Error('The release does not give the checksum of its Windows download');

  fs.rmSync(STAGING, { recursive: true, force: true });
  fs.mkdirSync(STAGING, { recursive: true });
  const zip = path.join(STAGING, ZIP);
  const res = await download(release.assets[ZIP]);
  const total = Number(res.headers.get('content-length')) || 0;
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(zip);
  let done = 0;
  for await (const chunk of res.body) {
    hash.update(chunk);
    if (!out.write(chunk)) await once(out, 'drain');
    done += chunk.length;
    if (total) onStep('downloading', (done / total) * 100);
  }
  out.end();
  await once(out, 'finish');
  if (hash.digest('hex') !== want) throw new Error('The download does not match its checksum');

  onStep('installing');
  await unzip(zip, STAGING);
  fs.rmSync(zip);
  const staged = path.join(STAGING, 'sboxAdmin');
  const version = JSON.parse(fs.readFileSync(path.join(staged, 'app', 'package.json'), 'utf8')).version;
  if (version !== release.version || !fs.existsSync(path.join(staged, 'node', 'node.exe'))) throw new Error('The download is not the release it says it is');
  return staged;
}

/** A rename that waits out a file still held for a moment (a virus scanner reading what was just unpacked). */
function rename(from, to) {
  for (let attempt = 1; ; attempt++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (attempt === 10 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
}

const sameFile = (a, b) => fs.statSync(a).size === fs.statSync(b).size && fs.readFileSync(a).equals(fs.readFileSync(b));

/**
 * Puts a staged release in place of the running one. Call it once the servers are stopped, right before leaving.
 * When the panel's folder cannot be replaced, the running version is left as it was and the error is thrown.
 */
export function swap(staged) {
  const app = path.join(ROOT, 'app');
  fs.rmSync(OLD_APP, { recursive: true, force: true });
  rename(app, OLD_APP);
  try {
    rename(path.join(staged, 'app'), app);
  } catch (e) {
    rename(OLD_APP, app);
    throw e;
  }
  // Windows lets a running program be renamed, not replaced: the old node.exe is deleted by the next start.
  const nextNode = path.join(staged, 'node', 'node.exe');
  if (!sameFile(NODE_EXE, nextNode)) {
    fs.rmSync(OLD_NODE, { force: true });
    rename(NODE_EXE, OLD_NODE);
    fs.copyFileSync(nextNode, NODE_EXE);
  }
  fs.copyFileSync(path.join(staged, 'node', 'LICENSE'), path.join(ROOT, 'node', 'LICENSE'));
  for (const name of ['sboxAdmin.cmd', 'README.txt']) fs.copyFileSync(path.join(staged, name), path.join(ROOT, name));
}

/** Starts the panel that is now in place, in a window of its own like the launcher does. */
export function relaunch() {
  const command = `/c start "sboxAdmin" "${NODE_EXE}" "${path.join(ROOT, 'app', 'src', 'main.js')}" serve`;
  spawn('cmd.exe', [command], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true }).unref();
}

/** Removes what an update leaves behind: the previous version, and a download that was not installed. */
export function cleanUp() {
  for (const leftover of [OLD_APP, OLD_NODE, STAGING]) {
    try {
      fs.rmSync(leftover, { recursive: true, force: true, maxRetries: 3 });
    } catch (e) {
      console.error('update leftovers:', e.message);
    }
  }
}
