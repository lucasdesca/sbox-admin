import { execFileSync } from 'node:child_process';

// Windows registry values of the account the panel runs as, through reg.exe.

/** The text of a value, or null when the key or the value does not exist. */
export function readValue(key, name) {
  try {
    const out = execFileSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.match(/REG_SZ\s+(.+)/)?.[1].trim() ?? null;
  } catch {
    return null;
  }
}

export function writeValue(key, name, text) {
  execFileSync('reg', ['add', key, '/v', name, '/t', 'REG_SZ', '/d', text, '/f'], { windowsHide: true, stdio: 'ignore' });
}

export function deleteValue(key, name) {
  if (readValue(key, name) === null) return;
  execFileSync('reg', ['delete', key, '/v', name, '/f'], { windowsHide: true, stdio: 'ignore' });
}
