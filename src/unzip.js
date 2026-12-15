import path from 'node:path';
import { execFile } from 'node:child_process';

/** Unpacks a zip into a folder with the tar.exe that ships with Windows 10 and later. */
export function unzip(zip, dir) {
  const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  return new Promise((resolve, reject) => {
    execFile(tar, ['-xf', zip, '-C', dir], { windowsHide: true }, (error) => (error ? reject(new Error(`cannot unpack ${path.basename(zip)}: ${error.message}`)) : resolve()));
  });
}
