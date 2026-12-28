// Dev only: behaves like an s&box dedicated server on stdin/stdout, so the panel can be worked on anywhere.
// Players come and go by themselves, with the lines the engine prints for them.
// Commands: status, say <text>, crash (exit 1), hang (stops reading), quit.
import readline from 'node:readline';

const args = process.argv.slice(2);
const ts = () => new Date().toTimeString().slice(0, 8);
const log = (cat, msg) => console.log(`${ts()} ${cat.padEnd(8)} ${msg}`);

log('Console', 'Welcome to the s&box Dedicated server (dev fake)');
log('Generic', `Args: ${args.join(' ')}`);
log('Generic', `Loading game '${args[args.indexOf('+game') + 1]}'`);
const NAMES = ['Mara', 'Okto', 'Lenny B', 'pixel_fox', 'Dusty', 'Nour', 'Wren', 'Tobias K', 'zed', 'Imani', 'Bram', 'Sol', 'Kestrel', 'Juno', 'Rafe', 'Odile'];
const LEAVES = ['closed by them, Disconnect (1000)', 'connection lost, Timeout; remote problem (4001)', 'closed by us, Kicked'];
const REFUSALS = ['Server is full', 'You are banned from this server', 'bad password'];
/** Who is online: index in NAMES. Fake Steam IDs, built from the index. */
const online = new Set();
const tag = (i) => `${NAMES[i]} [${76561190000000000n + BigInt(i)}]`;
let started = false;
setTimeout(() => {
  log('Generic', 'Connected to Steam');
  log('Generic', 'Server started! (SteamID: 90299648039258143)');
  started = true;
}, 2500);

const ballast = [];
setInterval(() => {
  if (started) {
    const i = Math.floor(Math.random() * NAMES.length);
    const roll = Math.random();
    if (online.has(i)) {
      if (roll < 0.25) {
        online.delete(i);
        log('Generic', `${tag(i)} disconnected: ${LEAVES[Math.floor(Math.random() * LEAVES.length)]}`);
      }
    } else if (roll < 0.06) {
      const reason = REFUSALS[Math.floor(Math.random() * REFUSALS.length)];
      log('Generic', reason === 'bad password' ? `Kicked ${tag(i)} - ${reason}` : `Kicking ${tag(i)} - ${reason}`);
    } else if (roll < 0.45) {
      online.add(i);
      log('Generic', `${tag(i)} is connected`);
    }
  }
  // Some CPU and memory so the charts move.
  const end = Date.now() + 80;
  while (Date.now() < end);
  if (ballast.length < 40) ballast.push(Buffer.alloc(1024 * 1024, 1));
}, 4000);

let hung = false;
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (hung) return;
  const [cmd, ...rest] = line.trim().split(' ');
  if (cmd === 'quit') {
    log('Console', 'Shutting down...');
    setTimeout(() => process.exit(0), 800);
  } else if (cmd === 'crash') {
    console.error('Unhandled exception: dev crash');
    process.exit(1);
  } else if (cmd === 'hang') {
    hung = true;
  } else if (cmd === 'status') {
    log('Generic', `${args[args.indexOf('+hostname') + 1]}: ${online.size}/${NAMES.length} players`);
  } else if (cmd === 'say') {
    log('Chat', `Server: ${rest.join(' ')}`);
  } else {
    log('Console', `Unknown command '${cmd}'`);
  }
});
