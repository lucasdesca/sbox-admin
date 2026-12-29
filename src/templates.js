import fs from 'node:fs';
import path from 'node:path';
import { TEMPLATES_DIR, readTemplate } from './template-format.js';

// Game templates: what a new server of a known game starts with.

function load() {
  const found = new Map();
  for (const id of fs.readdirSync(TEMPLATES_DIR).sort()) {
    try {
      found.set(id, { id, ...readTemplate(id), cover: fs.existsSync(path.join(TEMPLATES_DIR, id, 'cover.png')) });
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
