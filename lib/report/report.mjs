// Writes report.html: one card per snapshot that changed, with A and B side by
// side or in a swipe (A over B, cut at a divider). A switch shows the changed
// pixels in green over B, Focus darkens B and turns the pointer into a
// magnifier, Party cycles their colour, and a button in the Swipe
// option cuts the swipe across (old above, new below) instead of down. A snapshot only one run has shows
// alone, centred. A button at the bottom right (the FAB) switches the page's
// theme: report.css is the original look, and each file in themes/ another
// one, applied on top of it. The page is one file: its stylesheets, script
// (report.js) and fonts (fonts/, SIL Open Font License) are inlined, so it
// works offline and can be sent as it is.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { icon } from './icons.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));

const esc = (t) =>
  String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const font = (family, file, weights) =>
  `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${weights};` +
  `src:url(data:font/woff2;base64,${fs.readFileSync(path.join(DIR, 'fonts', file)).toString('base64')}) format('woff2')}`;

// The themes: original (report.css alone) and one per file in themes/, each
// applied on top of report.css. For each, its name, CSS (none for original)
// and, for the menu, its light colours (page, brand, border) and font.
const readThemes = () => {
  const base = fs.readFileSync(path.join(DIR, 'report.css'), 'utf8');
  const files = fs.readdirSync(path.join(DIR, 'themes')).filter((f) => f.endsWith('.css')).sort();
  const look = (css) => {
    const root = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')));
    const v = (k) => root.match(new RegExp(`--${k}: ([^;]+);`))?.[1].trim();
    return { swatch: [v('bg'), v('brand'), v('border')], font: v('font') };
  };
  return [
    { name: 'original', css: '', ...look(base) },
    ...files.map((f) => {
      const css = fs.readFileSync(path.join(DIR, 'themes', f), 'utf8');
      return { name: path.basename(f, '.css'), css, ...look(css) };
    }),
  ];
};

