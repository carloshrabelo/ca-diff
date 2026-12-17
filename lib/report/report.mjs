// Writes report.html: one card per snapshot that changed, with A and B side
// by side, in a swipe (A over B, cut at a divider) or as an onion skin (A
// see-through over B); Diff marks the changed pixels in green over B, Focus
// darkens B and turns the pointer into a magnifier, Party cycles their colour.
// Each card is an accordion with Approve and Reject; a bar filters, sorts and
// counts them, and keys go through them. A button at the bottom right switches
// the theme, the mode and the colours (looks.mjs).
//
// The interface is in Preact, with htm and signals (vendor/; ui/ is the
// report's own): here the page gets its stylesheets, fonts and data (JSON),
// and an import map that gives every module as a data: URL, so the page stays
// one file that works offline and can be sent as it is.
import fs from 'node:fs';
import path from 'node:path';
import { icons } from './icons.mjs';
import { looks } from './looks.mjs';
import { DIR, esc } from './util.mjs';

// The modules of the import map: the vendored ones by their package names,
// the report's as ui/<file>
const VENDOR = {
  preact: 'preact.mjs',
  'preact/hooks': 'preact-hooks.mjs',
  '@preact/signals-core': 'signals-core.mjs',
  '@preact/signals': 'signals.mjs',
  htm: 'htm.mjs',
};
const dataUrl = (file) => `data:text/javascript;base64,${fs.readFileSync(file).toString('base64')}`;
const importMap = () => {
  const ui = fs.readdirSync(path.join(DIR, 'ui')).filter((f) => f.endsWith('.js'));
  return {
    imports: {
      ...Object.fromEntries(Object.entries(VENDOR).map(([name, f]) => [name, dataUrl(path.join(DIR, 'vendor', f))])),
      ...Object.fromEntries(ui.map((f) => [`ui/${path.basename(f, '.js')}`, dataUrl(path.join(DIR, 'ui', f))])),
    },
  };
};
// JSON inside <script>: no "</script>" can end it early
const json = (v) => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * @param {object} o
 * @param {string} o.runA, o.runB  the runs compared
 * @param {{name: string, diff?: number, note?: string, only?: 'a' | 'b', w?: number, h?: number}[]} o.rows  every snapshot
 * @param {Date} o.created  when the comparison was made
 * @param {string} [o.css]  CA_DIFF_REPORT_CSS
 * @param {string} [o.theme]  CA_DIFF_THEME: the theme the page opens with
 * @param {string} [o.palette]  CA_DIFF_PALETTE: the colours it opens with
 * @param {(msg: string) => void} [o.warn]
 */
export const reportHtml = ({ runA, runB, rows, created, css, theme, palette, warn = console.error }) => {
  const look = looks({ theme, palette, css, warn });
  // The report calls the two runs Baseline (A, the old side) and Latest (B,
  // the new side), each with its ref: old-main is Baseline, main
  const refOf = (run) => path.basename(run).replace(/^(old|new)-/, '');
  const [refA, refB] = [refOf(runA), refOf(runB)];
  const changed = rows.filter((r) => r.diff || r.note);
  const data = {
    refA,
    refB,
    compare: `${refA} vs ${refB}`,
    created: created.toISOString(),
    createdText: created.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }),
    changed: changed.length,
    total: rows.length,
    cards: changed.map(({ name, diff, note, only, w, h }) => ({ name, diff: diff || undefined, note, only, w, h })),
    icons: icons(),
    ...look.menu,
  };

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Baseline · ${esc(refA)} vs Latest · ${esc(refB)}</title>
${look.head}
<script type="importmap">${json(importMap())}</script>
<script type="application/json" id="data">${json(data)}</script>
<body>
<div id="app"></div>
<noscript><p class="empty">This report needs JavaScript.</p></noscript>
<script type="module">import 'ui/main';</script>
`;
};
