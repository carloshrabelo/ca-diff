// The report's looks: its fonts, report.css, the themes (themes/) and palettes
// (palettes/), all inlined; the script in <head> that applies the ones picked
// before; and, for the theme menu (ui/menu.js), the themes and palettes.
import fs from 'node:fs';
import path from 'node:path';
import { DIR, esc, title } from './util.mjs';

const read = (...p) => fs.readFileSync(path.join(DIR, ...p), 'utf8');

// The fonts (fonts/, SIL Open Font License), inlined as base64 woff2. A
// browser only decodes the ones the current theme uses.
const FONTS = [
  ['Nunito Variable', 'nunito.woff2', '200 1000'],
  ['Fredoka Variable', 'fredoka.woff2', '300 700'],
  ['Space Grotesk Variable', 'space-grotesk.woff2', '300 700'],
  ['Pixelify Sans Variable', 'pixelify-sans.woff2', '400 700'],
  ['Open Sans Variable', 'open-sans.woff2', '300 800'],
];
const fontFaces = () =>
  FONTS.map(([family, file, weights]) =>
    `@font-face{font-family:'${family}';font-style:normal;font-display:swap;font-weight:${weights};` +
    `src:url(data:font/woff2;base64,${fs.readFileSync(path.join(DIR, 'fonts', file)).toString('base64')}) format('woff2')}`).join('\n');

// A variable's value in a stylesheet's first :root block
const rootVar = (css, name) => {
  const start = css.indexOf(':root {');
  return css.slice(start, css.indexOf('\n}', start)).match(new RegExp(`--${name}: ([^;]+);`))?.[1].trim();
};
const cssFiles = (dir) =>
  fs.readdirSync(path.join(DIR, dir)).filter((f) => f.endsWith('.css')).sort()
    .map((f) => ({ name: path.basename(f, '.css'), css: read(dir, f) }));

// The themes: mochi (report.css alone) and one per file in themes/, each
// applied on top of report.css. For each, its name, CSS (none for mochi) and,
// for the menu, its font. The menu lists uniform and mochi first, then the
// rest by name.
const FIRST = ['uniform', 'mochi'];
const readThemes = () => {
  const all = [
    { name: 'mochi', css: '', font: rootVar(read('report.css'), 'font') },
    ...cssFiles('themes').map((t) => ({ ...t, font: rootVar(t.css, 'font') ?? 'inherit' })),
  ];
  const rank = (t) => (FIRST.includes(t.name) ? FIRST.indexOf(t.name) : FIRST.length);
  return all.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
};

// The palettes, one per file in palettes/: only colours (--p-*), each as
// light-dark(). For each, its name, CSS and, for the menu, its page, primary
// and strong line.
const readPalettes = () =>
  cssFiles('palettes').map((p) => ({ ...p, swatch: ['page', 'primary', 'line-strong'].map((k) => rootVar(p.css, `p-${k}`)) }));

// CA_DIFF_REPORT_CSS: a file (inlined) or a URL (linked), after the rest
const extraCss = (css, warn) => {
  if (!css) return '';
  if (/^https?:\/\//.test(css)) return `<link rel="stylesheet" href="${esc(css)}">`;
  if (fs.existsSync(css)) return `<style>${fs.readFileSync(css, 'utf8')}</style>`;
  warn(`CA_DIFF_REPORT_CSS: not found: ${css}`);
  return '';
};

/**
 * The themes and palettes, with the ones the page opens with: an unknown name
 * is warned about and replaced by the default.
 * @param {{theme?: string, palette?: string, warn: (msg: string) => void}} o
 */
export const looks = ({ theme = 'mochi', palette = 'blue', css, warn }) => {
  const themes = readThemes();
  const names = themes.map((t) => t.name);
  if (!names.includes(theme)) {
    warn(`CA_DIFF_THEME: no theme ${theme} (themes: ${names.join(', ')}); using mochi`);
    theme = 'mochi';
  }
  const palettes = readPalettes();
  const paletteNames = palettes.map((p) => p.name);
  if (!paletteNames.includes(palette)) {
    const fallback = paletteNames.includes('blue') ? 'blue' : paletteNames[0];
    warn(`CA_DIFF_PALETTE: no palette ${palette} (palettes: ${paletteNames.join(', ')}); using ${fallback}`);
    palette = fallback;
  }
  const media = (on) => (on ? 'all' : 'not all');

  // Everything that goes in <head>: fonts and report.css, every palette and
  // theme (only the chosen ones on), the script that applies the ones picked
  // before in this browser before the page paints, and CA_DIFF_REPORT_CSS last
  const head = `<style>
${fontFaces()}
${read('report.css')}
</style>
${palettes.map((p) => `<style data-palette="${esc(p.name)}" media="${media(p.name === palette)}">\n${p.css}</style>`).join('\n')}
${themes.filter((t) => t.css).map((t) => `<style data-theme="${esc(t.name)}" media="${media(t.name === theme)}">\n${t.css}</style>`).join('\n')}
<script>
// The theme, palette and mode picked before (in this browser), else the
// report's, before the page paints
(() => {
  const stored = (k) => { try { return localStorage.getItem('ca-diff.' + k); } catch {} };
  const pick = (kind, names, fallback) => {
    let v = stored(kind);
    if (!names.includes(v)) v = fallback;
    document.documentElement.dataset[kind] = v;
    for (const s of document.querySelectorAll('style[data-' + kind + ']')) s.media = s.dataset[kind] === v ? 'all' : 'not all';
  };
  pick('theme', ${JSON.stringify(names)}, ${JSON.stringify(theme)});
  pick('palette', ${JSON.stringify(paletteNames)}, ${JSON.stringify(palette)});
  // The mode: auto (the system's), light or dark
  const m = stored('mode');
  document.documentElement.dataset.mode = ['light', 'dark'].includes(m) ? m : 'auto';
})();
</script>${extraCss(css, warn)}`;

  // For the theme menu (ui/menu.js): the themes, each with its label and
  // font, and the palettes, each with its label and swatch
  const menu = {
    themes: themes.map((t) => ({ name: t.name, label: title(t.name), font: t.font })),
    palettes: palettes.map((p) => ({ name: p.name, label: title(p.name), swatch: p.swatch })),
  };

  return { head, menu };
};
