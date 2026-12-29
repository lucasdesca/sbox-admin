// Checks every game template: what the panel needs to use it, then what a published one must respect.
// Run by the CI on every pull request, and by `npm run check:templates`.
import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATES_DIR, readTemplate } from '../src/template-format.js';

const COVER = { width: 910, height: 512, maxKB: 300 };
const MAX_DESCRIPTION = 120;
const MAX_ADDONS = 100; // the panel asks Steam for this many titles at most

const games = new Map(); // game ident -> template id

/** A misspelled field would be ignored without a word. */
const unknownFields = (object, known, where) =>
  Object.keys(object).filter((key) => !known.includes(key)).map((key) => `${where}: unknown field "${key}"`);

const notBoolean = (object, key, where) => (key in object && typeof object[key] !== 'boolean' ? [`${where}: "${key}" must be true or false`] : []);

const duplicates = (list) => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];

function coverProblems(file) {
  const data = fs.readFileSync(file);
  if (data.length < 24 || data.toString('latin1', 1, 4) !== 'PNG') return ['cover.png is not a PNG image'];
  const problems = [];
  const [width, height] = [data.readUInt32BE(16), data.readUInt32BE(20)];
  if (width !== COVER.width || height !== COVER.height) problems.push(`cover.png is ${width}x${height}, it must be ${COVER.width}x${COVER.height}`);
  if (data.length > COVER.maxKB * 1024) problems.push(`cover.png is ${Math.ceil(data.length / 1024)} KB, the limit is ${COVER.maxKB} KB`);
  return problems;
}

function templateProblems(id) {
  const dir = path.join(TEMPLATES_DIR, id);
  if (!fs.statSync(dir).isDirectory()) return ['only template folders go in templates/'];
  const problems = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problems.push('the folder name must be lowercase letters, digits and dashes');

  const files = fs.readdirSync(dir);
  for (const name of files) if (!['template.json', 'cover.png'].includes(name)) problems.push(`unexpected file ${name}`);
  if (files.includes('cover.png')) problems.push(...coverProblems(path.join(dir, 'cover.png')));
  if (!files.includes('template.json')) return [...problems, 'template.json is missing'];

  let t;
  try {
    t = readTemplate(id);
  } catch (e) {
    return [...problems, `template.json: ${e.message}`];
  }
  problems.push(...unknownFields(t, ['name', 'description', 'game', 'map', 'note', 'args', 'workshop'], 'template.json'));
  if (t.description.length > MAX_DESCRIPTION) problems.push(`"description" is ${t.description.length} characters long, the limit is ${MAX_DESCRIPTION}`);
  if (!/^[a-z0-9_-]+\.[a-z0-9_-]+$/.test(t.game)) problems.push('"game" must be a package, org.game');
  if (games.has(t.game)) problems.push(`${t.game} already has a template: ${games.get(t.game)}`);
  games.set(t.game, id);

  for (const a of t.args) {
    problems.push(...unknownFields(a, ['name', 'label', 'help', 'required', 'link'], a.name), ...notBoolean(a, 'required', a.name));
    if (a.link) problems.push(...unknownFields(a.link, ['label', 'url'], `${a.name} link`));
  }
  for (const name of duplicates(t.args.map((a) => a.name))) problems.push(`${name} is there twice`);

  for (const w of t.workshop) problems.push(...unknownFields(w, ['id', 'default'], `addon ${w.id}`), ...notBoolean(w, 'default', `addon ${w.id}`));
  for (const item of duplicates(t.workshop.map((w) => w.id))) problems.push(`addon ${item} is there twice`);
  if (t.workshop.length > MAX_ADDONS) problems.push(`${t.workshop.length} addons, the limit is ${MAX_ADDONS}`);
  return problems;
}

const ids = fs.readdirSync(TEMPLATES_DIR).sort();
let failed = 0;
for (const id of ids) {
  const problems = templateProblems(id);
  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${id}`);
  for (const problem of problems) console.log(`     ${problem}`);
  if (problems.length) failed++;
}
if (failed) {
  console.error(`\n${failed} of ${ids.length} templates to fix. The format is in CONTRIBUTING.md, "Adding a game template".`);
  process.exit(1);
}
