// Small helpers shared by the report's modules.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// lib/report/, where the report's stylesheets, script, fonts and themes are
export const DIR = path.dirname(fileURLToPath(import.meta.url));

// Text for HTML: in an element or an attribute
export const esc = (t) =>
  String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// A file name in words, for a menu: neo-retro is Neo Retro
export const title = (name) => name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
