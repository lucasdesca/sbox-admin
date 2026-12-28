import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { DEV, WIN, VERSION, file } from './paths.js';
import { servers } from './servers.js';
import { events } from './events.js';
import { audit } from './audit.js';
import { readJson, writeJson } from './store.js';
import * as windows from './update-windows.js';

// The panel's own updates: it looks for a newer release, tells the users who may change panel settings,
// and installs it when one of them asks.

/** Where the latest release is described, in the format of GitHub's API. Another address serves the releases of a fork. */
const RELEASES = process.env.SBOXADMIN_RELEASES || 'https://api.github.com/repos/lucasdesca/sbox-admin/releases/latest';
/** GitHub answers 60 requests an hour per address, shared by every panel behind it. */
const CHECK_MS = 5 * 60_000;
/** Linux: the root service the installer sets up, which downloads and runs the latest installer. */
const UPDATE_UNIT = 'sbox-admin-update.service';
/** Windows: why the last update was not put in place, kept for the panel that starts after it. */
const FAILURE_FILE = file('update-failed.txt');
/** The version that ran last, and the one before when the panel was updated: users are told about the update for a week. */
const VERSION_FILE = file('version.json');
const UPDATED_SHOWN_MS = 7 * 86_400_000;

/**
 * How this panel can replace itself: 'service' on Linux when the installer set it up, 'zip' on Windows when it runs
 * from an unpacked release, 'acted' in dev mode (nothing is touched), null for a copy someone runs by hand.
 */
const method = DEV ? 'acted' : WIN ? (windows.unpackedRelease() ? 'zip' : null) : fs.existsSync(`/etc/systemd/system/${UPDATE_UNIT}`) ? 'service' : null;

let current = VERSION;
let latest = null; // { version, url, publishedAt, assets: { name: download address } }
let checkedAt = null;
let progress = null; // { step: downloading | installing | restarting, percent } while an update runs
let error = null;
let updated = null; // { from, at }: this version replaced `from` at `at`
/** Set by the entry point: stops the servers and the panel, running `last` right before the process ends. */
let stopPanel = null;

const numbers = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number) ?? null;

function newer(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  if (!x || !y) return false;
  const at = x.findIndex((n, i) => n !== y[i]);
  return at !== -1 && x[at] > y[at];
}

/** The version that runs. Dev mode acts updates out, and this changes with them. */
export const runningVersion = () => current;

export function updateState() {
  return {
    current,
    latest: latest && { version: latest.version, url: latest.url, publishedAt: latest.publishedAt },
    available: !!latest && newer(latest.version, current),
    canInstall: method !== null,
    checkedAt,
    progress,
    error,
    updated: updated && Date.now() - updated.at < UPDATED_SHOWN_MS ? updated : null,
  };
}

/** Records the version that runs; a newer one than last time means the panel was updated. */
function noteVersion() {
  try {
    const last = readJson(VERSION_FILE, null);
    if (last?.version !== current) {
      const next = last && newer(current, last.version) ? { version: current, from: last.version, at: Date.now() } : { version: current };
      writeJson(VERSION_FILE, next);
      updated = next.from ? { from: next.from, at: next.at } : null;
    } else updated = last.from ? { from: last.from, at: last.at } : null;
  } catch (e) {
    console.error('version file:', e.message);
  }
}

const publish = () => events.broadcast('update', updateState(), (c) => !!c.meta.can?.('panel.settings'));

function step(name, percent = null) {
  const rounded = percent === null ? null : Math.floor(percent);
  if (progress?.step === name && progress.percent === rounded) return;
  progress = { step: name, percent: rounded };
  publish();
}

/** Asks for the latest release. No release published yet is an answer, not an error. */
export async function checkForUpdate() {
  const res = await fetch(RELEASES, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'sbox-admin' }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 404) latest = null;
  else if (!res.ok) throw new Error(`The release list answered ${res.status}`);
  else {
    const release = await res.json();
    const version = String(release.tag_name ?? '').replace(/^v/, '');
    if (!numbers(version)) throw new Error('The latest release has no version number');
    latest = {
      version,
      // Shown as a link: only a web address is kept.
      url: /^https?:\/\//.test(release.html_url) ? release.html_url : null,
      publishedAt: release.published_at ?? null,
      assets: Object.fromEntries((release.assets ?? []).map((a) => [a.name, a.browser_download_url])),
    };
  }
  checkedAt = Date.now();
  publish();
  return updateState();
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Linux: the installer allows the panel's user exactly this command (sudoers). It ends when the root service has ended.
 * A release that installs restarts the panel on the way, so getting an answer here means it did not.
 */
async function viaService() {
  step('installing');
  await new Promise((resolve, reject) => {
    execFile('sudo', ['-n', '/usr/bin/systemctl', 'start', UPDATE_UNIT], (e) => reject(new Error(e ? `The update failed. Details: journalctl -u ${UPDATE_UNIT}` : 'The update ended without restarting the panel')));
  });
}

async function viaZip(release) {
  const staged = await windows.stage(release, step);
  step('restarting');
  await stopPanel(() => {
    try {
      windows.swap(staged);
    } catch (e) {
      console.error('update:', e);
      fs.writeFileSync(FAILURE_FILE, `The update to ${release.version} could not replace the panel's files: ${e.message}\n`);
    }
    windows.relaunch();
  });
}

async function acted(release) {
  for (let percent = 0; percent <= 100; percent += 10) {
    step('downloading', percent);
    await sleep(200);
  }
  step('installing');
  await sleep(1500);
  step('restarting');
  await sleep(2500);
  current = release.version;
  progress = null;
  noteVersion();
  publish();
}

/** Starts installing the latest release. Throws when it cannot start; a failure later ends up in the state's `error`. */
export function installUpdate(actor) {
  if (progress) throw new Error('An update is already running');
  if (!updateState().available) throw new Error('No newer version to install');
  if (!method) throw new Error('This copy was not set up by the installer: update it by hand');
  if ([...servers.values()].some((s) => s.state === 'updating')) throw new Error('A server is being installed or updated: wait for it to finish');
  audit(actor, 'panel.update', `${current} to ${latest.version}`);
  error = null;
  const run = { service: viaService, zip: viaZip, acted }[method];
  run(latest).catch((e) => {
    console.error('update:', e);
    progress = null;
    error = e.message;
    publish();
  });
}

/** Called once the panel listens. `stop(last)` is the entry point's clean stop. */
export function startUpdates(stop) {
  stopPanel = stop;
  noteVersion();
  if (method === 'zip') windows.cleanUp();
  try {
    error = fs.readFileSync(FAILURE_FILE, 'utf8').trim();
    fs.rmSync(FAILURE_FILE);
  } catch {
    // the last update went through, or there was none
  }
  // The same failure is logged once, not at every check.
  let failure = null;
  const check = async () => {
    try {
      await checkForUpdate();
      failure = null;
    } catch (e) {
      if (e.message !== failure) console.error('update check:', e.message);
      failure = e.message;
    }
  };
  setTimeout(check, 15_000).unref();
  setInterval(check, CHECK_MS).unref();
}
