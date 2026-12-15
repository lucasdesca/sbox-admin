import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.env;

/** Dev mode: plain HTTP, a fake s&box server, no steamcmd. Used to work on the panel on any OS. */
export const DEV = env.SBOXADMIN_DEV === '1';

export const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The built web panel (`npm run build` in web/). */
export const WEB_DIR = path.join(APP_DIR, 'web', 'dist');

/** Windows and Linux today; macOS once s&box ships a macOS server. */
export const WIN = process.platform === 'win32';
/** Windows: the folder the release was unpacked in. It holds app/ and node/, then data/, servers/ and steamcmd/. */
const WIN_ROOT = env.SBOXADMIN_ROOT || path.dirname(APP_DIR);

/** Panel state: settings, panel users, sessions, server definitions, console logs, activity. */
export const DATA_DIR = path.resolve(env.SBOXADMIN_DATA || (DEV ? path.join(APP_DIR, '.dev-data') : WIN ? path.join(WIN_ROOT, 'data') : '/var/lib/sbox-admin'));
/** Default parent folder of server installs (a server may point anywhere else). */
export const SERVERS_ROOT = path.resolve(env.SBOXADMIN_SERVERS_ROOT || (DEV ? path.join(DATA_DIR, 'servers') : WIN ? path.join(WIN_ROOT, 'servers') : '/home/sbox/servers'));
/** Valve's steamcmd: unpacked by the installer on Linux, fetched by the panel on Windows. */
export const STEAMCMD_DIR = path.resolve(env.SBOXADMIN_STEAMCMD || (WIN ? path.join(WIN_ROOT, 'steamcmd') : '/home/sbox/steamcmd'));

/** The dedicated server executable in an install folder (native on Linux, no .sh). */
export const SERVER_BIN = WIN ? 'sbox-server.exe' : 'sbox-server';

export const SBOX_APP_ID = '1892930';
/** Single source: package.json (the release workflow checks it against the tag). */
export const VERSION = JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version;

export const file = (...parts) => path.join(DATA_DIR, ...parts);
