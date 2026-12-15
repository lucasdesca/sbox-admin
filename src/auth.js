import crypto from 'node:crypto';
import fs from 'node:fs';
import { file } from './paths.js';
import { readJson, writeJson } from './store.js';

/** Every permission a panel user can hold. The master holds all of them and cannot lose them. */
export const PERMISSIONS = {
  'console.view': 'See server consoles and logs',
  'console.write': 'Send console commands',
  'control.server': 'Start, stop, restart, update servers',
  'settings.edit': 'Edit server launch settings and schedules',
  'files.edit': 'Edit workshop.json and users.json',
  'servers.manage': 'Create and delete servers',
  'panel.settings': 'Edit panel settings, reboot the machine, update the panel',
  'users.manage': 'Create and edit panel users',
};

const USERS_FILE = file('users.json');
const SESSIONS_FILE = file('sessions.json');
const SETUP_FILE = file('setup-code.json');
const SESSION_DAYS = 14;

let users = readJson(USERS_FILE, []);
let sessions = readJson(SESSIONS_FILE, {}); // sha256(token) -> { username, expires }

const saveUsers = () => writeJson(USERS_FILE, users);
const saveSessions = () => writeJson(SESSIONS_FILE, sessions);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

// ---- passwords ----

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function checkPassword(password, stored) {
  const [kind, salt, hash] = String(stored).split('$');
  if (kind !== 'scrypt') return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(expected, actual);
}

export function validateCredentials(username, password) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username))
    return 'Username: 3 to 32 characters, letters, digits, _ . -';
  if (typeof password !== 'string' || password.length < 10 || password.length > 200)
    return 'Password: at least 10 characters';
  return null;
}

// ---- setup code (first run, or master reset from the command line) ----

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Creates a new one-time code, stores only its hash, returns it to be printed. */
export function newSetupCode() {
  let code = '';
  const bytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  code = `${code.slice(0, 4)}-${code.slice(4)}`;
  writeJson(SETUP_FILE, { hash: sha256(code), createdAt: new Date().toISOString() });
  return code;
}

/** A typed code in the shape codes are made in: without its dash, in lower case or with spaces, it is the same code. */
function asTyped(code) {
  const letters = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `${letters.slice(0, 4)}-${letters.slice(4)}`;
}

/** Read from disk each time, so `sbox-admin new-code` works while the panel runs. */
function setupCodeHash() {
  return readJson(SETUP_FILE, null)?.hash ?? null;
}

export const setupRequired = () => users.length === 0;
export const setupCodePending = () => setupCodeHash() !== null;

/** First run creates the master; with a master already there, a fresh code resets its name and password. */
export function completeSetup(code, username, password) {
  const hash = setupCodeHash();
  const given = sha256(asTyped(code));
  if (!hash || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(given))) return { error: 'Invalid code' };
  const invalid = validateCredentials(username, password);
  if (invalid) return { error: invalid };

  const master = users.find((u) => u.role === 'master');
  if (master) {
    if (users.some((u) => u !== master && u.username.toLowerCase() === username.toLowerCase()))
      return { error: 'Username already used' };
    master.username = username;
    master.passwordHash = hashPassword(password);
    // A reset logs everyone out.
    sessions = {};
    saveSessions();
  } else {
    users.push({ username, passwordHash: hashPassword(password), role: 'master', permissions: [], createdAt: new Date().toISOString() });
  }
  saveUsers();
  fs.rmSync(SETUP_FILE, { force: true });
  fs.rmSync(file('setup-code.txt'), { force: true });
  return { ok: true };
}

// ---- login rate limit (per IP) ----

const failures = new Map(); // ip -> { count, lockedUntil }

export function loginBlocked(ip) {
  const f = failures.get(ip);
  return f && f.lockedUntil > Date.now() ? Math.ceil((f.lockedUntil - Date.now()) / 1000) : 0;
}

export function recordFailure(ip) {
  const f = failures.get(ip) ?? { count: 0, lockedUntil: 0 };
  f.count++;
  // 5 tries free, then 1 min, doubling up to 1 h.
  if (f.count >= 5) f.lockedUntil = Date.now() + Math.min(60_000 * 2 ** (f.count - 5), 3_600_000);
  failures.set(ip, f);
}

export const clearFailures = (ip) => failures.delete(ip);

// ---- sessions ----

// Checked against when the username is unknown, so both cases cost one scrypt run.
const DUMMY_HASH = hashPassword(crypto.randomBytes(12).toString('hex'));

export function login(username, password) {
  const user = users.find((u) => u.username.toLowerCase() === String(username ?? '').toLowerCase());
  // Hash anyway so timing does not reveal which usernames exist.
  const ok = checkPassword(String(password ?? ''), user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  sessions[sha256(token)] = { username: user.username, expires: Date.now() + SESSION_DAYS * 86_400_000 };
  pruneSessions();
  saveSessions();
  return token;
}

export function logout(token) {
  if (!token) return;
  delete sessions[sha256(token)];
  saveSessions();
}

export function userFromToken(token) {
  if (!token) return null;
  const s = sessions[sha256(token)];
  if (!s || s.expires < Date.now()) return null;
  return users.find((u) => u.username === s.username) ?? null;
}

function pruneSessions() {
  const now = Date.now();
  for (const [k, s] of Object.entries(sessions)) if (s.expires < now) delete sessions[k];
}

// ---- users ----

export const can = (user, perm) => !!user && (user.role === 'master' || user.permissions.includes(perm));

export const publicUser = (u) => ({
  username: u.username,
  role: u.role,
  permissions: u.role === 'master' ? Object.keys(PERMISSIONS) : u.permissions,
  createdAt: u.createdAt,
});

export const listUsers = () => users.map(publicUser);

const cleanPermissions = (list) => (Array.isArray(list) ? list.filter((p) => p in PERMISSIONS) : []);

export function createUser(username, password, permissions) {
  const invalid = validateCredentials(username, password);
  if (invalid) return { error: invalid };
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) return { error: 'Username already used' };
  users.push({ username, passwordHash: hashPassword(password), role: 'admin', permissions: cleanPermissions(permissions), createdAt: new Date().toISOString() });
  saveUsers();
  return { ok: true };
}

export function updateUser(username, { password, permissions }) {
  const user = users.find((u) => u.username === username);
  if (!user) return { error: 'Unknown user' };
  if (password !== undefined && password !== '') {
    const invalid = validateCredentials(user.username, password);
    if (invalid) return { error: invalid };
    user.passwordHash = hashPassword(password);
    dropSessionsOf(user.username);
  }
  if (permissions !== undefined && user.role !== 'master') user.permissions = cleanPermissions(permissions);
  saveUsers();
  return { ok: true };
}

export function changeOwnPassword(user, current, next) {
  if (!checkPassword(String(current ?? ''), user.passwordHash)) return { error: 'Current password is wrong' };
  const invalid = validateCredentials(user.username, next);
  if (invalid) return { error: invalid };
  user.passwordHash = hashPassword(next);
  saveUsers();
  return { ok: true };
}

export function deleteUser(username) {
  const user = users.find((u) => u.username === username);
  if (!user) return { error: 'Unknown user' };
  if (user.role === 'master') return { error: 'The master cannot be deleted' };
  users = users.filter((u) => u !== user);
  dropSessionsOf(username);
  saveUsers();
  return { ok: true };
}

function dropSessionsOf(username) {
  for (const [k, s] of Object.entries(sessions)) if (s.username === username) delete sessions[k];
  saveSessions();
}
