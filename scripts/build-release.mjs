// Builds what a release ships, from the panel (src, templates, the built web UI, package.json):
// - dist/install.sh: the Linux installer, with the panel packed inside, so one file piped from curl is enough.
// - dist/sbox-admin-windows.zip: a folder to unpack and run, with the panel, Node.js and a launcher.
// - dist/SHA256SUMS: the checksums of both, which a panel checks before it installs an update.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
/** The Node.js line both platforms run the panel with. */
const NODE_MAJOR = 24;
const panelPaths = ['package.json', 'LICENSE', 'src', 'templates', 'web/dist'];

if (!fs.existsSync(path.join(root, 'web', 'dist', 'index.html'))) {
  console.error('web/dist is missing: build the web UI first (npm run build does both).');
  process.exit(1);
}
fs.mkdirSync(dist, { recursive: true });

const sums = [];
/** Writes one of the files a release ships and records its checksum. */
function ship(name, data, mode) {
  fs.writeFileSync(path.join(dist, name), data, { mode });
  sums.push(`${crypto.createHash('sha256').update(data).digest('hex')}  ${name}`);
  console.log(`dist/${name}: ${(Buffer.byteLength(data) / 1024 / 1024).toFixed(1)} MB, version ${version}`);
}
const text = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8').replace(/\r\n/g, '\n');

// ---- Linux: bash installer with the panel inside, LF line endings.

function buildLinuxInstaller() {
  const tar = spawnSync('tar', ['-czf', '-', ...panelPaths], { cwd: root, maxBuffer: 64 * 1024 * 1024 });
  if (tar.status !== 0) throw new Error(tar.stderr.toString());
  const payload = tar.stdout.toString('base64').replace(/.{1,76}/g, '$&\n').trimEnd();
  const out = text('scripts', 'install.template.sh')
    .replace('__VERSION__', () => version)
    .replace('__NODE_MAJOR__', () => String(NODE_MAJOR))
    .replace('__PAYLOAD__', () => payload);
  ship('install.sh', out, 0o755);
}

// ---- Windows: a zip with the panel, the official node.exe and the launcher.

async function download(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** The latest node.exe of the line, checked against the checksum nodejs.org publishes, kept in dist/cache. */
async function nodeForWindows() {
  const base = `https://nodejs.org/dist/latest-v${NODE_MAJOR}.x`;
  const sums = (await download(`${base}/SHASUMS256.txt`)).toString('utf8');
  const sum = sums.match(/^([0-9a-f]{64})\s+win-x64\/node\.exe$/m)?.[1];
  const release = sums.match(/node-(v\d+\.\d+\.\d+)-/)?.[1];
  if (!sum || !release) throw new Error('no Windows build in the Node.js checksums');
  const cache = path.join(dist, 'cache');
  fs.mkdirSync(cache, { recursive: true });
  const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
  const exePath = path.join(cache, `node-${release}.exe`);
  const licensePath = path.join(cache, `node-${release}-LICENSE`);
  if (!fs.existsSync(exePath) || sha256(fs.readFileSync(exePath)) !== sum) {
    console.log(`Getting Node.js ${release} for Windows`);
    const exe = await download(`${base}/win-x64/node.exe`);
    if (sha256(exe) !== sum) throw new Error('the Node.js download does not match its checksum');
    fs.writeFileSync(exePath, exe);
  }
  if (!fs.existsSync(licensePath)) fs.writeFileSync(licensePath, await download(`https://raw.githubusercontent.com/nodejs/node/${release}/LICENSE`));
  return { exe: fs.readFileSync(exePath), license: fs.readFileSync(licensePath) };
}

/** Every file under a path of the repository, as [relative name, content]. */
function files(relative) {
  const full = path.join(root, relative);
  if (fs.statSync(full).isFile()) return [[relative, fs.readFileSync(full)]];
  return fs.readdirSync(full).flatMap((name) => files(`${relative}/${name}`));
}

/** A zip archive (deflate, UTF-8 names) of [name, content] entries. */
function zip(entries) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const bodies = [];
  const directory = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const packed = zlib.deflateRawSync(data, { level: 9 });
    // The fields a file's own header and its directory entry have in common.
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0); // version needed: deflate
    common.writeUInt16LE(0x0800, 2); // names are UTF-8
    common.writeUInt16LE(8, 4); // deflate
    common.writeUInt16LE(time, 6);
    common.writeUInt16LE(date, 8);
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(nameBytes.length, 22);
    const local = Buffer.alloc(4);
    local.writeUInt32LE(0x04034b50);
    const entry = Buffer.alloc(6);
    entry.writeUInt32LE(0x02014b50);
    entry.writeUInt16LE(20, 4); // made by
    const tail = Buffer.alloc(14); // comment length, disk, attributes, then where the file's header starts
    tail.writeUInt32LE(offset, 10);
    bodies.push(local, common, nameBytes, packed);
    directory.push(entry, common, tail, nameBytes);
    offset += local.length + common.length + nameBytes.length + packed.length;
  }
  const directoryBytes = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directoryBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, directoryBytes, end]);
}

async function buildWindowsZip() {
  const node = await nodeForWindows();
  // Files read by Windows itself or opened in Notepad: CRLF line endings.
  const crlf = (name) => Buffer.from(text('scripts', 'windows', name).replace('__VERSION__', () => version).replace(/\n/g, '\r\n'));
  const entries = [
    ['sboxAdmin.cmd', crlf('sboxAdmin.cmd')],
    ['README.txt', crlf('README.txt')],
    ...panelPaths.flatMap(files).map(([name, data]) => [`app/${name}`, data]),
    ['node/node.exe', node.exe],
    ['node/LICENSE', node.license],
  ].map(([name, data]) => [`sboxAdmin/${name}`, data]);
  ship('sbox-admin-windows.zip', zip(entries));
}

buildLinuxInstaller();
await buildWindowsZip();
fs.writeFileSync(path.join(dist, 'SHA256SUMS'), sums.join('\n') + '\n');
