import path from 'node:path';
import { DEV, WIN, APP_DIR } from './paths.js';
import { readValue, writeValue, deleteValue } from './registry.js';

// Windows: the panel can start when its user logs in, through a value in that user's Run key.
// It needs no administrator rights, and nothing runs before someone logs in.

export const START_WITH_WINDOWS = WIN;

const RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const NAME = 'sboxAdmin';
/** The same window as a start by hand, minimized, and without opening the browser. */
const commandLine = () => `cmd.exe /c start "sboxAdmin" /min "${process.execPath}" "${path.join(APP_DIR, 'src', 'main.js')}" serve`;

let devState = false; // dev mode never writes to the registry

/** True when this panel (this folder) is the one started at login. */
export const startsWithWindows = () => (DEV ? devState : readValue(RUN_KEY, NAME) === commandLine());

export function setStartWithWindows(enabled) {
  if (DEV) devState = enabled;
  else if (enabled) writeValue(RUN_KEY, NAME, commandLine());
  else deleteValue(RUN_KEY, NAME);
}
