import fs from 'node:fs';
import path from 'node:path';
import { APP_DIR } from './paths.js';

// Game templates: what a new server of a known game starts with. One folder each in templates/, named after its id,
// with a template.json and an optional cover.png (16:9).

const TEMPLATES_DIR = path.join(APP_DIR, 'templates');

const isText = (v) => typeof v === 'string' && v.trim() !== '';

/** Throws on a template the panel could not use. */
function check(t) {
  const need = (ok, what) => {
    if (!ok) throw new Error(what);
  };
  for (const key of ['name', 'description', 'game']) need(isText(t[key]), `"${key}" is missing`);
  for (const key of ['map', 'note']) need(typeof t[key] === 'string', `"${key}" must be a text`);
  need(Array.isArray(t.args) && Array.isArray(t.workshop), '"args" and "workshop" must be lists');
  for (const a of t.args) {
    need(/^[+-][^\s"']{1,60}$/.test(a.name) && isText(a.label) && isText(a.help), 'an argument needs "name", "label" and "help"');
    need(!a.link || (isText(a.link.label) && /^https:\/\//.test(a.link.url)), `${a.name}: its link needs a "label" and an https "url"`);
  }
  for (const w of t.workshop) need(/^\d+$/.test(w.id) && isText(w.name), 'a Workshop item needs "id" (digits, as a text) and "name"');
}

function load() {
  const found = new Map();
  for (const id of fs.readdirSync(TEMPLATES_DIR).sort()) {
    try {
      const template = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, id, 'template.json'), 'utf8'));
      check(template);
      found.set(id, { id, ...template, cover: fs.existsSync(path.join(TEMPLATES_DIR, id, 'cover.png')) });
    } catch (e) {
      // One bad template must not keep the panel, and every server with it, from starting.
      console.error(`template ${id}:`, e.message);
    }
  }
  return found;
}

const templates = load();

export const listTemplates = () => [...templates.values()];
export const getTemplate = (id) => templates.get(id) ?? null;

/** The template of a game, by its package ident. */
export const templateOf = (game) => listTemplates().find((t) => t.game === game) ?? null;

/** The path of a template's cover, or null. */
export const coverPath = (id) => (templates.get(id)?.cover ? path.join(TEMPLATES_DIR, id, 'cover.png') : null);