// CA_DIFF_REPORT_CSS: a file (inlined) or a URL (linked), after report.css
const extraCss = (css, warn) => {
  if (!css) return '';
  if (/^https?:\/\//.test(css)) return `<link rel="stylesheet" href="${esc(css)}">`;
  if (fs.existsSync(css)) return `<style>${fs.readFileSync(css, 'utf8')}</style>`;
  warn(`CA_DIFF_REPORT_CSS: not found: ${css}`);
  return '';
};

/**
 * @param {object} o
 * @param {string} o.runA, o.runB  the runs compared
 * @param {{name: string, diff?: number, note?: string, only?: 'a' | 'b'}[]} o.rows  every snapshot
 * @param {Date} o.created  when the comparison was made
 * @param {string} [o.css]  CA_DIFF_REPORT_CSS
 * @param {string} [o.theme]  CA_DIFF_REPORT_THEME: the theme the page opens with
 * @param {(msg: string) => void} [o.warn]
 */
export const reportHtml = ({ runA, runB, rows, created, css, theme = 'original', warn = console.error }) => {
  const themes = readThemes();
  const names = themes.map((t) => t.name);
  if (!names.includes(theme)) {
    warn(`CA_DIFF_REPORT_THEME: no theme ${theme} (themes: ${names.join(', ')}); using original`);
    theme = 'original';
  }
  // A theme's name in the menu: neo-retro is Neo Retro
  const title = (name) => name.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  const changed = rows.filter((r) => r.diff || r.note);
  // The report calls the two runs Baseline (A, the old side) and Latest (B, the
  // new side), each with its ref: old-main is Baseline, main. In captions, the
  // name is a chip and the ref follows it.
  const refOf = (run) => path.basename(run).replace(/^(old|new)-/, '');
  const [refA, refB] = [refOf(runA), refOf(runB)];
  const [A, B] = [`Baseline · ${refA}`, `Latest · ${refB}`];
  const caption = { a: A, b: B };
  // A ref: the branch icon and its name
  const branch = (ref) => `<span class="ref">${icon('branch')}${esc(ref)}</span>`;
  const tag = (k) =>
    `<span class="side"><span class="chip ${k === 'a' ? 'baseline' : 'latest'}">${k === 'a' ? 'Baseline' : 'Latest'}</span>` +
    `${branch(k === 'a' ? refA : refB)}</span>`;
  const img = (r, k) => `<img src="${esc(r.name)}/${k}.jpg" alt="${esc(`${r.name}: ${caption[k]}`)}" loading="lazy">`;
  const figure = (r, k) =>
    `<figure class="${k}"><figcaption>${tag(k)}</figcaption><a href="${esc(r.name)}/${k}.jpg">${img(r, k)}</a></figure>`;
  // The changed pixels in green over B (marks.png, transparent elsewhere); CSS
  // shows them while the maps show
  // Two copies: underneath, white and glowing (marks-under); on top, unfiltered
  const marks = (r) =>
    `<img class="marks-under" src="${esc(r.name)}/marks.png" alt="" loading="lazy">` +
    `<img class="marks with-diff" src="${esc(r.name)}/marks.png" alt="" loading="lazy">`;
  // What the magnifier of Focus shows: the images of a .layers element
  const lens = (r) => ` data-a="${esc(r.name)}/a.jpg" data-b="${esc(r.name)}/b.jpg" data-marks="${esc(r.name)}/marks.png"`;
  const marked = (r) =>
    `<figure class="b"><figcaption>${tag('b')}</figcaption><a class="layers"${lens(r)} href="${esc(r.name)}/b.jpg">${img(r, 'b')}${marks(r)}</a></figure>`;
  // A against B: B underneath, A on top of it left of the divider (drag it, or
  // move it with the arrow keys), and the changed pixels over B while the maps
  // show
  const swipe = (r) =>
    `<figure class="swipe"><figcaption>${tag('a')}${tag('b')}</figcaption>` +
    `<div class="swipe-box layers"${lens(r)} role="slider" tabindex="0" aria-label="${esc(`${r.name}: ${A} on the left, ${B} on the right`)}" ` +
    `aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" style="--pos:50%">` +
    `${img(r, 'b')}${marks(r)}<img class="swipe-top" src="${esc(r.name)}/a.jpg" alt="" loading="lazy">` +
    `<span class="swipe-handle" aria-hidden="true"></span></div></figure>`;
  const head = (r, chip) => `<div class="card-head"><h2>${esc(r.name)}</h2>${chip}</div>`;
  const card = (r) => {
    if (r.only)
      return `<article class="card ${r.only === 'b' ? 'added' : 'removed'}">` +
        head(r, `<span class="chip ${r.only === 'b' ? 'new' : ''}">${r.only === 'b' ? 'added' : 'removed'}</span><span class="meta">only in ${r.only === 'b' ? 'Latest' : 'Baseline'}</span>`) +
        `<div class="row solo">${figure(r, r.only)}</div></article>`;
    if (r.note) return `<article class="card">${head(r, `<span class="chip">${esc(r.note)}</span>`)}</article>`;
    return `<article class="card">` +
      head(r, `<span class="chip changed">${r.diff.toLocaleString('en')} pixels differ</span>`) +
      `<div class="row">${figure(r, 'a')}${marked(r)}${swipe(r)}</div></article>`;
  };

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(A)} vs ${esc(B)}</title>
<style>
${font('Nunito Variable', 'nunito.woff2', '200 1000')}
${font('Fredoka Variable', 'fredoka.woff2', '300 700')}
${font('Space Grotesk Variable', 'space-grotesk.woff2', '300 700')}
${font('Pixelify Sans Variable', 'pixelify-sans.woff2', '400 700')}
${fs.readFileSync(path.join(DIR, 'report.css'), 'utf8')}
</style>
${themes.filter((t) => t.css).map((t) => `<style data-theme="${esc(t.name)}" media="${t.name === theme ? 'all' : 'not all'}">\n${t.css}</style>`).join('\n')}
<script>
// The theme picked before (in this browser), else the report's, before the page paints
(() => {
  const names = ${JSON.stringify(names)};
  let t; try { t = localStorage.getItem('ca-diff.theme'); } catch {}
  if (!names.includes(t)) t = ${JSON.stringify(theme)};
  document.documentElement.dataset.theme = t;
  for (const s of document.querySelectorAll('style[data-theme]')) s.media = s.dataset.theme === t ? 'all' : 'not all';
})();
</script>${extraCss(css, warn)}
<body class="show-diff" data-view="side" data-axis="h">
<header>
  <h1>Baseline ${branch(refA)} <span class="vs">vs</span> Latest ${branch(refB)}</h1>
  <p class="meta">${changed.length} of ${rows.length} snapshots differ · generated
    <time datetime="${created.toISOString()}">${created.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</time></p>
  <div class="controls">
    <div class="segmented soft diff-group" role="group" aria-label="Diff">
      <button type="button" class="seg-button tool" id="focus" aria-pressed="false">${icon('focus')}Focus</button>
      <button type="button" class="seg-button tool" id="party" aria-pressed="false">${icon('party')}Party</button>
      <button type="button" class="seg-button primary" id="show-diff" aria-pressed="true">${icon('diff')}Diff</button>
    </div>
    <fieldset class="segmented soft"><legend>View</legend><span class="pill" aria-hidden="true"></span>
      <span class="option"><label><input type="radio" name="view" value="side" checked>${icon('side')}Side by side</label></span>
      <span class="option"><label><input type="radio" name="view" value="swipe">${icon('swipe')}Swipe</label><button type="button" class="inner" id="axis">${icon('h')}${icon('v')}</button></span>
    </fieldset>
  </div>
</header>
<main>
${changed.length ? changed.map(card).join('\n') : '<p class="empty">No snapshot differs.</p>'}
</main>
<div class="theme-fab">
  <button type="button" class="fab" popovertarget="theme-menu" aria-label="Theme" title="Theme">${icon('palette')}</button>
  <div id="theme-menu" class="theme-menu" popover role="menu" aria-label="Theme">
${themes.map((t) => `    <button type="button" role="menuitemradio" aria-checked="${t.name === theme}" data-theme="${esc(t.name)}">` +
    `<span class="swatch" style="--a:${esc(t.swatch[0])};--b:${esc(t.swatch[1])};--c:${esc(t.swatch[2])}" aria-hidden="true"></span>` +
    `<span style="font-family:${esc(t.font)}">${esc(title(t.name))}</span></button>`).join('\n')}
  </div>
</div>
<div class="lens" aria-hidden="true"><span class="lens-image"></span><span class="lens-marks lens-under"></span><span class="lens-marks"></span></div>
<script>
${fs.readFileSync(path.join(DIR, 'report.js'), 'utf8')}</script>
`;
};
