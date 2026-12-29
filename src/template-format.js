import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from './paths.js';

// The format of a game template, for the panel and for `npm run check:templates`. One folder each in templates/, named
// after its id, with a template.json and an optional cover.png. CONTRIBUTING.md explains every field.

export const TEMPLATES_DIR = path.join(APP_DIR, 'templates');

const isText = (v) => typeof v === 'string' && v.trim() !== '';

/** Throws on a template the panel could not use. */
function check(t) {
  const need = (ok, what) => {
    if (!ok) throw new Error(what);
  };
  need(t !== null && typeof t === 'object', 'it must hold an object');
  for (const key of ['name', 'description', 'game']) need(isText(t[key]), `"${key}" is missing`);
  for (const key of ['map', 'note']) need(typeof t[key] === 'string', `"${key}" must be a text`);
  need(Array.isArray(t.args) && Array.isArray(t.workshop), '"args" and "workshop" must be lists');
  for (const a of t.args) {
    need(/^[+-][^\s"']{1,60}$/.test(a.name) && isText(a.label) && isText(a.help), 'an argument needs "name", "label" and "help"');
    need(!a.link || (isText(a.link.label) && /^https:\/\//.test(a.link.url)), `${a.name}: its link needs a "label" and an https "url"`);
  }
  for (const w of t.workshop) need(isText(w.id) && /^\d+$/.test(w.id), 'a Workshop item needs an "id" (digits, as a text)');
}

/** One template as its folder describes it. Throws when it is not usable. */
export function readTemplate(id) {
  const template = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, id, 'template.json'), 'utf8'));
  check(template);
  return template;
}
